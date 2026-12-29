// Focoruja: painel de estudo na página inicial, painel da aula ao lado
// do vídeo, progresso (onde parou / concluída) e anotações com tempo.
(() => {
  if (window.__ytkLoaded) return;
  window.__ytkLoaded = true;

  const S = YTK;
  const { h, setKids, icon, tr, bar, avatar, thumbEl, toast, confirmButton, waitFor, debounce, download } = YTKUI;
  const { fetchOEmbed } = YTKYT;
  const { owl, mark, brand } = YTKCORUJA;
  let settings = { ...S.DEFAULT_SETTINGS };
  let modules = [];
  let speeds = {};            // velocidade salva por módulo (chave "speeds")
  let lastAppliedSpeed = null; // velocidade que a extensão pôs no player e que ele mantém no próximo vídeo
  let lastHref = location.href;

  // =========================================================
  // Dados de módulos
  // =========================================================
  function findModule(id) {
    return modules.find((m) => m.id === id) || null;
  }

  function isLessonVideo(videoId) {
    return modules.some((m) => (m.lessons || []).some((l) => l.videoId === videoId));
  }

  function moduleStats(m, progress) {
    const lessons = m.lessons || [];
    const done = lessons.filter((l) => progress[l.videoId] && progress[l.videoId].done).length;
    const total = lessons.length;
    return { done, total, pct: donePct(done, total) };
  }

  // 100% só quando não falta nenhuma: 299 de 300 arredondaria para cima.
  function donePct(done, total) {
    if (!total) return 0;
    return done < total ? Math.min(99, Math.round((done / total) * 100)) : 100;
  }

  function nextUndone(m, progress, fromIndex = -1) {
    return S.nextUndone(m, progress, fromIndex);
  }

  async function updateModules(fn) {
    modules = await S.updateModules(fn);
    return modules;
  }

  async function setDone(videoId, done) {
    const p = await S.withLock('ytk-data', async (guard) => {
      const cur = (await S.getProgress(videoId)) || { t: 0, d: 0, w: 0 };
      cur.done = done;
      cur.doneAt = done ? Date.now() : null;
      cur.at = Date.now();
      guard();
      await S.setProgress(videoId, cur);
      return cur;
    });
    if (track.vid === videoId && track.prog) {
      track.prog.done = done;
      track.prog.doneAt = p.doneAt;
      // Desmarcou na mão: não remarca sozinha enquanto este vídeo estiver aberto.
      if (!done) track.noAuto = true;
    }
  }

  function openLesson(moduleId, videoId, seconds) {
    sessionStorage.setItem('ytk-ctx', moduleId || '');
    const url = '/watch?v=' + videoId + (seconds ? '&t=' + Math.floor(seconds) + 's' : '');
    // a página vai recarregar: grava o tempo pendente e solta a vez no combinado, para a aula nova
    // contar desde o começo (no máximo 800 ms de espera)
    const before = (async () => {
      if (!(await M.saveDraft(true))) M.clearEnd(); // frase do fim de aula: gravada, ou guardada como rascunho
      await flush(true, true);
      await S.releaseSprint(await tabIdReady);
    })().catch(() => {});
    Promise.race([before, new Promise((r) => setTimeout(r, 800))]).then(() => {
      location.href = url;
    });
  }

  // =========================================================
  // Página inicial: painel de estudo
  // =========================================================
  // planPick: escolha do plano de hoje aberta ({ selected: [{ videoId, moduleId }] }), sobrevive a um redesenho
  // focusPick: escolha do foco aberta; welcome: passo das boas-vindas; quiet: avisos que esperam a próxima visita
  const ui = { view: 'list', moduleId: null, tab: 'modules', q: '', planPick: null, focusPick: null, welcome: null, winsOpen: false, search: '', quiet: [] };
  let viewState = { collapsed: [], expanded: [], showArchived: false };
  let noticeDue = {};       // avisos que venceram no último desenho (S.pickNotice)
  let shownMotiva = '';     // estado do foco e das conquistas que está na tela
  const L = YTKLIB.create({
    updateModules: (fn) => updateModules(fn),
    openEditor: (...a) => openEditor(...a),
    render: () => renderHome(),
    home: () => homeEl,
    modules: () => modules
  });
  const M = YTKMOTIVA.create({
    openLesson,
    openModule,
    openEditor: (...a) => openEditor(...a),
    render: () => renderHome(),
    ui,
    modules: () => modules,
    quietNotices,
    addNote,
    keepDraft,
    dropSending: YTKNOTES.dropSending,
    typing: typingHere,
    goHome: (key, value) => {
      sessionStorage.setItem(key, value);
      location.href = '/';
    }
  });

  // Fechou um aviso: os outros que já esperavam ficam para a próxima vez que o painel abrir.
  function quietNotices() {
    ui.quiet = S.noticeKeys(noticeDue);
  }

  // A ação veio do teclado? (para devolver o foco sem prendê-lo de quem usa o mouse)
  function byKeyboardNow() {
    const a = document.activeElement;
    return !!(a && homeEl && homeEl.contains(a) && a.matches(':focus-visible'));
  }

  async function openModule(id) {
    const keyboard = byKeyboardNow();
    ui.view = 'module';
    ui.moduleId = id;
    ui.tab = 'modules';
    await renderHome();
    window.scrollTo({ top: 0 });
    const back = keyboard && homeEl && homeEl.querySelector('.ytk-back');
    if (back) back.focus({ preventScroll: true });
  }
  let dragId = null; // módulo sendo arrastado na grade
  let homeEl = null;
  let homeDirty = false;

  async function mountHome() {
    if (!settings.homePanel) return;
    const browse = await waitFor('ytd-browse[page-subtype="home"]');
    if (!browse || location.pathname !== '/') return;
    if (!homeEl) {
      homeEl = h('div', { class: 'ytk ytk-home' });
      homeEl.addEventListener('focusout', () => {
        if (homeDirty) setTimeout(() => homeEl.contains(document.activeElement) || renderHome(), 0);
      });
    }
    if (homeEl.parentNode !== browse) browse.prepend(homeEl);

    const open = sessionStorage.getItem('ytk-open-module');
    if (open) {
      sessionStorage.removeItem('ytk-open-module');
      ui.view = 'module';
      ui.moduleId = open;
      ui.tab = 'modules';
    }
    // veio do fim de um módulo: abre a escolha do foco sem o que acabou
    const finished = sessionStorage.getItem('ytk-pick-focus');
    if (finished) {
      sessionStorage.removeItem('ytk-pick-focus');
      ui.view = 'list';
      ui.tab = 'modules';
      const mo = await S.updateMotiva((m) => S.markCelebrated(m, [finished]));
      M.openPick(S.focusModules(mo, modules).map((m) => m.id).filter((id) => id !== finished));
    }
    await renderHome();

    const newWith = sessionStorage.getItem('ytk-new-with');
    if (newWith) {
      sessionStorage.removeItem('ytk-new-with');
      openEditor(null, { videoId: newWith });
    }
  }

  const scheduleHomeRender = debounce(() => {
    if (!homeEl || location.pathname !== '/') return;
    if (homeEl.contains(document.activeElement) && document.activeElement !== document.body) {
      homeDirty = true;
      refreshStudyParts().catch(() => {}); // o resto espera o foco sair, mas números e marco já atualizam
      return;
    }
    renderHome();
  }, 400);

  // Lê o que o painel da lista precisa além de getAll(): foco e conquistas, plano e o aviso da vez.
  async function readHome(data) {
    viewState = await S.getView(); // um aviso pode ter sido fechado em outra aba
    data.plan = await S.getPlan();
    // o desenho não espera a gravação: ela usa a trava entre abas, e outra aba pode demorar a soltá-la
    const now = Date.now();
    const synced = S.motivaSync(await S.getMotiva(), data, now);
    data.motiva = synced.motiva;
    if (synced.changed) {
      S.updateMotiva((cur) => {
        const r = S.motivaSync(cur, data, now);
        return r.changed ? r.motiva : null;
      }).catch(() => {});
    }
    shownMotiva = JSON.stringify(data.motiva);
    data.focus = S.focusModules(data.motiva, data.modules).map((m) => m.id);
    const streak = S.streakInfo((data.stats && data.stats.days) || {});
    const week = S.weekSummary(data);
    const backup = await backupState(data.settings);
    const finished = S.moduleToCelebrate(data.modules, data.progress, data.motiva);
    noticeDue = {
      modulo: finished ? finished.m.id : '',
      marco: milestoneKey(streak),
      semana: S.weekSummaryDue(week, viewState.weekSeen) ? week.key : '',
      backup: backup && backup.due ? 'sim' : '',
      foco: !data.focus.length && !data.motiva.focusSkip && !ui.focusPick && data.modules.some((m) => !m.archived) ? 'sim' : '',
      plano: planInviteDue(data) ? S.todayKey() : ''
    };
    return { streak, week, backup, finished, notice: S.pickNotice(noticeDue, ui.quiet) };
  }

  // O aviso da vez (os convites têm lugar próprio: o do foco na seção Foco, o do plano no bloco Hoje).
  function renderNotice(st, data) {
    if (st.notice === 'modulo') return M.renderModuleDone(st.finished, data);
    if (st.notice === 'marco') return renderMilestone(st.streak);
    if (st.notice === 'semana') return renderWeek(st.week);
    if (st.notice === 'backup') return renderBackupBar(st.backup);
    return null;
  }

  // Com o foco num botão do painel: atualiza só as partes que não estão em uso. Próxima aula, meta de hoje, sequência,
  // a linha do ano, o plano, os módulos em foco e o aviso da vez.
  async function refreshStudyParts() {
    const todayEl = homeEl && homeEl.querySelector(':scope > .ytk-today');
    if (!todayEl) return; // dentro de um módulo não há nada disso
    const data = await S.getAll();
    const st = await readHome(data);
    const sprint = S.sprintStatus(await S.getSprint());
    if (!todayEl.isConnected) return;
    const days = (data.stats && data.stats.days) || {};
    const free = (el) => el && !el.contains(document.activeElement);
    const swap = (el, next) => {
      if (!free(el)) return;
      if (next) el.replaceWith(next);
      else el.remove();
    };
    const target = S.nextLesson(data.modules, data.progress, data.focus);
    swap(todayEl.querySelector('.ytk-next'), renderNext(target, sprint, data.modules, M.whyToday(target, data)));
    swap(todayEl.querySelector('.ytk-streak'), renderStreak(st.streak));
    swap(todayEl.querySelector('.ytk-goal'), renderGoal(days, Number(data.settings.dailyGoal) || 0));
    const actEl = homeEl.querySelector(':scope > .ytk-activity');
    const sumEl = actEl && actEl.querySelector('.ytk-activity-sum');
    if (sumEl) sumEl.textContent = activityText(data);
    if (actEl) swap(actEl.querySelector('.ytk-wins'), M.renderWins(data));
    // plano de hoje: risca a aula concluída em outra aba (a escolha aberta não é refeita)
    if (!ui.planPick) swap(todayEl.querySelector(':scope > .ytk-plan'), renderPlan(data, st.notice === 'plano'));
    if (!ui.focusPick) swap(homeEl.querySelector(':scope > .ytk-foco'), M.renderFocus(data, st.notice === 'foco'));
    if (ui.tab === 'modules') {
      const old = homeEl.querySelector(':scope > .ytk-notice');
      if (!old || free(old)) {
        const next = noticeBox(renderNotice(st, data));
        if (old && next) old.replaceWith(next);
        else if (old) old.remove();
        else if (next) (homeEl.querySelector(':scope > .ytk-foco') || todayEl).after(next);
      }
    }
    homeDay = S.todayKey();
  }

  function noticeBox(el) {
    if (el) el.classList.add('ytk-notice');
    return el;
  }

  // Painel aberto na virada do dia: refaz com o dia novo (meta, sequência, marco), pelo relógio local.
  let homeDay = '';
  let homeDayTimer = null;
  function watchHomeDay() {
    clearTimeout(homeDayTimer);
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    // no máximo 1 min por vez: relógio ajustado ou máquina suspensa não atrasam muito a troca
    homeDayTimer = setTimeout(() => {
      checkHomeDay();
      watchHomeDay();
    }, Math.min(midnight - now + 1000, 60000));
  }
  function checkHomeDay() {
    if (homeEl && homeEl.isConnected && homeDay && homeDay !== S.todayKey()) {
      ui.quiet = [];
      scheduleHomeRender();
    }
  }

  async function renderHome() {
    if (!homeEl) return;
    homeDirty = false;
    homeDay = S.todayKey();
    const active = byKeyboardNow() ? document.activeElement.closest('[data-fk]') : null;
    const fk = active ? active.dataset.fk : '';
    const data = await S.getAll();
    modules = data.modules;

    // instalação nova e vazia: as boas-vindas tomam o lugar do painel. Quem acabou de apagar tudo
    // continua no painel, onde está o botão que recupera os dados
    if (!modules.length && S.needsWelcome(await chrome.storage.local.get(null)) && !(await S.getUndo())) {
      setKids(homeEl, M.renderWelcome());
      return;
    }
    const st = await readHome(data);
    if (ui.view === 'module' || ui.tab !== 'modules') L.leave();

    if (ui.view === 'module') {
      const m = findModule(ui.moduleId);
      if (m) {
        homeEl.replaceChildren(renderModuleView(m, data));
        return;
      }
      ui.view = 'list';
    }

    const onModules = ui.tab === 'modules';
    data.news = data.settings.channelNews && onModules ? S.newsVisible(await S.getNews(), data.modules) : [];
    let body;
    if (ui.tab === 'notes') body = renderNotesTab(data);
    else if (ui.tab === 'review') body = renderReviewTab(data);
    else if (ui.tab === 'settings') body = renderSettingsTab(data);
    else body = renderModulesTab(data);

    if (onModules) checkNews();
    const sprint = S.sprintStatus(await S.getSprint());
    // De cima para baixo: o que fazer agora, os módulos em foco, um aviso (no máximo), o avanço e,
    // por fim, a biblioteca. Nas outras abas, só o bloco Hoje fica antes do conteúdo.
    setKids(homeEl,
      renderHero(data),
      renderToday(data, sprint, st.streak, st.notice),
      onModules ? M.renderFocus(data, st.notice === 'foco') : null,
      onModules ? noticeBox(renderNotice(st, data)) : null,
      onModules ? renderActivity(data) : null,
      renderTabs(data),
      body
    );
    const again = fk && [...homeEl.querySelectorAll('[data-fk]')].find((el) => el.dataset.fk === fk);
    if (again) again.focus({ preventScroll: true });
  }

  // Tela vazia: a coruja, uma frase e o próximo passo. O título vem primeiro no texto (leitor de tela).
  function emptyState(pose, title, text, ...actions) {
    const list = actions.flat().filter(Boolean);
    return h('div', { class: 'ytk-empty' },
      owl(pose, 104),
      h('h3', null, title),
      text ? h('p', null, text) : null,
      list.length ? h('div', { class: 'ytk-empty-actions' }, list) : null
    );
  }

  function newModuleButton(cls = 'ytk-btn ytk-btn-accent') {
    return h('button', { class: cls, type: 'button', onclick: () => openEditor(null) }, icon('plus'), 'Novo módulo');
  }

  // Próximo passo de quem ainda não tem o que mostrar numa aba: a aula de agora ou o primeiro módulo.
  function studyButton(data) {
    const next = S.nextLesson(data.modules, data.progress, data.focus);
    if (!next) return data.modules.length ? null : newModuleButton();
    return h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: () => openLesson(next.m.id, next.l.videoId) }, icon('play'), 'Ir para a aula');
  }

  // =========================================================
  // Vídeos novos dos canais dos módulos
  // =========================================================
  const newsUi = { running: false, lastRun: 0, expanded: false };
  const NEWS_SHOW = 4;

  // Lê o feed público dos canais que estão na hora (poucos por vez), sem enviar a conta (credentials: 'omit').
  async function checkNews() {
    if (!settings.channelNews || newsUi.running || Date.now() - newsUi.lastRun < 5 * 60000) return;
    newsUi.running = true;
    newsUi.lastRun = Date.now();
    try {
      const mods = await S.getModules();
      const chans = S.newsChannels(mods);
      const st = await S.getNews();
      const due = S.newsDue(chans, st);
      if (!due.length) return;
      const results = [];
      const feeds = new Map(); // id do canal -> vídeos lidos neste lote (dois links do mesmo canal leem uma vez)
      const on = () => settings.channelNews && extensionAlive();
      for (const key of due) {
        if (!on()) break; // desligou no meio: não lê os outros e não conta como falha
        let id = (st.channels[key] && st.channels[key].id) || S.channelIdFromUrl(chans[key].url);
        let entries = null;
        try {
          if (!id) {
            const r = await fetch(new URL(chans[key].url).pathname, { credentials: 'omit' });
            if (r.ok) id = S.extractChannelId(await r.text());
          }
          if (id && feeds.has(id)) entries = feeds.get(id);
          else if (id && on()) {
            const r = await fetch('/feeds/videos.xml?channel_id=' + id, { credentials: 'omit' });
            if (r.ok) entries = S.parseChannelFeed(await r.text());
            if (entries) feeds.set(id, entries);
          }
        } catch {
          entries = null;
        }
        if (!on()) break;
        results.push({ key, id, entries });
      }
      // aplica as leituras sobre o que estiver salvo agora (outra aba pode ter dispensado ou lido canais)
      if (results.length) await S.updateNews((cur) => S.newsApply(cur, results, mods).state);
    } catch (err) {
      console.warn('[Focoruja] vídeos novos:', err);
    } finally {
      newsUi.running = false;
    }
  }

  // Depois de adicionar ou dispensar, redesenha já (o render automático espera o foco sair do painel)
  // e devolve o foco ao cartão que ficou no lugar, ou ao título da seção, para quem usa o teclado.
  async function afterNewsChange(index) {
    await renderHome();
    const items = homeEl ? homeEl.querySelectorAll('.ytk-news-item') : [];
    const next = items[Math.min(index, items.length - 1)];
    const target = next ? next.querySelector('button, select') : null;
    if (target) target.focus({ preventScroll: true });
    else if (homeEl) {
      const tabs = homeEl.querySelector('.ytk-tabs button, .ytk-tabs [role="tab"]');
      if (tabs) tabs.focus({ preventScroll: true });
      else document.activeElement && document.activeElement.blur && document.activeElement.blur();
    }
  }

  function newsIndex(videoId) {
    const items = homeEl ? [...homeEl.querySelectorAll('.ytk-news-item')] : [];
    return Math.max(0, items.findIndex((x) => x.dataset.video === videoId));
  }

  async function dismissNews(ids) {
    const index = ids.length === 1 ? newsIndex(ids[0]) : 0;
    await S.updateNews((st) => S.newsDismiss(st, ids));
    await afterNewsChange(index);
  }

  async function addNewsVideo(item, moduleId) {
    const index = newsIndex(item.videoId);
    let target = null;
    await updateModules((list) => {
      const r = S.addVideoLesson(list, moduleId, item);
      target = r.module;
      return r.modules;
    });
    if (target) toast('Adicionado a "' + target.title + '"');
    await afterNewsChange(index);
  }

  function renderNewsItem(item) {
    const mods = item.moduleIds.map((id) => findModule(id)).filter(Boolean);
    let add;
    if (mods.length > 1) {
      const sel = h('select', { class: 'ytk-select ytk-select-sm', 'aria-label': 'Módulo' },
        mods.map((m) => h('option', { value: m.id }, m.title)));
      add = h('div', { class: 'ytk-news-add' },
        sel,
        h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: () => addNewsVideo(item, sel.value) }, icon('plus'), 'Adicionar'));
    } else if (mods.length === 1) {
      add = h('button', {
        class: 'ytk-btn ytk-btn-accent ytk-btn-sm',
        type: 'button',
        title: 'Adiciona como última aula de "' + mods[0].title + '"',
        onclick: () => addNewsVideo(item, mods[0].id)
      }, icon('plus'), 'Adicionar ao módulo');
    }
    const url = '/watch?v=' + item.videoId;
    return h('div', { class: 'ytk-news-item', 'data-video': item.videoId, 'data-channel': item.channel },
      h('a', { href: url, class: 'ytk-news-thumb' }, thumbEl(item.videoId)),
      h('div', { class: 'ytk-news-body' },
        h('a', { href: url, class: 'ytk-news-title' }, item.title || 'Vídeo novo'),
        h('p', { class: 'ytk-muted' }, (item.channelName || 'Canal') + ' · ' + S.newsAgoText(item.published) + (mods.length === 1 ? ' · ' + mods[0].title : '')),
        h('div', { class: 'ytk-row-actions' },
          add,
          h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', title: 'Não mostrar mais este vídeo', onclick: () => dismissNews([item.videoId]) }, 'Dispensar')
        )
      )
    );
  }

  function renderNews(data) {
    const items = data.news;
    const shown = newsUi.expanded ? items : items.slice(0, NEWS_SHOW);
    const rest = items.length - shown.length;
    return h('section', { class: 'ytk-news', 'aria-label': 'Vídeos novos dos seus canais' },
      h('div', { class: 'ytk-news-head' },
        h('h2', { class: 'ytk-section-title' }, 'Vídeos novos dos seus canais', h('span', { class: 'ytk-count' }, String(items.length))),
        h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', onclick: () => dismissNews(items.map((x) => x.videoId)) }, 'Dispensar todos')
      ),
      h('div', { class: 'ytk-news-list' }, shown.map(renderNewsItem)),
      rest > 0 || newsUi.expanded
        ? h('button', {
            class: 'ytk-btn ytk-btn-ghost ytk-btn-sm ytk-news-more',
            type: 'button',
            onclick: () => {
              newsUi.expanded = !newsUi.expanded;
              renderHome();
            }
          }, newsUi.expanded ? 'Mostrar menos' : `Ver mais ${rest}`)
        : null
    );
  }

  // =========================================================
  // Backup: lembrete no painel e backup em 1 clique
  // =========================================================
  async function backupState(s) {
    if (!s.backupReminder) return null;
    const info = await S.getBackupInfo();
    const all = await chrome.storage.local.get(null);
    const status = S.backupStatus(info, all);
    // O automático espera um passo seu (o navegador pergunta onde salvar): avisa uma vez, sem esperar 7 dias.
    const { problem } = S.backupLine(info, s);
    const step = (problem === 'ask' || problem === 'confirm') && !(info.auto && info.auto.seen) && S.hasUserData(all);
    return { ...status, due: status.due || step, step: step ? problem : '' };
  }

  async function doBackup() {
    quietNotices();
    await YTKSET.backupNow();
    renderHome();
  }

  function renderBackupBar(status) {
    const later = async () => {
      quietNotices(); // um aviso por vez: o próximo só na próxima visita ao painel
      if (status.step) await S.saveAutoBackup((auto) => ({ ...auto, seen: true }));
      else await S.snoozeBackup();
      renderHome();
    };
    const title = status.step
      ? (status.step === 'confirm' ? 'Falta um passo para o backup automático.' : 'O backup automático está parado.')
      : status.lastAt ? `Seu último backup foi ${S.backupAgoText(status.days)}.` : 'Você ainda não fez backup.';
    return h('div', { class: 'ytk-backup-bar', role: 'status' },
      icon('download'),
      h('div', { class: 'ytk-backup-text' },
        h('b', null, title),
        h('span', null, status.step ? S.autoBackupHelp(status.step) : 'Módulos, progresso e anotações ficam só neste navegador. O arquivo de backup guarda tudo.')
      ),
      h('div', { class: 'ytk-backup-actions' },
        status.step
          ? YTKSET.autoProblemActions(status.step, renderHome)
          : h('button', { class: 'ytk-btn ytk-btn-primary', type: 'button', onclick: doBackup }, 'Fazer backup agora'),
        h('button', { class: 'ytk-btn', type: 'button', title: status.step ? 'Continua disponível na aba Ajustes' : 'Lembrar de novo em 3 dias', onclick: later }, status.step ? 'Agora não' : 'Depois')
      )
    );
  }

  function renderHero(data) {
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
    return h('div', { class: 'ytk-hero' },
      h('div', { class: 'ytk-hero-id' },
        brand(34),
        h('div', { class: 'ytk-hero-text' },
          h('h1', null, 'Meus estudos'),
          h('p', { class: 'ytk-muted' }, `${greet}. ${S.weekSoFarText((data.stats && data.stats.days) || {})}`)
        )
      ),
      h('div', { class: 'ytk-hero-actions' },
        data.modules.length ? M.renderSearch(data) : null,
        h('button', { class: 'ytk-btn ytk-hero-new', type: 'button', title: 'Novo módulo', 'aria-label': 'Novo módulo', onclick: () => openEditor(null) }, icon('plus'), h('span', null, 'Novo módulo'))
      )
    );
  }

  // =========================================================
  // Plano de hoje: de 1 a 3 aulas escolhidas para o dia, no topo do painel
  // =========================================================
  const PLAN_TITLE_ID = 'ytk-plan-title';

  function lessonName(l) {
    return (l && l.title) || 'Aula sem título';
  }

  // Redesenha e, se a ação veio do teclado, devolve o foco a um botão do plano (ou ao próximo cartão).
  async function afterPlanChange(byKeyboard, selector) {
    await renderHome();
    if (!byKeyboard || !homeEl) return;
    const target = (selector && homeEl.querySelector(selector)) ||
      homeEl.querySelector(':scope > .ytk-today > .ytk-plan button') ||
      homeEl.querySelector(':scope > .ytk-today button, .ytk-activity button');
    if (target) target.focus();
  }

  function openPlanPick(view, byKeyboard) {
    ui.planPick = { selected: view.items.map((x) => ({ videoId: x.videoId, moduleId: x.moduleId })) };
    afterPlanChange(byKeyboard, '.ytk-plan input:not(:disabled), .ytk-plan button');
  }

  const planSuggest = (data) => S.planSuggestions(data.modules, data.progress, data.plan, Date.now(), undefined, data.focus);

  // O convite do plano espera a vez dele entre os avisos; enquanto isso, um botão discreto abre a escolha.
  // Já houve algum estudo: tempo contado ou aula começada.
  function studied(data) {
    return Object.values((data.stats && data.stats.days) || {}).some((v) => Number(v) > 0) || Object.keys(data.progress).length > 0;
  }

  function planInviteDue(data) {
    if (!settings.todayPlan || ui.planPick || !studied(data)) return false; // quem está chegando já tem o que fazer: a primeira aula
    const view = S.planView(data.plan, data.modules, data.progress);
    return !view.total && !view.skipped && planSuggest(data).length > 0;
  }

  function planOpener(data, invited) {
    if (!settings.todayPlan || ui.planPick || invited) return null;
    const view = S.planView(data.plan, data.modules, data.progress);
    if (view.total || !planSuggest(data).length) return null;
    const open = h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm ytk-today-plan', type: 'button', onclick: (e) => openPlanPick(view, e.detail === 0) },
      icon('today'), 'Montar o plano de hoje');
    // disse "Agora não" hoje: dia livre, com a porta aberta para mudar de ideia
    if (view.skipped) return h('div', { class: 'ytk-day-off' }, owl('pausa', 44), h('div', null, h('b', null, 'Dia livre no plano'), open));
    return open;
  }

  function renderPlan(data, invited) {
    if (!settings.todayPlan) return null;
    const raw = data.plan;
    const view = S.planView(raw, data.modules, data.progress);
    if (ui.planPick) return renderPlanPick(data, view);
    if (view.total) return renderPlanList(data, view);
    if (!invited || view.skipped) return null;
    const sugg = planSuggest(data);
    if (!sugg.length) return null;
    const carried = sugg.filter((x) => x.from.startsWith('Ficou')).length;
    return h('section', { class: 'ytk-plan ytk-plan-invite', 'aria-labelledby': PLAN_TITLE_ID },
      icon('today'),
      h('div', { class: 'ytk-plan-text' },
        h('h2', { id: PLAN_TITLE_ID }, 'Plano de hoje'),
        h('p', null, 'Escolha de 1 a 3 aulas para hoje. Elas ficam aqui e vão sendo riscadas conforme você conclui.'),
        carried ? h('p', { class: 'ytk-plan-sub' }, carried === 1 ? '1 aula ficou do último plano e aparece entre as sugestões.' : `${carried} aulas ficaram do último plano e aparecem entre as sugestões.`) : null
      ),
      h('div', { class: 'ytk-plan-actions' },
        h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: (e) => openPlanPick(view, e.detail === 0) }, 'Montar o plano'),
        h('button', {
          class: 'ytk-btn ytk-btn-ghost ytk-btn-sm',
          type: 'button',
          title: 'Esconde o convite até amanhã',
          onclick: async (e) => {
            quietNotices();
            await S.updatePlan((p) => S.planSkip(p));
            await afterPlanChange(e.detail === 0);
            toast('Combinado. O convite volta amanhã.');
          }
        }, 'Agora não')
      )
    );
  }

  function renderPlanList(data, view) {
    const items = view.items.map((it) => {
      const p = data.progress[it.videoId];
      const name = lessonName(it.lesson);
      const meta = [it.moduleTitle];
      if (it.done) meta.push('Concluída');
      else if (p && p.t > 5) meta.push(`Parou em ${S.formatTime(p.t)}${p.d ? ' de ' + S.formatTime(p.d) : ''}`);
      return h('li', { class: 'ytk-plan-item' + (it.done ? ' is-done' : ''), 'data-vid': it.videoId },
        h('button', {
          class: 'ytk-check' + (it.done ? ' is-on' : ''),
          type: 'button',
          title: it.done ? 'Marcar como não concluída' : 'Marcar como concluída',
          'aria-label': (it.done ? 'Marcar como não concluída: ' : 'Marcar como concluída: ') + name,
          'aria-pressed': it.done ? 'true' : 'false',
          onclick: async (e) => {
            await setDone(it.videoId, !it.done);
            afterPlanChange(e.detail === 0, `.ytk-plan-item[data-vid="${it.videoId}"] .ytk-check`);
          }
        }, icon('check')),
        h('div', { class: 'ytk-plan-main' },
          h('span', { class: 'ytk-plan-name' }, name, tr(it.lesson)),
          h('span', { class: 'ytk-plan-meta' }, meta.filter(Boolean).join(' · '))
        ),
        h('div', { class: 'ytk-plan-row-actions' },
          it.done ? null : h('button', { class: 'ytk-btn ytk-btn-sm ytk-plan-go', type: 'button', 'aria-label': 'Assistir: ' + name, onclick: () => openLesson(it.moduleId, it.videoId) }, icon('play'), h('span', null, 'Assistir')),
          h('button', {
            class: 'ytk-btn ytk-btn-ghost ytk-icon-btn ytk-plan-remove',
            type: 'button',
            title: 'Tirar do plano de hoje',
            'aria-label': 'Tirar do plano de hoje: ' + name,
            onclick: async (e) => {
              await S.updatePlan((pl) => S.planRemove(pl, it.videoId));
              afterPlanChange(e.detail === 0);
            }
          }, icon('close'))
        )
      );
    });
    const head = h('div', { class: 'ytk-plan-head' },
      h('h2', { id: PLAN_TITLE_ID }, view.complete ? 'Plano de hoje cumprido!' : 'Plano de hoje'),
      h('span', { class: 'ytk-plan-count' }, S.planCountText(view)));
    return h('section', { class: 'ytk-plan ytk-plan-on' + (view.complete ? ' is-complete' : ''), 'aria-labelledby': PLAN_TITLE_ID },
      view.complete
        ? h('div', { class: 'ytk-plan-party' }, owl('festa', 64),
            h('div', null, head, h('p', { class: 'ytk-plan-sub' }, 'Tudo o que você escolheu para hoje está feito. Mandou bem!')))
        : [head, bar((view.done / view.total) * 100)],
      h('ol', { class: 'ytk-plan-list' }, items),
      h('div', { class: 'ytk-plan-foot' },
        h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', onclick: (e) => openPlanPick(view, e.detail === 0) },
          icon('edit'), view.complete && !view.full ? 'Pôr mais uma aula' : 'Editar plano')
      )
    );
  }

  // Escolha: aulas que já estão no plano e as sugestões (próxima aula de cada módulo e o que ficou do último plano).
  function renderPlanPick(data, view) {
    const pick = ui.planPick;
    const sugg = planSuggest(data);
    const options = [
      ...view.items.map((x) => ({ ...x, from: x.done ? 'Já concluída hoje' : 'No plano' })),
      ...sugg.filter((x) => !view.items.some((y) => y.videoId === x.videoId))
    ];
    // escolha de uma aula que não está mais entre as opções (concluída ou removida em outra aba) sai
    pick.selected = pick.selected.filter((x) => options.some((o) => o.videoId === x.videoId)).slice(0, S.PLAN_MAX);
    const isOn = (vid) => pick.selected.some((x) => x.videoId === vid);

    const count = h('span', { class: 'ytk-plan-count', 'aria-live': 'polite' });
    const save = h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button' }, 'Salvar plano');
    const inputs = [];
    const sync = () => {
      const n = pick.selected.length;
      count.textContent = `${n} de ${S.PLAN_MAX} escolhidas`;
      for (const inp of inputs) inp.disabled = !inp.checked && n >= S.PLAN_MAX;
      // plano vazio só pode ser salvo quando já havia aulas (salvar vazio = limpar o plano)
      save.disabled = !n && !view.total;
    };

    const rows = options.map((o) => {
      const inp = h('input', {
        type: 'checkbox',
        checked: isOn(o.videoId),
        onchange: (e) => {
          if (e.target.checked) {
            if (pick.selected.length >= S.PLAN_MAX) {
              e.target.checked = false;
              return;
            }
            pick.selected.push({ videoId: o.videoId, moduleId: o.moduleId });
          } else pick.selected = pick.selected.filter((x) => x.videoId !== o.videoId);
          sync();
        }
      });
      inputs.push(inp);
      return h('li', null,
        h('label', { class: 'ytk-plan-option' },
          inp,
          thumbEl(o.videoId, data.progress[o.videoId]),
          h('span', { class: 'ytk-plan-main' },
            h('span', { class: 'ytk-plan-name' }, lessonName(o.lesson), tr(o.lesson)),
            h('span', { class: 'ytk-plan-meta' }, [o.moduleTitle, o.from].filter(Boolean).join(' · '))
          )
        )
      );
    });

    save.addEventListener('click', async (e) => {
      const chosen = pick.selected.slice();
      await S.updatePlan((p) => S.planSet(p, chosen));
      ui.planPick = null;
      await afterPlanChange(e.detail === 0);
      toast(chosen.length ? 'Plano de hoje salvo' : 'Plano de hoje limpo');
    });
    sync();

    return h('section', { class: 'ytk-plan ytk-plan-pick', 'aria-labelledby': PLAN_TITLE_ID },
      h('div', { class: 'ytk-plan-head' }, h('h2', { id: PLAN_TITLE_ID }, 'O que você vai estudar hoje?'), count),
      options.length
        ? h('fieldset', null,
            h('legend', { class: 'ytk-plan-sub' }, `Escolha de 1 a ${S.PLAN_MAX} aulas.`),
            h('ul', { class: 'ytk-plan-options' }, rows))
        : h('div', { class: 'ytk-plan-none' }, owl('pausa', 64),
            h('div', null, h('b', null, 'Dia livre'), h('p', null, 'Não há aulas por fazer nos seus módulos ativos.'))),
      options.length ? h('p', { class: 'ytk-plan-hint' }, 'Quer outra aula? Abra o módulo e use o botão “Plano de hoje” ao lado dela.') : null,
      h('div', { class: 'ytk-plan-foot' },
        options.length ? save : null,
        h('button', {
          class: 'ytk-btn ytk-btn-ghost',
          type: 'button',
          onclick: (e) => {
            ui.planPick = null;
            afterPlanChange(e.detail === 0);
          }
        }, options.length ? 'Cancelar' : 'Fechar')
      )
    );
  }

  // Botão da lista de aulas do módulo: põe ou tira a aula do plano de hoje.
  function planToggle(m, l, done, data) {
    if (!settings.todayPlan) return null;
    const today = S.planToday(data.plan);
    const inPlan = today.items.some((x) => x.videoId === l.videoId);
    if (done && !inPlan) return null;
    const name = lessonName(l);
    return h('button', {
      class: 'ytk-btn ytk-btn-sm ytk-plan-toggle' + (inPlan ? ' is-on' : ''),
      type: 'button',
      title: inPlan ? 'Tirar do plano de hoje' : 'Pôr no plano de hoje',
      'aria-label': (inPlan ? 'Tirar do plano de hoje: ' : 'Pôr no plano de hoje: ') + name,
      'aria-pressed': inPlan ? 'true' : 'false',
      onclick: async (e) => {
        e.stopPropagation();
        const byKeyboard = e.detail === 0;
        let msg;
        // escolha do plano aberta na lista: acompanha a mudança, para o Salvar não desfazer
        const pick = ui.planPick;
        if (inPlan) {
          await S.updatePlan((p) => S.planRemove(p, l.videoId));
          if (pick) pick.selected = pick.selected.filter((x) => x.videoId !== l.videoId);
          msg = 'Saiu do plano de hoje';
        } else {
          const r = await S.updatePlan((p) => S.planAdd(p, l.videoId, m.id));
          if (r.added && pick && !pick.selected.some((x) => x.videoId === l.videoId)) pick.selected.push({ videoId: l.videoId, moduleId: m.id });
          if (r.added) msg = `No plano de hoje (${r.plan.items.length} de ${S.PLAN_MAX})`;
          else if (r.reason === 'full') msg = `O plano de hoje já tem ${S.PLAN_MAX} aulas. Tire uma para pôr esta.`;
          else msg = 'Essa aula já está no plano de hoje';
        }
        await renderHome();
        toast(msg);
        if (byKeyboard && homeEl) {
          const again = homeEl.querySelector(`.ytk-lesson[data-vid="${l.videoId}"] .ytk-plan-toggle`);
          if (again) again.focus();
        }
      }
    }, icon('today'), h('span', null, inPlan ? 'No plano' : 'Plano de hoje'));
  }

  // =========================================================
  // Só 10 minutos: começar é a parte difícil
  // =========================================================
  async function startSprint(cont) {
    await S.updateSprint((sp) => S.sprintStart(sp));
    openLesson(cont.m.id, cont.l.videoId);
  }

  // =========================================================
  // Bloco "Hoje", logo abaixo do título: a próxima aula (Assistir e Só 10 minutos), a meta e a
  // sequência ao lado e, embaixo, o plano de hoje. Tudo o que é para hoje fica num lugar só.
  // =========================================================
  function renderToday(data, sprint, streak, notice) {
    const target = S.nextLesson(data.modules, data.progress, data.focus);
    const running = sprint && sprint.state !== 'done';
    if (!data.modules.length && !running) return null; // sem módulos, a aba Módulos convida a criar o primeiro
    const days = (data.stats && data.stats.days) || {};
    return h('section', { class: 'ytk-today', 'aria-label': 'Hoje' },
      h('div', { class: 'ytk-today-top' },
        renderNext(target, sprint, data.modules, M.whyToday(target, data)),
        h('div', { class: 'ytk-today-side' },
          renderGoal(days, Number(data.settings.dailyGoal) || 0),
          renderStreak(streak),
          planOpener(data, notice === 'plano')
        )
      ),
      renderPlan(data, notice === 'plano')
    );
  }

  // A aula de agora. Com um combinado em andamento, mostra quanto falta; cumprido, oferece mais 10.
  function renderNext(target, sprint, modules, why = null) {
    const [pose, eyebrow, title, text] = !modules.length
      ? ['volta', 'Sem módulos', 'Você ainda não tem módulos.', 'Crie um módulo para começar.']
      : modules.every((m) => m.archived)
        ? ['pausa', 'Tudo arquivado', 'Seus módulos estão arquivados.', 'Traga um de volta ou crie o próximo.']
        : ['festa', 'Tudo em dia', 'Você concluiu todas as aulas dos seus módulos.', 'Que tal escolher o próximo assunto?'];
    const running = sprint && sprint.state !== 'done';
    const l = target && target.l;
    const open = () => target && openLesson(target.m.id, l.videoId);
    const head = target
      ? [
          h('div', { class: 'ytk-eyebrow' }, target.label),
          h('h3', { class: 'ytk-next-title' }, l.title || 'Aula', tr(l)),
          h('p', { class: 'ytk-next-meta' }, S.nextLessonMeta(target))
        ]
      : [
          h('div', { class: 'ytk-eyebrow' }, eyebrow),
          h('h3', { class: 'ytk-next-title' }, title),
          h('p', { class: 'ytk-next-meta' }, text)
        ];

    let status = null;
    let hint = null;
    const actions = [];
    if (running) {
      status = h('div', { class: 'ytk-sprint-status', role: 'status' },
        h('b', null, `Só 10 minutos em andamento: ${Math.floor(sprint.studied / 60)} de ${Math.round(sprint.goal / 60)} min`),
        bar(sprint.pct)
      );
      if (target) actions.push(h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: open }, icon('play'), 'Voltar à aula'));
      actions.push(h('button', {
        class: 'ytk-btn ytk-btn-ghost',
        type: 'button',
        title: 'Encerra o combinado de agora (o que você estudou continua contando)',
        onclick: async () => {
          await S.updateSprint(S.sprintEnd);
          renderHome();
        }
      }, 'Encerrar'));
    } else {
      if (target) actions.push(h('button', { class: 'ytk-btn ytk-btn-accent ytk-next-play', type: 'button', onclick: open }, icon('play'), 'Assistir'));
      if (settings.sprintCard && sprint && sprint.state === 'done') {
        status = h('div', { class: 'ytk-sprint-status is-done', role: 'status' }, h('b', null, 'Combinado de hoje cumprido. Boa!'));
        if (target) actions.push(h('button', { class: 'ytk-btn', type: 'button', onclick: () => startSprint(target) }, icon('clock'), 'Mais 10 minutos'));
      } else if (settings.sprintCard && target) {
        actions.push(h('button', {
          class: 'ytk-btn ytk-sprint-go',
          type: 'button',
          title: 'Abre a aula e avisa quando der 10 minutos. Depois, você decide se continua.',
          onclick: () => startSprint(target)
        }, icon('clock'), 'Só 10 minutos'));
        hint = h('p', { class: 'ytk-next-hint' }, 'Sem vontade? Combine só 10 minutos: o painel avisa quando der o tempo.');
      }
      if (!target) actions.push(newModuleButton());
    }

    const thumb = target
      ? h('div', { class: 'ytk-next-thumb', title: 'Assistir', onclick: open },
          thumbEl(l.videoId, target.p, target.p && target.p.d ? null : (Number(l.d) > 0 ? S.formatTime(l.d) : null)))
      : owl(pose, 104);
    return h('div', { class: 'ytk-next' + (target ? '' : ' is-empty') + (running ? ' is-sprint' : '') },
      thumb,
      h('div', { class: 'ytk-next-body' },
        head,
        why,
        status,
        actions.length ? h('div', { class: 'ytk-next-actions' }, actions) : null,
        hint
      )
    );
  }

  // Sequência que perdoa, ao lado da meta: dias seguidos e a folga.
  function renderStreak(info) {
    const note = info.count ? S.streakNote(info) : 'começa com 1 minuto de aula';
    const el = h('div', { class: 'ytk-streak ytk-stat-streak' },
      icon('flame'),
      h('div', null,
        h('b', null, info.count + (info.count === 1 ? ' dia' : ' dias')),
        h('span', null, ' de sequência'),
        note ? h('small', { class: 'ytk-stat-note' + (info.restYesterday ? ' is-warn' : '') }, note) : null
      )
    );
    el.title = 'Conta os dias com pelo menos 1 minuto de aula. Um dia sem estudo a cada 7 não quebra a sequência.' +
      (info.restDays.length
        ? ` ${info.restDays.length === 1 ? 'Folga usada' : info.restDays.length + ' folgas usadas'}, a última em ${info.restDays[0].slice(8, 10)}/${info.restDays[0].slice(5, 7)}.`
        : '');
    return el;
  }

  // Quem tem a vez no combinado é a aba, não a página: recarregar (F5) ou abrir a próxima aula na mesma
  // aba mantém a identidade e a página nova conta na hora (ver resolveTabId em shared.js). Até o service
  // worker responder, ou se ele não responder, vale um id só desta página, como antes.
  let tabId = S.uid();
  const tabIdReady = S.resolveTabId(() => chrome.runtime.sendMessage({ type: S.TAB_ID_MSG }), tabId).then((id) => (tabId = id));

  // Na aula: linha "Só 10 minutos · faltam N min" (só mostra; quem soma o tempo é o flush).
  let sprintLineTimer = null;
  function renderSprintLine(sp) {
    const el = watch.sprintEl;
    if (!el) return;
    const st = S.sprintStatus(sp);
    clearTimeout(sprintLineTimer);
    if (st && st.state === 'active') {
      setKids(el, h('span', null, h('b', null, 'Só 10 minutos'), ' · ' + S.sprintLeftText(st.left)), bar(st.pct));
      el.hidden = false;
      // some sozinha quando o combinado vence (3 h ou meia-noite), mesmo com o vídeo pausado
      const wait = S.sprintExpiresAt(sp) - Date.now();
      if (wait > 0) sprintLineTimer = setTimeout(updateSprintUi, Math.min(wait + 500, 2147483647));
    } else {
      el.replaceChildren();
      el.hidden = true;
    }
  }

  async function updateSprintUi() {
    try {
      renderSprintLine(await S.getSprint());
    } catch {
      // contexto da extensão invalidado: tenta na próxima
    }
  }

  // Soma o tempo de aula (do vídeo `vid`) no combinado; só a aba que fez a passagem para "cumprido"
  // avisa, e o aviso com "Parar por hoje" só aparece se você ainda está nessa aula.
  async function sprintTick(seconds, vid) {
    try {
      const r = await S.addSprintSeconds(await tabIdReady, seconds);
      renderSprintLine(r.sprint);
      if (!r.finished) return;
      if (vid && currentVideoId() === vid && watch.videoId === vid) showSprintCard(r.sprint.goal, r.sprint.total, vid);
      else toast('Combinado de ' + Math.round(r.sprint.goal / 60) + ' minutos cumprido. Boa!');
    } catch {
      // idem
    }
  }

  // Aviso leve, sem pausar o vídeo. Fica no topo do painel da aula, ao lado do vídeo (bloco normal,
  // alcançável pelo Tab), é anunciado numa região de status e fecha com Esc. Sai quando o vídeo muda.
  const sprintCard = { el: null, vid: null };
  function closeSprintCard() {
    if (sprintCard.el) sprintCard.el.remove();
    sprintCard.el = null;
    sprintCard.vid = null;
    document.removeEventListener('keydown', sprintCardKey, true);
  }

  function sprintCardKey(e) {
    if (e.key !== 'Escape' || !sprintCard.el || e.isComposing) return;
    const a = document.activeElement;
    if (a && a !== document.body && !sprintCard.el.contains(a) && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    closeSprintCard();
  }

  function announce(text) {
    let live = document.getElementById('ytk-live');
    if (!live) {
      live = h('div', { id: 'ytk-live', class: 'ytk-sr-only', role: 'status', 'aria-live': 'polite' });
      document.body.append(live);
    }
    live.textContent = '';
    setTimeout(() => (live.textContent = text), 50);
  }

  function showSprintCard(goal, total, vid) {
    closeSprintCard();
    const msg = `Você estudou ${Math.round(goal / 60)} min. ` + S.sprintDoneText(total);
    const card = h('div', { class: 'ytk ytk-focus-card ytk-sprint-card', role: 'region', 'aria-label': 'Combinado cumprido' },
      h('div', { class: 'ytk-focus-head' }, owl('festa', 56),
        h('div', null,
          h('b', null, 'Pronto, combinado cumprido!'),
          h('p', null, msg),
          h('span', { class: 'ytk-focus-sub' }, 'Quer continuar? (Esc fecha este aviso)'))),
      h('div', { class: 'ytk-focus-actions' },
        h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: closeSprintCard }, 'Continuar estudando'),
        h('button', {
          class: 'ytk-btn ytk-btn-sm',
          type: 'button',
          onclick: () => {
            // só age no vídeo em que o aviso apareceu
            if (currentVideoId() === sprintCard.vid) {
              watch.stopToday = sprintCard.vid;
              cancelAutoNext();
              if (watch.el && watch.videoId === sprintCard.vid) renderWatchLesson();
              const v = getVideo();
              if (v && !v.paused) v.pause();
            }
            closeSprintCard();
            toast('Até a próxima. O dia de hoje já conta.');
          }
        }, 'Parar por hoje')
      )
    );
    sprintCard.el = card;
    sprintCard.vid = vid;
    if (watch.el && watch.el.isConnected) {
      card.classList.add('ytk-sprint-inline');
      watch.el.prepend(card);
    } else document.body.append(card);
    document.addEventListener('keydown', sprintCardKey, true);
    announce('Combinado cumprido. ' + msg + ' Esc fecha o aviso.');
  }

  // Resumo da semana passada, de segunda a quarta, até fechar.
  function renderWeek(sum) {
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const close = h('button', {
      class: 'ytk-btn ytk-btn-ghost ytk-btn-sm',
      type: 'button',
      onclick: async (e) => {
        const byKeyboard = e.detail === 0;
        quietNotices();
        viewState = await S.setView({ weekSeen: sum.key });
        await renderHome();
        const nextBtn = byKeyboard && homeEl && homeEl.querySelector('.ytk-activity button');
        if (nextBtn) nextBtn.focus();
      }
    }, 'Fechar');
    const titleId = 'ytk-week-title';
    if (sum.empty) {
      return h('section', { class: 'ytk-week ytk-week-empty', 'aria-labelledby': titleId },
        owl('volta', 64),
        h('div', null,
          h('div', { class: 'ytk-week-head' },
            h('h2', { id: titleId }, `Sua semana de ${sum.label} ficou parada`),
            close
          ),
          h('p', null, 'Tudo bem, acontece. Esta semana começa agora: que tal só 10 minutos hoje?')
        )
      );
    }
    const num = (value, label) => h('div', { class: 'ytk-week-num' }, h('b', null, value), h('span', null, label));
    const lines = [];
    const compare = S.weekCompareText(sum);
    const best = sum.best && sum.activeDays > 1 ? `Seu melhor dia foi ${sum.best.weekday}, com ${S.formatDuration(sum.best.seconds)}.` : '';
    if (compare || best) lines.push(h('p', null, [compare, best].filter(Boolean).join(' ')));
    if (sum.top) {
      lines.push(h('p', null, 'Módulo que mais andou: ', h('b', null, sum.top.title),
        `, ${plural(sum.top.count, 'aula concluída', 'aulas concluídas')} (agora ${sum.top.done} de ${sum.top.total}).`));
    }
    let note = null;
    if (sum.note) {
      const n = sum.note;
      const mod = modules.find((m) => !m.archived && Array.isArray(m.lessons) && m.lessons.some((l) => l && l.videoId === n.videoId));
      const text = n.text.length > 280 ? n.text.slice(0, 279).trimEnd() + '…' : n.text;
      note = h('figure', { class: 'ytk-week-note' },
        h('blockquote', null, text),
        h('figcaption', null,
          h('span', null, 'Uma anotação sua para relembrar' + (n.title ? ': ' + n.title : '') + ' · ' + S.formatTime(n.t)),
          h('button', {
            class: 'ytk-btn ytk-btn-sm',
            type: 'button',
            onclick: () => openLesson(mod ? mod.id : '', n.videoId, n.t)
          }, icon('play'), 'Rever no vídeo')
        )
      );
    }
    return h('section', { class: 'ytk-week', 'aria-labelledby': titleId },
      h('div', { class: 'ytk-week-head' },
        h('h2', { id: titleId }, `Sua semana de ${sum.label}`),
        close
      ),
      h('div', { class: 'ytk-week-nums' },
        num(S.formatDuration(sum.seconds), 'de estudo'),
        num(plural(sum.activeDays, 'dia', 'dias'), 'com estudo'),
        num(plural(sum.lessons, 'aula', 'aulas'), sum.lessons === 1 ? 'concluída' : 'concluídas'),
        num(plural(sum.notes, 'anotação', 'anotações'), sum.notes === 1 ? 'escrita' : 'escritas')
      ),
      lines,
      note
    );
  }

  // Marco da sequência (3, 7, 30, 100 dias...) no dia em que você chega nele, até fechar.
  function milestoneKey(info) {
    const m = info.todayDone ? S.streakMilestone(info.count) : 0;
    const key = S.todayKey() + ':' + m;
    return m && viewState.milestone !== key ? key : '';
  }

  function renderMilestone(info) {
    const seenKey = milestoneKey(info);
    if (!seenKey) return null;
    const m = S.streakMilestone(info.count);
    return h('div', { class: 'ytk-sprint ytk-sprint-done ytk-milestone', role: 'status' },
      owl('festa', 64),
      h('div', { class: 'ytk-sprint-text' },
        h('b', null, `${m} dias de sequência!`),
        h('span', null, S.milestoneText(m))
      ),
      h('div', { class: 'ytk-sprint-actions' },
        h('button', {
          class: 'ytk-btn ytk-btn-ghost ytk-btn-sm',
          type: 'button',
          onclick: async (e) => {
            const byKeyboard = e.detail === 0;
            quietNotices();
            viewState = await S.setView({ milestone: seenKey });
            await renderHome();
            // pelo teclado, o foco segue para o próximo botão do painel em vez de cair no começo da página
            const nextBtn = byKeyboard && homeEl && homeEl.querySelector('.ytk-activity button');
            if (nextBtn) nextBtn.focus();
          }
        }, 'Fechar')
      )
    );
  }

  // =========================================================
  // Seu ano de estudo (uma linha, com o calendário estilo GitHub recolhido) e a meta de hoje
  // =========================================================
  function activityText(data) {
    const days = (data.stats && data.stats.days) || {};
    const sum = S.activitySummary(S.calendarWeeks(days));
    let done = 0;
    let lessons = 0;
    for (const m of data.modules) {
      const st = moduleStats(m, data.progress);
      done += st.done;
      lessons += st.total;
    }
    return S.activityLine({
      activeDays: sum.activeDays,
      yearSeconds: sum.totalSeconds,
      totalSeconds: Object.values(days).reduce((a, b) => a + (Number(b) || 0), 0),
      done,
      lessons
    });
  }

  function renderActivity(data) {
    const days = (data.stats && data.stats.days) || {};
    const goalMin = Number(data.settings.dailyGoal) || 0;
    const open = viewState.calendarOpen;
    // antes da primeira aula, um ano de zeros não diz nada: fica só a primeira conquista
    const fresh = !studied(data);
    if (fresh && !data.modules.length) return null;

    const head = fresh ? null : h('div', { class: 'ytk-activity-head' },
      h('div', null,
        h('h2', null, 'Seu ano de estudo'),
        h('span', { class: 'ytk-activity-sum' }, activityText(data))
      ),
      h('button', {
        class: 'ytk-btn ytk-btn-ghost',
        type: 'button',
        'data-fk': 'calendar',
        'aria-expanded': open ? 'true' : 'false',
        onclick: async () => {
          viewState = await S.setView({ calendarOpen: !open });
          renderHome();
        }
      }, open ? 'Esconder calendário' : 'Mostrar calendário')
    );

    return h('section', { class: 'ytk-activity' + (open && !fresh ? '' : ' is-closed') + (fresh ? ' is-fresh' : '') },
      head,
      open && !fresh ? renderHeatmap(S.calendarWeeks(days), goalMin) : null,
      M.renderWins(data)
    );
  }

  function renderGoal(days, goalMin) {
    if (!goalMin) {
      const seconds = Number(days[S.todayKey()]) || 0;
      return h('div', { class: 'ytk-goal' },
        h('div', { class: 'ytk-goal-head' }, h('b', null, 'Hoje'), h('span', null, `${S.formatDuration(seconds)} estudados`)),
        h('span', { class: 'ytk-goal-note' }, 'Sem meta diária. Escolha uma na aba Ajustes.')
      );
    }
    const g = S.goalToday(days, goalMin);
    const streak = S.goalStreak(days, goalMin);
    const streakText = streak > 1 ? `${streak} dias seguidos batendo a meta.` : '';
    const note = g.met
      ? (streakText || 'Meta batida.') + ' Volte amanhã para continuar.'
      : `Faltam ${S.formatDuration(Math.max(60, g.left))}.` + (streakText ? ' ' + streakText : '');
    return h('div', { class: 'ytk-goal' + (g.met ? ' is-met' : '') },
      h('div', { class: 'ytk-goal-head' },
        h('b', null, g.met ? 'Meta de hoje batida' : 'Meta de hoje'),
        h('span', null, `${S.formatDuration(g.seconds)} de ${S.goalLabel(goalMin)}`)
      ),
      bar(g.pct, 'ytk-bar ytk-goal-bar'),
      h('span', { class: 'ytk-goal-note' }, note)
    );
  }

  // o lado de cada quadrado (com o espaço) está em --ytk-cell, que cresce quando o painel é largo
  const cells = (n) => `calc(var(--ytk-cell) * ${n})`;

  function renderHeatmap(weeks, goalMin) {
    const today = S.todayKey();
    const months = h('div', { class: 'ytk-heat-months' },
      // sem os dias que ainda não chegaram: no fim de dezembro aparecia um "jan" sobrando
      S.monthLabels(weeks.map((col) => col.filter((c) => !c.future))).map((m) => {
        const el = h('span', null, m.label);
        el.style.left = cells(m.col);
        return el;
      })
    );
    const cols = weeks.map((col) =>
      h('div', { class: 'ytk-heat-col' },
        col.map((c) => {
          if (c.future) return h('span', { class: 'ytk-heat-cell is-future' });
          const date = new Date(c.time).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
          const label = c.seconds >= 60 ? S.formatDuration(c.seconds) : 'sem estudo';
          return h('span', {
            class: `ytk-heat-cell l${S.dayLevel(c.seconds, goalMin)}` + (c.key === today ? ' is-today' : ''),
            title: `${date}: ${label}`
          });
        })
      )
    );
    const grid = h('div', { class: 'ytk-heat-grid' }, cols);
    grid.style.width = cells(weeks.length);
    months.style.width = grid.style.width;

    const scroller = h('div', { class: 'ytk-heat-scroll' }, months, grid);
    // Mostra o fim (hoje) quando não cabe tudo.
    requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });

    const legend = h('div', {
      class: 'ytk-heat-legend',
      title: goalMin
        ? `Cores pela meta de ${S.goalLabel(goalMin)}: menos da metade, metade, meta batida e 1,5 vez a meta.`
        : 'Cores por minutos: até 15, até 30, até 60 e mais de 60.'
    },
      h('span', null, 'Menos'),
      [0, 1, 2, 3, 4].map((l) => h('span', { class: `ytk-heat-cell l${l}` })),
      h('span', null, 'Mais')
    );

    return h('div', { class: 'ytk-heat', role: 'group', 'aria-label': 'Calendário do último ano: quanto mais escuro o quadrado, mais tempo de estudo no dia' },
      h('div', { class: 'ytk-heat-wrap' },
        h('div', { class: 'ytk-heat-days' }, h('span', null, ''), h('span', null, 'seg'), h('span', null, ''), h('span', null, 'qua'), h('span', null, ''), h('span', null, 'sex'), h('span', null, '')),
        scroller
      ),
      legend
    );
  }

  function renderTabs(data) {
    const dueCount = S.dueReviews(data.notes, data.reviews).length;
    const tab = (id, label, count) =>
      h('button', {
        class: 'ytk-tab',
        type: 'button',
        role: 'tab',
        'data-fk': 'tab:' + id,
        'aria-selected': ui.tab === id ? 'true' : 'false',
        tabindex: ui.tab === id ? '0' : '-1',
        onclick: () => {
          ui.tab = id;
          renderHome();
        }
      }, label, count ? h('span', { class: 'ytk-tab-count', title: count + ' para revisar hoje' }, String(count)) : null);
    // padrão de abas: Tab entra na aba aberta, as setas trocam
    const onkeydown = (e) => {
      const all = [...e.currentTarget.children];
      const i = all.indexOf(document.activeElement);
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to === undefined || i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const next = all[(to + all.length) % all.length];
      next.focus();
      next.click();
    };
    return h('div', { class: 'ytk-tabs', role: 'tablist', 'aria-label': 'Meus estudos', onkeydown },
      tab('modules', 'Módulos'),
      tab('notes', 'Anotações'),
      tab('review', 'Revisar', dueCount),
      tab('settings', 'Ajustes')
    );
  }

  // Sem módulos: as duas portas de entrada, com um desenho de cada uma.
  function renderStart() {
    const art = (...kids) => h('div', { class: 'ytk-way-art', 'aria-hidden': 'true' }, kids);
    return h('div', { class: 'ytk-empty ytk-start' },
      h('div', null,
        h('h3', null, 'Monte seu primeiro módulo'),
        h('p', null, 'Um módulo é um curso seu, feito com vídeos do YouTube. O Focoruja guarda onde você parou, o que já concluiu e as suas anotações.')
      ),
      owl('volta', 112),
      h('div', { class: 'ytk-ways' },
        settings.quickAdd
          ? h('div', { class: 'ytk-way' },
              art(h('div', { class: 'ytk-way-video' }, h('b', null, '+ Estudos'), h('i'))),
              h('h4', null, 'Achou uma aula no YouTube?'),
              h('p', null, 'Passe o mouse no vídeo e clique em ', h('b', null, '+ Estudos'), '. Numa playlist, o botão ', h('b', null, 'Transformar em módulo'), ' traz todas as aulas.'),
              h('button', { class: 'ytk-btn', type: 'button', onclick: searchYouTube }, icon('search'), 'Procurar aulas'))
          : null,
        h('div', { class: 'ytk-way' },
          art(h('div', { class: 'ytk-way-link' }, h('span', null, 'youtube.com/playlist?list=…'), h('b', null, icon('plus')))),
          h('h4', null, 'Já tem o link?'),
          h('p', null, 'Cole o link de vídeos, de uma playlist ou de um canal. As aulas entram na ordem, com título e duração.'),
          newModuleButton())
      ),
      M.packsButton() // escondido enquanto não houver trilha na pasta modulos/
    );
  }

  // Põe o cursor na busca do YouTube; se ela não estiver à vista, abre uma busca pronta.
  function searchYouTube() {
    const box = [...document.querySelectorAll('ytd-masthead input[name="search_query"], ytd-masthead input#search')].find((el) => el.offsetParent !== null);
    if (!box) {
      location.href = '/results?search_query=' + encodeURIComponent('aula 1 curso completo');
      return;
    }
    box.focus();
    toast('Busque um assunto e clique em + Estudos no vídeo que gostar');
  }

  function renderModulesTab(data) {
    if (!data.modules.length) {
      return renderStart();
    }

    // A biblioteca: todos os módulos, por trilha. Os que estão em foco levam a etiqueta "Em foco".
    L.keep(data.modules);
    const wrap = h('div', { class: 'ytk-lib' + (L.picking() ? ' is-picking' : '') });
    const { groups, archived } = S.groupModulesByTrack(data.modules);
    const hasTracks = groups.some((g) => g.name);
    const active = data.modules.filter((m) => !m.archived);
    const lessons = active.reduce((a, m) => a + (m.lessons || []).length, 0);

    wrap.append(h('div', { class: 'ytk-lib-head' },
      h('h2', { class: 'ytk-section-title' }, 'Biblioteca'),
      h('span', { class: 'ytk-muted' }, `${active.length} ${active.length === 1 ? 'módulo' : 'módulos'} · ${lessons} ${lessons === 1 ? 'aula' : 'aulas'}`),
      h('div', { class: 'ytk-lib-actions' }, L.picking() ? [] : [M.focusButton(data), M.packsButton()], L.selectButton(data.modules))
    ));
    if (!hasTracks && data.modules.length >= 4 && !L.picking()) {
      wrap.append(h('p', { class: 'ytk-tip' }, 'Dica: em Editar, dê uma trilha aos módulos (ex.: Programação, Dinheiro) para agrupá-los. Arraste os cards para mudar a ordem.'));
    }
    groups.forEach((g, gi) => {
      const isLast = gi === groups.length - 1;
      wrap.append(renderTrack(g, data, { headed: hasTracks, withNew: isLast, few: active.length <= FEW_MODULES }));
    });
    if (!groups.length && !L.picking()) {
      wrap.append(h('div', { class: 'ytk-grid' }, newModuleCard()));
    }
    if (archived.length) wrap.append(renderArchived(archived, data));
    if (L.picking()) {
      wrap.append(L.pickBar(data.modules));
      return wrap;
    }
    if (data.news && data.news.length) wrap.append(renderNews(data));
    return wrap;
  }

  // Com poucos módulos a trilha já vem aberta; com muitos, abre quando você quiser (e fica como você deixou).
  const FEW_MODULES = 6;
  function trackOpen(name, few) {
    if (viewState.expanded.includes(name)) return true;
    if (viewState.collapsed.includes(name)) return false;
    return few;
  }

  function newModuleCard(track) {
    const open = () => openEditor(null, { track });
    return M.pressable(h('div', { class: 'ytk-card ytk-card-new', onclick: open }, icon('plus'), 'Novo módulo'), open, 'button');
  }

  async function applyMove(id, opts) {
    if (!id) return;
    await updateModules((list) => S.moveModule(list, id, opts));
    renderHome();
  }

  function clearDropMarks() {
    homeEl && homeEl.querySelectorAll('.drop-before, .drop-after, .is-drop-target').forEach((el) =>
      el.classList.remove('drop-before', 'drop-after', 'is-drop-target'));
  }

  // Área que recebe um card solto fora de outro card: vai para o fim da trilha.
  function dropZone(el, track) {
    el.addEventListener('dragover', (e) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!e.target.closest || !e.target.closest('.ytk-card[data-id]')) {
        clearDropMarks();
        el.classList.add('is-drop-target');
      }
    });
    el.addEventListener('dragleave', (e) => {
      if (!el.contains(e.relatedTarget)) el.classList.remove('is-drop-target');
    });
    el.addEventListener('drop', (e) => {
      if (!dragId) return;
      e.preventDefault();
      const id = dragId;
      clearDropMarks();
      applyMove(id, { track });
    });
  }

  function moduleCard(m, data) {
    const st = moduleStats(m, data.progress);
    const eta = m.archived ? null : S.moduleForecast(m, data.progress);
    const etaText = S.forecastText(eta);
    const picking = L.picking();
    const open = () => (picking ? L.toggle(m.id) : openModule(m.id));
    const card = h('div', {
      class: 'ytk-card' + (m.archived ? ' is-archived' : '') + (L.isPicked(m.id) ? ' is-picked' : ''),
      draggable: m.archived || picking ? 'false' : 'true',
      'data-id': m.id,
      onclick: open
    },
      h('div', { class: 'ytk-card-head' },
        avatar(m.channelAvatar, m.channelName || m.title, 48),
        h('div', null,
          h('h3', null, m.title),
          h('div', { class: 'ytk-card-sub' }, S.moduleCardSub(m, st.total))
        ),
        data.focus.includes(m.id) ? h('span', { class: 'ytk-card-focus' }, 'Em foco') : null,
        picking ? h('span', { class: 'ytk-card-tick', 'aria-hidden': 'true' }, icon('check')) : L.moreButton(m)
      ),
      m.description ? h('p', { class: 'ytk-card-desc' }, m.description) : null,
      h('div', { class: 'ytk-card-foot' },
        bar(st.pct),
        h('div', { class: 'ytk-card-meta' },
          st.total && st.done === st.total
            ? [h('span', { class: 'ytk-card-done' }, icon('check'), 'Concluído'), h('span', null, `${st.total} ${st.total === 1 ? 'aula' : 'aulas'}`)]
            : eta && eta.state === 'ok'
            ? [
                h('span', null, `${st.done}/${st.total} aulas · ${st.pct}%`),
                h('span', { class: 'ytk-card-eta', title: `${etaText.text.replace(/\.$/, '')}. ${etaText.detail}` },
                  icon('clock'), S.forecastShort(eta))
              ]
            : [h('span', null, `${st.done} de ${st.total} aulas`), h('span', null, st.pct + '%')]
        )
      )
    );
    M.pressable(card, open, picking ? 'checkbox' : 'link');
    if (picking) {
      card.dataset.fk = 'pick:' + m.id;
      card.setAttribute('aria-label', m.title);
      card.setAttribute('aria-checked', String(L.isPicked(m.id)));
    }
    if (m.archived || picking) return card;

    card.addEventListener('dragstart', (e) => {
      dragId = m.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', m.title);
      setTimeout(() => card.classList.add('is-dragging'), 0);
    });
    card.addEventListener('dragend', () => {
      dragId = null;
      card.classList.remove('is-dragging');
      clearDropMarks();
    });
    const after = (e) => {
      const r = card.getBoundingClientRect();
      return e.clientX > r.left + r.width / 2;
    };
    card.addEventListener('dragover', (e) => {
      if (!dragId || dragId === m.id) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      clearDropMarks();
      card.classList.add(after(e) ? 'drop-after' : 'drop-before');
    });
    card.addEventListener('drop', (e) => {
      if (!dragId || dragId === m.id) return;
      e.preventDefault();
      e.stopPropagation();
      const id = dragId;
      clearDropMarks();
      applyMove(id, { targetId: m.id, after: after(e) });
    });
    return card;
  }

  function renderTrack(g, data, { headed, withNew, few }) {
    const collapsed = headed && !trackOpen(g.name, few);
    const section = h('section', { class: 'ytk-track' + (collapsed ? ' is-collapsed' : '') });
    const grid = h('div', { class: 'ytk-grid' });
    for (const m of g.modules) grid.append(moduleCard(m, data));
    if (withNew && !L.picking()) grid.append(newModuleCard(g.name));
    dropZone(grid, g.name);

    if (headed) {
      let done = 0;
      let total = 0;
      for (const m of g.modules) {
        const st = moduleStats(m, data.progress);
        done += st.done;
        total += st.total;
      }
      const pct = donePct(done, total);
      const name = g.name || 'Sem trilha';
      const toggle = h('button', {
        class: 'ytk-track-toggle',
        type: 'button',
        'data-fk': 'track:' + g.name,
        'aria-expanded': collapsed ? 'false' : 'true',
        title: collapsed ? 'Mostrar módulos' : 'Recolher',
        onclick: async () => {
          const without = (list) => list.filter((n) => n !== g.name);
          viewState = await S.setView(collapsed
            ? { collapsed: without(viewState.collapsed), expanded: [...without(viewState.expanded), g.name] }
            : { collapsed: [...without(viewState.collapsed), g.name], expanded: without(viewState.expanded) });
          renderHome();
        }
      }, icon('next'), h('span', { class: 'ytk-track-name' }, name));

      const meta = h('span', { class: 'ytk-track-meta' },
        `${g.modules.length} ${g.modules.length === 1 ? 'módulo' : 'módulos'} · ${done}/${total} aulas · ${pct}%`);
      const head = h('div', { class: 'ytk-track-head' }, toggle, meta, h('div', { class: 'ytk-grow' }), bar(pct, 'ytk-bar ytk-track-bar'),
        L.picking() ? L.groupButton(g.modules, name) : g.name ? renameButton(g.name) : null);
      dropZone(head, g.name);
      section.append(head);
    }
    if (!collapsed) section.append(grid);
    return section;
  }

  function renameButton(oldName) {
    const btn = h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', title: 'Renomear trilha', 'aria-label': 'Renomear a trilha ' + oldName }, icon('edit'));
    btn.addEventListener('click', () => {
      const head = btn.parentNode;
      const input = h('input', { class: 'ytk-input ytk-track-input', type: 'text', value: oldName, 'aria-label': 'Nome da trilha' });
      let doneEditing = false;
      const finish = async (save) => {
        if (doneEditing) return;
        doneEditing = true;
        const next = input.value.trim();
        if (save && next && next !== oldName) {
          await updateModules((list) => list.map((m) => (S.trackOf(m) === oldName ? { ...m, track: next } : m)));
          const swap = (list) => list.map((c) => (c === oldName ? next : c));
          if (viewState.collapsed.includes(oldName) || viewState.expanded.includes(oldName)) {
            viewState = await S.setView({ collapsed: swap(viewState.collapsed), expanded: swap(viewState.expanded) });
          }
          toast('Trilha renomeada');
        }
        renderHome();
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
      head.querySelector('.ytk-track-toggle').replaceWith(input);
      btn.remove();
      input.focus();
      input.select();
    });
    return btn;
  }

  function renderArchived(archived, data) {
    const open = viewState.showArchived;
    const section = h('section', { class: 'ytk-track ytk-archived' + (open ? '' : ' is-collapsed') },
      h('div', { class: 'ytk-track-head' },
        h('button', {
          class: 'ytk-track-toggle',
          type: 'button',
          'data-fk': 'archived',
          'aria-expanded': open ? 'true' : 'false',
          onclick: async () => {
            viewState = await S.setView({ showArchived: !open });
            renderHome();
          }
        }, icon('next'), h('span', { class: 'ytk-track-name' }, 'Arquivados')),
        h('span', { class: 'ytk-track-meta' }, `${archived.length} ${archived.length === 1 ? 'módulo' : 'módulos'}`),
        L.picking() ? [h('div', { class: 'ytk-grow' }), L.groupButton(archived, 'Arquivados')] : null
      )
    );
    if (open) {
      const grid = h('div', { class: 'ytk-grid' });
      for (const m of archived) grid.append(moduleCard(m, data));
      section.append(grid);
    }
    return section;
  }

  // Previsão de término na página do módulo (some quando o módulo está concluído).
  function renderForecast(m, data) {
    const f = S.moduleForecast(m, data.progress);
    const t = S.forecastText(f);
    if (!t) return null;
    return h('div', { class: 'ytk-forecast' + (f.state === 'ok' ? ' is-ok' : '') },
      icon('clock'),
      h('div', null,
        h('div', { class: 'ytk-forecast-text' }, t.text),
        t.detail ? h('div', { class: 'ytk-forecast-detail' }, t.detail) : null
      )
    );
  }

  // Velocidade das aulas do módulo (a mesma que fica lembrada quando você muda no player).
  function renderSpeedPicker(m, data) {
    if (!settings.moduleSpeed) return null;
    const cur = (data.speeds && data.speeds[m.id]) || 1;
    const opts = S.SPEED_OPTIONS.includes(cur) ? S.SPEED_OPTIONS : [...S.SPEED_OPTIONS, cur].sort((a, b) => a - b);
    const select = h('select', {
      class: 'ytk-select',
      'aria-label': 'Velocidade das aulas deste módulo',
      onchange: async () => {
        const rate = Number(select.value);
        await S.saveModuleSpeed(m.id, rate);
        toast(rate === 1 ? 'Aulas deste módulo em velocidade normal' : 'Aulas deste módulo em ' + S.speedLabel(rate));
      }
    }, opts.map((r) => h('option', { value: String(r) }, S.speedLabel(r))));
    select.value = String(cur);
    return h('label', { class: 'ytk-speed', title: 'Mudar a velocidade no player também muda aqui' },
      h('span', null, 'Velocidade das aulas'), select);
  }

  function renderModuleView(m, data) {
    const st = moduleStats(m, data.progress);
    const lessons = m.lessons || [];
    const next = nextUndone(m, data.progress) || lessons[0];

    const head = h('div', { class: 'ytk-module-head' },
      avatar(m.channelAvatar, m.channelName || m.title, 88),
      h('div', { class: 'ytk-grow' },
        h('h1', null, m.title),
        m.channelName
          ? S.normalizeChannelUrl(m.channelUrl)
            ? h('a', { class: 'ytk-muted', href: S.normalizeChannelUrl(m.channelUrl), target: '_blank' }, m.channelName)
            : h('span', { class: 'ytk-muted' }, m.channelName)
          : null,
        // módulo que junta vários canais (sem canal próprio): quais canais dão as aulas
        S.moduleChannelsText(m) ? h('div', { class: 'ytk-muted ytk-module-channels' }, S.moduleChannelsText(m)) : null,
        m.description ? h('p', { class: 'ytk-muted' }, m.description) : null,
        // sem aulas não há o que medir nem velocidade para escolher
        !st.total ? null : h('div', { class: 'ytk-module-progress' },
          bar(st.pct),
          st.done === st.total
            ? h('span', { class: 'ytk-module-done' }, icon('check'), 'Módulo concluído')
            : h('span', { class: 'ytk-muted' }, `${st.done} de ${st.total} · ${st.pct}%`)
        ),
        renderForecast(m, data),
        data.focus.includes(m.id) || data.motiva.why[m.id] ? M.whyLine(m, data.motiva) : null,
        st.total ? renderSpeedPicker(m, data) : null,
        h('div', { class: 'ytk-row-actions' },
          next
            ? h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: () => openLesson(m.id, next.videoId) },
                icon('play'), !st.done ? 'Começar' : st.done === st.total ? 'Rever do começo' : 'Continuar')
            : null,
          M.focusToggle(m, data),
          h('button', { class: 'ytk-btn ytk-btn-ghost ytk-edit-module', type: 'button', onclick: () => openEditor(m) }, icon('edit'), 'Editar'),
          h('button', {
            class: 'ytk-btn ytk-btn-ghost',
            type: 'button',
            title: m.archived ? 'Volta para a lista de módulos' : 'Tira da lista principal sem apagar o progresso',
            onclick: async () => {
              await L.change([m.id], m.archived ? 'restore' : 'archive');
            }
          }, icon('archive'), m.archived ? 'Desarquivar' : 'Arquivar'),
          confirmButton('Excluir', 'Clique de novo para excluir', async () => {
            ui.view = 'list';
            await L.change([m.id], 'delete');
          }, 'ytk-btn ytk-btn-ghost ytk-btn-danger')
        )
      )
    );

    const list = h('div', { class: 'ytk-lessons' });
    let section = null;
    lessons.forEach((l, i) => {
      if ((l.section || '') !== (section || '')) {
        section = l.section || '';
        if (section) list.append(h('div', { class: 'ytk-lesson-section' }, section));
      }
      const p = data.progress[l.videoId];
      const done = !!(p && p.done);
      const noteCount = data.notes[l.videoId] ? data.notes[l.videoId].items.length : 0;
      const meta = [];
      if (done) meta.push(h('span', { class: 'ytk-lesson-ok' }, icon('check'), 'Concluída'));
      else if (p && p.t > 5) meta.push(h('span', null, `Parou em ${S.formatTime(p.t)}${p.d ? ' de ' + S.formatTime(p.d) : ''}`));
      if (noteCount) meta.push(h('span', null, noteCount === 1 ? '1 anotação' : `${noteCount} anotações`));
      const channel = S.lessonChannel(l, m);
      if (channel) meta.unshift(h('span', { class: 'ytk-lesson-channel' }, channel));

      const check = h('button', {
        class: 'ytk-check' + (done ? ' is-on' : ''),
        type: 'button',
        title: done ? 'Marcar como não concluída' : 'Marcar como concluída',
        'aria-label': (done ? 'Marcar como não concluída: ' : 'Marcar como concluída: ') + lessonName(l),
        'aria-pressed': done ? 'true' : 'false',
        'data-fk': 'check:' + l.videoId,
        onclick: async (e) => {
          e.stopPropagation();
          await setDone(l.videoId, !done);
          renderHome();
        }
      }, icon('check'));

      list.append(h('div', { class: 'ytk-lesson' + (done ? ' is-done' : ''), 'data-vid': l.videoId, onclick: () => openLesson(m.id, l.videoId) },
        check,
        thumbEl(l.videoId, (p && p.d) || !l.d ? p : { t: 0, ...p, d: l.d }), // a duração fica na miniatura
        h('div', null,
          h('div', { class: 'ytk-lesson-title' }, lessonLink(m, l, `${i + 1}. ${l.title || 'Aula sem título'}`)),
          meta.length ? h('div', { class: 'ytk-lesson-meta' }, meta) : null
        ),
        h('div', { class: 'ytk-lesson-side' }, planToggle(m, l, done, data))
      ));
    });

    if (!lessons.length) {
      list.append(emptyState('volta', 'Este módulo ainda não tem aulas', 'Cole o link de vídeos, de uma playlist ou de um canal.',
        h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: () => openEditor(m) }, icon('plus'), 'Adicionar aulas')));
    }

    const backBtn = () =>
      h('button', {
        class: 'ytk-btn ytk-back',
        type: 'button',
        onclick: () => {
          ui.view = 'list';
          renderHome();
          window.scrollTo({ top: 0 });
        }
      }, icon('back'), 'Meus estudos');

    return h('div', null,
      h('div', { class: 'ytk-crumbs' }, backBtn(),
        h('span', { class: 'ytk-muted' }, '/ ' + (S.trackOf(m) ? S.trackOf(m) + ' / ' : '') + m.title + (m.archived ? ' (arquivado)' : '')),
        M.renderSearch(data)),
      head,
      list,
      lessons.length > 6 ? h('div', { class: 'ytk-bottom-back' }, backBtn()) : null
    );
  }

  // O título da aula é um link de verdade: entra no Tab, abre com Enter e com Ctrl+clique em outra aba.
  // O clique no resto da linha continua abrindo a aula.
  function lessonLink(m, l, text) {
    return h('a', {
      class: 'ytk-lesson-link',
      href: '/watch?v=' + l.videoId,
      draggable: 'false',
      onclick: (e) => {
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        openLesson(m.id, l.videoId);
      }
    }, text, tr(l));
  }

  // ---------- aba Anotações ----------
  function lessonInfo(videoId) {
    for (const m of modules) {
      const l = (m.lessons || []).find((x) => x.videoId === videoId);
      if (l) return { m, l };
    }
    return null;
  }

  function noteGroups(data) {
    return Object.entries(data.notes)
      .map(([videoId, n]) => {
        const info = lessonInfo(videoId);
        const last = Math.max(0, ...(n.items || []).map((x) => x.at || 0));
        return { videoId, n, info, title: (info && info.l.title) || n.title || videoId, titlePt: (info && info.l.titlePt) || '', last };
      })
      .filter((g) => g.n.items && g.n.items.length)
      .sort((a, b) => b.last - a.last);
  }

  function renderNotesTab(data) {
    const results = h('div');
    // relê só as anotações: a busca, a rolagem e uma edição aberta ficam como estão
    const refresh = async (focusKey) => {
      data.notes = (await S.getAll()).notes;
      draw();
      YTKNOTES.focusNote(results, focusKey);
    };
    const draw = () => {
      const q = ui.q.trim().toLowerCase();
      const groups = noteGroups(data)
        .map((g) => {
          if (!q) return g;
          const titleHit = (g.title + ' ' + g.titlePt).toLowerCase().includes(q);
          const items = g.n.items.filter((it) => titleHit || it.text.toLowerCase().includes(q));
          return items.length ? { ...g, n: { ...g.n, items } } : null;
        })
        .filter(Boolean);

      if (!groups.length) {
        results.replaceChildren(
          q
            ? emptyState('volta', `Nada com “${ui.q.trim()}”`, 'Tente outra palavra ou só um pedaço dela.',
                h('button', {
                  class: 'ytk-btn',
                  type: 'button',
                  onclick: () => {
                    ui.q = search.value = '';
                    draw();
                    search.focus();
                  }
                }, 'Limpar busca'))
            : emptyState('foco', 'Nenhuma anotação ainda', 'Durante a aula, escreva no painel ao lado do vídeo. Cada anotação guarda o minuto exato, para você voltar direto a ele.', studyButton(data))
        );
        toolbar.hidden = !q;
        return;
      }
      toolbar.hidden = false;

      YTKNOTES.swap(results,
        groups.map((g) =>
          h('div', { class: 'ytk-note-group' },
            h('a', { href: '/watch?v=' + g.videoId, onclick: (e) => { e.preventDefault(); openLesson(g.info && g.info.m.id, g.videoId); } },
              thumbEl(g.videoId, data.progress[g.videoId])),
            h('div', null,
              h('h3', null, g.title, tr(g)),
              g.info ? h('p', { class: 'ytk-note-mod' }, g.info.m.title) : null,
              YTKNOTES.sorted(g.videoId, g.n.items).map((it) =>
                YTKNOTES.row(g.videoId, it, {
                  cls: 'ytk-note-line',
                  timeTitle: 'Abrir a aula neste momento',
                  onTime: () => openLesson(g.info && g.info.m.id, g.videoId, Math.max(1, it.t)),
                  refresh
                })
              )
            )
          )
        )
      );
    };

    const search = h('input', {
      class: 'ytk-input',
      type: 'search',
      placeholder: 'Buscar anotação',
      'aria-label': 'Buscar nas anotações',
      value: ui.q,
      oninput: (e) => {
        ui.q = e.target.value;
        draw();
      }
    });
    const toolbar = h('div', { class: 'ytk-notes-toolbar' },
      search,
      h('button', { class: 'ytk-btn', type: 'button', onclick: () => exportNotes(data) }, icon('download'), 'Exportar .md')
    );
    draw();

    return h('div', null, toolbar, results);
  }

  // =========================================================
  // Aba Revisar: revisão espaçada das anotações (1, 7 e 30 dias)
  // =========================================================
  function renderReviewTab(data) {
    const due = S.dueReviews(data.notes, data.reviews);
    const intro = h('p', { class: 'ytk-review-intro' },
      'Cada anotação volta para você 1, 7 e 30 dias depois de escrita. Releia, tente lembrar o contexto e marque como revisada.');

    if (!due.length) {
      const hasNotes = Object.values(data.notes).some((n) => n.items && n.items.length);
      const next = S.nextReviewIn(data.notes, data.reviews);
      const msg = !hasNotes
        ? 'Quando você anotar algo durante as aulas, a anotação aparece aqui no dia seguinte para revisar.'
        : next === null
          ? 'Todas as suas anotações já passaram pelas três revisões.'
          : next <= 1
            ? 'A próxima revisão é amanhã.'
            : `A próxima revisão é daqui a ${next} dias.`;
      return h('div', null,
        intro,
        emptyState('pausa', 'Nada para revisar hoje', msg, hasNotes ? null : studyButton(data))
      );
    }

    // Agrupa por vídeo, mantendo a ordem (mais antigas primeiro).
    const groups = [];
    const byVideo = new Map();
    for (const e of due) {
      let g = byVideo.get(e.videoId);
      if (!g) {
        const info = lessonInfo(e.videoId);
        const n = data.notes[e.videoId] || {};
        g = { videoId: e.videoId, info, title: (info && info.l.title) || n.title || e.videoId, titlePt: (info && info.l.titlePt) || '', entries: [] };
        byVideo.set(e.videoId, g);
        groups.push(g);
      }
      g.entries.push(e);
    }

    const seen = new Set(); // já marcadas uma a uma: "Marcar todas" não conta a mesma revisão duas vezes
    let left = due.length;
    const countEl = h('b', null, String(left));
    const updateCount = () => {
      countEl.textContent = String(left);
      const badge = homeEl && homeEl.querySelector('.ytk-tab[aria-selected="true"] .ytk-tab-count');
      if (badge) badge.textContent = String(left);
      if (!left) renderHome();
    };

    const line = (g, e) => {
      const el = h('div', { class: 'ytk-review-line' },
        h('button', { class: 'ytk-time', type: 'button', title: 'Abrir a aula neste momento', onclick: () => openLesson(g.info && g.info.m.id, g.videoId, Math.max(1, e.item.t || 0)) }, S.formatTime(e.item.t || 0)),
        h('div', { class: 'ytk-review-body' },
          h('p', null, e.item.text),
          h('span', { class: 'ytk-review-meta' }, `Revisão de ${e.label} · escrita em ${new Date(e.item.at).toLocaleDateString('pt-BR')}`)
        ),
        h('button', {
          class: 'ytk-btn ytk-review-done',
          type: 'button',
          onclick: async (ev) => {
            const btn = ev.currentTarget;
            btn.disabled = true;
            try {
              await S.markReviewed([e]);
            } catch {
              btn.disabled = false;
              toast('Não consegui salvar. Tente de novo');
              return;
            }
            seen.add(e);
            const group = el.closest('.ytk-note-group');
            el.remove();
            if (group && !group.querySelector('.ytk-review-line')) group.remove();
            left -= 1;
            updateCount();
          }
        }, icon('check'), 'Revisada')
      );
      return el;
    };

    return h('div', null,
      intro,
      h('div', { class: 'ytk-notes-toolbar ytk-review-toolbar' },
        h('p', null, countEl, ' para revisar hoje'),
        h('button', {
          class: 'ytk-btn',
          type: 'button',
          onclick: async (ev) => {
            const btn = ev.currentTarget;
            btn.disabled = true;
            try {
              await S.markReviewed(due.filter((e) => !seen.has(e)));
            } catch {
              btn.disabled = false;
              toast('Não consegui salvar. Tente de novo');
              return;
            }
            toast('Todas marcadas como revisadas');
            renderHome();
          }
        }, icon('check'), 'Marcar todas como revisadas')
      ),
      groups.map((g) =>
        h('div', { class: 'ytk-note-group' },
          h('a', { href: '/watch?v=' + g.videoId, onclick: (ev) => { ev.preventDefault(); openLesson(g.info && g.info.m.id, g.videoId); } },
            thumbEl(g.videoId, data.progress[g.videoId])),
          h('div', null,
            h('h3', null, g.title, tr(g)),
            g.info ? h('p', { class: 'ytk-note-mod' }, g.info.m.title) : null,
            g.entries.map((e) => line(g, e))
          )
        )
      )
    );
  }

  function exportNotes(data) {
    const groups = noteGroups(data);
    if (!groups.length) {
      toast('Nenhuma anotação para exportar');
      return;
    }
    const lines = ['# Anotações · Focoruja', '', `Exportado em ${new Date().toLocaleString('pt-BR')}`, ''];
    for (const g of groups) {
      lines.push(`## ${g.title}${g.titlePt ? ' (' + g.titlePt + ')' : ''}`);
      if (g.info) lines.push(`Módulo: ${g.info.m.title}`);
      lines.push(`https://youtu.be/${g.videoId}`, '');
      for (const it of g.n.items.slice().sort((a, b) => a.t - b.t)) {
        const text = it.text.replace(/\n/g, '\n  ');
        lines.push(`- [${S.formatTime(it.t)}](https://youtu.be/${g.videoId}?t=${Math.floor(it.t)}) ${text}`);
      }
      lines.push('');
    }
    download(`anotacoes-youtube-${S.todayKey()}.md`, lines.join('\n'));
  }

  // ---------- aba Ajustes ----------
  function renderSettingsTab(data) {
    return YTKSET.render(data.settings, {
      onChange: (key, value, next) => {
        settings = next;
        if (key === 'dailyGoal') toast('Meta salva');
        else if (key === 'focusMinutes') toast(value ? 'Modo foco: aviso depois de ' + S.focusLabel(value) : 'Modo foco desligado');
        else toast('Ajuste salvo');
        if (key === 'dailyGoal') renderHome();
      },
      onData: renderHome
    });
  }

  // =========================================================
  // Janela de criar / editar módulo
  // =========================================================
  function openEditor(mod, opts = {}) {
    if (opts.videoId && opts.videoId === currentVideoId() && !isAd()) {
      const duration = getVideo()?.duration;
      if (Number.isFinite(duration)) opts.duration = duration;
    }
    YTKEditor.open({
      mod, opts, modules, updateModules,
      onSaved(saved) {
        const vid = currentVideoId();
        if (vid && saved.lessons.some((l) => l.videoId === vid)) {
          sessionStorage.setItem('ytk-ctx', saved.id);
          track.isLesson = true;
          renderWatchLesson();
        }
        ui.view = 'module';
        ui.moduleId = saved.id;
        ui.tab = 'modules';
        if (location.pathname === '/') renderHome().then(() => {
          homeEl?.querySelector('.ytk-edit-module')?.focus({ preventScroll: true });
        });
        toast('Módulo salvo');
      }
    });
  }

  // =========================================================
  // Página do vídeo: painel da aula + anotações
  // =========================================================
  const watch = {
    el: null,
    lessonBox: null,
    sprintEl: null,
    stopToday: null,
    notesList: null,
    notesCount: null,
    textarea: null,
    timeLabel: null,
    videoId: null,
    ctx: null,
    noteT: null,
    listOpen: false,
    captions: []   // últimas frases da legenda vistas na tela (S.pushCaption)
  };

  const NOTE_HINT = 'Enter salva com o minuto do vídeo';

  function currentVideoId() {
    if (location.pathname !== '/watch') return null;
    const v = new URLSearchParams(location.search).get('v');
    return v && /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
  }

  function getVideo() {
    return document.querySelector('#movie_player video.html5-main-video') || document.querySelector('#movie_player video');
  }

  function isAd() {
    const p = document.getElementById('movie_player');
    return !!(p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting')));
  }

  function currentTime() {
    const v = getVideo();
    return v && !isAd() ? v.currentTime : 0;
  }

  function seek(t) {
    const v = getVideo();
    if (!v) return;
    v.currentTime = t;
    if (v.paused) v.play().catch(() => {});
  }

  // ---------- anotar com a legenda ----------
  function visibleCaption() {
    const root = document.querySelector('#movie_player .ytp-caption-window-container') || document.getElementById('movie_player');
    if (!root) return '';
    let lines = [...root.querySelectorAll('.caption-visual-line')].map((x) => x.textContent);
    if (!lines.length) lines = [...root.querySelectorAll('.ytp-caption-segment')].map((x) => x.textContent);
    return S.captionFromLines(lines);
  }

  function captionsOn() {
    const btn = document.querySelector('#movie_player .ytp-subtitles-button');
    return !!(btn && btn.getAttribute('aria-pressed') === 'true');
  }

  function noteFromCaption() {
    const text = S.pickCaption(visibleCaption(), watch.captions, Date.now());
    if (!text) {
      toast(captionsOn() ? 'Nenhuma fala na legenda agora' : 'Ligue as legendas do vídeo (botão CC ou tecla C) para copiar a frase');
      return;
    }
    const ta = watch.textarea;
    if (!ta.value.trim() || watch.noteT === null) {
      watch.noteT = currentTime();
      watch.timeLabel.textContent = 'Anotação em ' + S.formatTime(watch.noteT);
    }
    ta.value = S.insertCaption(ta.value, text);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function pageTitle() {
    const h1 = document.querySelector('ytd-watch-metadata h1');
    return (h1 && h1.textContent.trim()) || document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '');
  }

  function buildWatchPanel() {
    watch.lessonBox = h('div');
    watch.sprintEl = null;
    watch.notesList = h('div', { class: 'ytk-watch-notes' });
    watch.notesCount = h('span', { class: 'ytk-muted', style: 'font-weight:400;font-size:13px' });
    watch.timeLabel = h('span', null, NOTE_HINT);
    watch.textarea = h('textarea', {
      class: 'ytk-textarea',
      placeholder: 'O que vale lembrar desta parte?',
      title: 'Enter salva · Shift+Enter pula linha · Esc volta ao vídeo'
    });
    watch.textarea.addEventListener('input', () => {
      if (!watch.textarea.value.trim()) {
        watch.noteT = null;
        watch.timeLabel.textContent = NOTE_HINT;
      } else if (watch.noteT === null) {
        watch.noteT = currentTime();
        watch.timeLabel.textContent = 'Anotação em ' + S.formatTime(watch.noteT);
      }
    });
    watch.textarea.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        saveNote();
      } else if (e.key === 'Escape' && !e.isComposing) {
        // volta o teclado para o vídeo (os atalhos do YouTube e os nossos funcionam de novo)
        e.preventDefault();
        watch.textarea.blur();
      }
    });
    watch.textarea.addEventListener('keyup', (e) => e.stopPropagation());
    watch.textarea.addEventListener('keypress', (e) => e.stopPropagation());

    watch.tools = h('div', { class: 'ytk-watch-tools' });
    watch.el = h('div', { class: 'ytk ytk-watch' },
      watch.tools,
      watch.lessonBox,
      h('div', { class: 'ytk-divider' }),
      h('h3', null, 'Anotações', watch.notesCount),
      h('div', { class: 'ytk-note-form' },
        watch.textarea,
        h('div', { class: 'ytk-note-form-foot' },
          watch.timeLabel,
          h('div', { class: 'ytk-note-actions' },
            h('button', {
              class: 'ytk-btn ytk-btn-sm ytk-caption-btn',
              type: 'button',
              title: 'Copia para a anotação a frase da legenda que está na tela (as legendas do vídeo precisam estar ligadas)',
              onclick: noteFromCaption
            }, icon('subtitles'), 'Legenda'),
            h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: saveNote }, 'Salvar')
          )
        )
      ),
      watch.notesList
    );
  }

  async function mountWatch() {
    const vid = currentVideoId();
    if (!vid) return;
    if (!watch.el) buildWatchPanel();
    if (watch.videoId !== vid) {
      watch.videoId = vid;
      watch.noteT = null;
      watch.captions = [];
      if (sprintCard.el && sprintCard.vid !== vid) closeSprintCard();
      M.saveDraft(); // frase começada na aula anterior
      M.clearEnd();
      watch.textarea.value = '';
      watch.timeLabel.textContent = NOTE_HINT;
      cancelAutoNext();
    }
    await placeWatchPanel();
    updateWatchTools();
    renderWatchLesson();
    renderWatchNotes();
  }

  async function placeWatchPanel() {
    if (!watch.el || !currentVideoId()) return;
    const flexy = await waitFor('ytd-watch-flexy #secondary');
    if (!flexy || !currentVideoId()) return;
    const watchFlexy = document.querySelector('ytd-watch-flexy');
    watchDockTriggers(watchFlexy);
    if (placeDocked(watchFlexy)) return;
    const secondary = watchFlexy.querySelector('#secondary-inner') || watchFlexy.querySelector('#secondary');
    const secondaryVisible = secondary && secondary.offsetWidth > 0;
    if (secondaryVisible) {
      if (watch.el.parentNode !== secondary || secondary.firstElementChild !== watch.el) secondary.prepend(watch.el);
      watch.el.classList.remove('ytk-watch-below');
    } else {
      const below = watchFlexy.querySelector('#below');
      if (!below) return;
      const meta = below.querySelector('ytd-watch-metadata');
      if (meta) {
        if (meta.nextElementSibling !== watch.el) meta.after(watch.el);
      } else if (watch.el.parentNode !== below) below.prepend(watch.el);
      watch.el.classList.add('ytk-watch-below');
    }
  }

  // ---------- modo estudo: painel no espaço vazio ao lado do vídeo (modo teatro) ----------
  const dock = { flexy: null, frame: 0 };

  // Onde o painel cabe dentro do player, ou null (modo estudo desligado, fora do modo teatro,
  // tela cheia ou faixa ao lado do vídeo estreita demais).
  function dockTarget(watchFlexy) {
    if (!settings.studyMode || !watchFlexy) return null;
    if (!watchFlexy.hasAttribute('theater') || watchFlexy.hasAttribute('fullscreen') || document.fullscreenElement) return null;
    const box = watchFlexy.querySelector('#full-bleed-container');
    if (!box || !box.clientWidth || !box.clientHeight) return null;
    const video = box.querySelector('#movie_player video');
    const aspect = video && video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
    const bar = box.querySelector('.ytp-chrome-bottom');
    const controls = bar && bar.offsetHeight
      ? Math.max(0, box.getBoundingClientRect().bottom - bar.getBoundingClientRect().top)
      : 64;
    const pos = S.studyDock({ width: box.clientWidth, height: box.clientHeight, aspect, side: settings.studySide, controls });
    return pos ? { box, pos } : null;
  }

  // Encaixa o painel ao lado do vídeo quando dá; devolve false para ele voltar ao lugar de sempre.
  function placeDocked(watchFlexy) {
    const target = dockTarget(watchFlexy);
    const el = watch.el;
    const typing = document.activeElement === watch.textarea;
    document.documentElement.classList.toggle('ytk-study-docked', !!target);
    if (!target) {
      if (el.classList.contains('ytk-watch-dock')) {
        el.classList.remove('ytk-watch-dock');
        for (const k of ['left', 'top', 'width', 'maxHeight']) el.style[k] = '';
        updateWatchTools();
      }
      return false;
    }
    const { box, pos } = target;
    if (el.parentNode !== box) {
      box.append(el);
      if (typing) watch.textarea.focus({ preventScroll: true });
    }
    el.classList.remove('ytk-watch-below');
    if (!el.classList.contains('ytk-watch-dock') || el.dataset.side !== pos.side) {
      el.classList.add('ytk-watch-dock');
      el.dataset.side = pos.side;
      updateWatchTools();
    }
    el.style.left = pos.left + 'px';
    el.style.top = pos.top + 'px';
    el.style.width = pos.width + 'px';
    el.style.maxHeight = pos.height + 'px';
    return true;
  }

  // Refaz o encaixe quando o modo teatro, a tela cheia, o tamanho do player ou o vídeo mudam.
  function relayoutDock() {
    if (dock.frame) return;
    dock.frame = requestAnimationFrame(() => {
      dock.frame = 0;
      if (watch.el && currentVideoId()) placeWatchPanel();
    });
  }

  function watchDockTriggers(watchFlexy) {
    if (!watchFlexy || dock.flexy === watchFlexy) return;
    const first = !dock.flexy;
    dock.flexy = watchFlexy;
    new MutationObserver(relayoutDock).observe(watchFlexy, { attributes: true, attributeFilter: ['theater', 'fullscreen'] });
    const ro = new ResizeObserver(relayoutDock);
    ro.observe(watchFlexy);
    const box = watchFlexy.querySelector('#full-bleed-container');
    if (box) ro.observe(box);
    if (first) {
      document.addEventListener('fullscreenchange', relayoutDock);
      // eventos de mídia não sobem; na captura dá para ouvir o vídeo trocar de proporção
      document.addEventListener('loadedmetadata', relayoutDock, true);
    }
  }

  function updateWatchTools() {
    if (!watch.tools) return;
    const docked = !!(watch.el && watch.el.classList.contains('ytk-watch-dock'));
    const right = settings.studySide === 'right';
    setKids(watch.tools,
      docked
        ? h('button', {
            class: 'ytk-btn ytk-btn-ghost ytk-icon-btn ytk-dock-side',
            type: 'button',
            title: right ? 'Levar o painel para a esquerda do vídeo' : 'Levar o painel para a direita do vídeo',
            onclick: () => S.setSettings({ studySide: right ? 'left' : 'right' })
          }, icon('swap'))
        : null,
      h('button', {
        class: 'ytk-btn ytk-btn-ghost ytk-icon-btn ytk-study-toggle' + (settings.studyMode ? ' is-on' : ''),
        type: 'button',
        'aria-pressed': settings.studyMode ? 'true' : 'false',
        title: settings.studyMode
          ? 'Sair do modo estudo (a descrição e os botões do YouTube voltam)'
          : 'Modo estudo: esconde descrição e botões, centraliza o título e, no modo teatro, põe este painel ao lado do vídeo',
        onclick: () => S.setSettings({ studyMode: !settings.studyMode })
      }, icon('school'))
    );
  }

  // ---------- atalhos de teclado ----------
  function shortcutsHint() {
    const kbd = (t) => h('kbd', null, t);
    return h('div', { class: 'ytk-shortcuts-hint', title: S.SHORTCUTS.map((x) => x.keys + ': ' + x.label).join('\n') },
      kbd('N'), ' anotar', h('span', { class: 'ytk-sep' }, '·'),
      kbd('Alt+→'), ' próxima', h('span', { class: 'ytk-sep' }, '·'),
      kbd('Alt+C'), ' concluir');
  }

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag !== 'INPUT') return false;
    return !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(el.type || '');
  }

  function onShortcut(e) {
    if (!settings.shortcuts || e.defaultPrevented || e.target.closest?.('.ytk-editor')) return;
    const vid = currentVideoId();
    const target = (e.composedPath && e.composedPath()[0]) || e.target;
    if (e.key === '/') {
      M.onSearchKey(e, {
        panel: location.pathname === '/' && settings.homePanel && !!homeEl && homeEl.offsetParent !== null,
        busy: !!document.querySelector('.ytk-overlay'),
        editable: isEditable(target) || isEditable(document.activeElement)
      });
      return;
    }
    const ctx = vid ? findCtx(vid) : null;
    const action = S.shortcutAction({
      key: e.key, code: e.code, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey,
      shiftKey: e.shiftKey, isComposing: e.isComposing, editable: isEditable(target) || isEditable(document.activeElement)
    }, { watch: !!vid, lesson: !!ctx });
    if (!action) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (action === 'note') startNoteFromKey();
    else if (action === 'next') {
      const next = (ctx.m.lessons || [])[ctx.i + 1];
      if (next) openLesson(ctx.m.id, next.videoId);
      else toast('Esta é a última aula do módulo');
    } else if (action === 'done') toggleDoneFromKey(vid);
  }

  function startNoteFromKey() {
    if (!watch.el || !watch.el.isConnected) {
      toast('O painel de anotações ainda não apareceu nesta página');
      return;
    }
    if (!watch.textarea.value.trim()) {
      watch.noteT = currentTime();
      watch.timeLabel.textContent = 'Anotação em ' + S.formatTime(watch.noteT);
    }
    watch.textarea.scrollIntoView({ block: 'nearest' });
    watch.textarea.focus({ preventScroll: true });
  }

  async function toggleDoneFromKey(vid) {
    const p = await S.getProgress(vid);
    const done = !(p && p.done);
    await setDone(vid, done);
    toast(done ? 'Aula concluída' : 'Aula marcada como não concluída');
    if (done) lessonEnded(vid);
    else renderWatchLesson();
  }

  function findCtx(videoId) {
    const preferred = sessionStorage.getItem('ytk-ctx');
    const ordered = preferred ? [...modules].sort((a, b) => (a.id === preferred ? -1 : b.id === preferred ? 1 : 0)) : modules;
    for (const m of ordered) {
      const i = (m.lessons || []).findIndex((l) => l.videoId === videoId);
      if (i >= 0) return { m, i };
    }
    return null;
  }

  async function renderWatchLesson() {
    if (!watch.el) return;
    const vid = watch.videoId;
    const ctx = findCtx(vid);
    watch.ctx = ctx;
    const box = watch.lessonBox;

    if (!ctx) {
      const active = modules.filter((m) => !m.archived); // como no botão "+ Estudos": arquivado não recebe aula
      const select = h('select', { class: 'ytk-select', 'aria-label': 'Módulo' },
        active.map((m) => h('option', { value: m.id }, m.title)));
      setKids(box,
        h('h3', { class: 'ytk-watch-title' }, mark(22), 'Estudar este vídeo'),
        h('p', { class: 'ytk-muted' },
          active.length ? 'Adicione a um módulo para guardar onde parou e o que já viu.' : 'Crie um módulo com ele para guardar onde parou e o que já viu.'),
        active.length
          ? h('div', { class: 'ytk-add-row' },
              select,
              h('button', {
                class: 'ytk-btn ytk-btn-accent ytk-btn-sm',
                type: 'button',
                onclick: () => addToModule(select.value, vid)
              }, icon('plus'), 'Adicionar'))
          : null,
        h('div', { class: 'ytk-add-row' },
          h('button', {
            class: 'ytk-btn ytk-btn-sm' + (active.length ? '' : ' ytk-btn-accent'),
            type: 'button',
            onclick: () => openEditor(null, { videoId: vid })
          }, icon('plus'), 'Novo módulo com este vídeo'))
      );
      return;
    }

    const { m, i } = ctx;
    const lessons = m.lessons || [];
    const keys = lessons.map((l) => 'p:' + l.videoId);
    const endBefore = M.end.el;
    const raw = await chrome.storage.local.get(keys);
    if (watch.videoId !== vid) return;
    const progress = {};
    for (const l of lessons) progress[l.videoId] = raw['p:' + l.videoId];
    const st = moduleStats(m, progress);
    const done = !!(progress[vid] && progress[vid].done);
    const prev = lessons[i - 1];
    const next = lessons[i + 1];
    // desmarcou a aula: o cartão de fim sai. Se ele nasceu durante a leitura, a leitura é que está velha
    if (M.end.vid !== vid || (!done && M.end.el === endBefore)) M.clearEnd();

    const goHomeModule = () => {
      sessionStorage.setItem('ytk-open-module', m.id);
      location.href = '/';
    };

    const listBox = h('div', { class: 'ytk-watch-list' });
    let section = null;
    lessons.forEach((l, k) => {
      if ((l.section || '') !== (section || '')) {
        section = l.section || '';
        if (section) listBox.append(h('div', { class: 'ytk-watch-sec' }, section));
      }
      const isDone = !!(progress[l.videoId] && progress[l.videoId].done);
      const item = h('div', {
        class: 'ytk-watch-item' + (k === i ? ' is-current' : ''),
        'aria-current': k === i ? 'true' : null,
        onclick: () => k !== i && openLesson(m.id, l.videoId)
      },
        h('span', { class: 'ytk-dot' + (isDone ? ' is-on' : ''), title: isDone ? 'Concluída' : null }, isDone ? icon('check') : null),
        h('span', null, `${k + 1}. ${l.title || 'Aula'}`, tr(l))
      );
      listBox.append(k === i ? item : M.pressable(item, () => openLesson(m.id, l.videoId)));
    });

    const details = h('details', { open: watch.listOpen },
      h('summary', null, `Aulas do módulo (${lessons.length})`),
      listBox
    );
    details.addEventListener('toggle', () => {
      watch.listOpen = details.open;
      if (details.open) {
        const cur = listBox.querySelector('.is-current');
        if (cur) cur.scrollIntoView({ block: 'nearest' });
      }
    });

    keepAround(box, M.end.el, [
      h('button', {
        class: 'ytk-btn ytk-btn-ghost ytk-btn-sm ytk-watch-back',
        type: 'button',
        onclick: () => (location.href = '/')
      }, icon('back'), mark(20), 'Meus estudos'),
      M.pressable(h('div', { class: 'ytk-watch-mod', onclick: goHomeModule, title: 'Abrir o módulo' },
        avatar(m.channelAvatar, m.channelName || m.title, 40),
        h('div', null,
          h('b', null, m.title),
          h('span', null, `Aula ${i + 1} de ${lessons.length} · ${st.done === lessons.length ? 'módulo concluído' : st.done + (st.done === 1 ? ' concluída' : ' concluídas')}`)
        )
      ), goHomeModule),
      bar(st.pct),
      h('div', { class: 'ytk-watch-nav' },
        h('button', {
          class: 'ytk-btn ytk-btn-sm',
          type: 'button',
          disabled: !prev,
          title: prev ? prev.title : '',
          onclick: () => prev && openLesson(m.id, prev.videoId)
        }, icon('prev'), 'Anterior'),
        h('button', {
          class: 'ytk-btn ytk-btn-sm' + (done ? ' ytk-btn-ok' : ''),
          type: 'button',
          'aria-pressed': done ? 'true' : 'false',
          title: settings.shortcuts ? (done ? 'Marcar como não concluída (Alt+C)' : 'Concluir (Alt+C)') : '',
          onclick: async () => {
            await setDone(vid, !done);
            if (done) renderWatchLesson();
            else lessonEnded(vid);
          }
        }, icon('check'), done ? 'Concluída' : 'Concluir'),
        h('button', {
          class: 'ytk-btn ytk-btn-sm',
          type: 'button',
          disabled: !next,
          title: next ? next.title + (settings.shortcuts ? ' (Alt+→)' : '') : '',
          onclick: () => next && openLesson(m.id, next.videoId)
        }, 'Próxima', icon('next'))
      ),
      (watch.sprintEl = h('div', { class: 'ytk-sprint-line', hidden: true }))
    ], [
      settings.shortcuts ? shortcutsHint() : null,
      details
    ]);
    updateSprintUi();
  }

  // Troca o que está antes e depois de `keep` sem tirá-lo da página: quem está escrevendo no cartão de
  // fim de aula não perde o cursor quando o painel se atualiza.
  function keepAround(box, keep, before, after) {
    const real = (list) => list.filter((x) => x != null && x !== false);
    if (!keep) {
      setKids(box, before, after);
      return;
    }
    if (keep.parentNode !== box) box.append(keep);
    for (const el of [...box.childNodes]) if (el !== keep) el.remove();
    keep.before(...real(before));
    keep.after(...real(after));
  }

  async function addToModule(moduleId, videoId) {
    let title = '';
    try {
      title = (await fetchOEmbed(videoId)).title || '';
    } catch {
      title = pageTitle();
    }
    let target = null;
    await updateModules((list) => {
      const r = S.addVideoLesson(list, moduleId, { videoId, title });
      target = r.module;
      return r.modules;
    });
    if (target) {
      sessionStorage.setItem('ytk-ctx', target.id);
      track.isLesson = true;
      renderWatchLesson();
      toast('Adicionado a "' + target.title + '"');
    }
  }

  async function renderWatchNotes(focusKey) {
    if (!watch.el) return;
    const vid = watch.videoId;
    YTKNOTES.bindDraft(watch);
    const notes = await S.getNotes(vid);
    if (watch.videoId !== vid) return;
    const items = notes.items || [];
    watch.notesCount.textContent = items.length ? String(items.length) : '';
    const rows = YTKNOTES.sorted(vid, items).map((it) =>
      YTKNOTES.row(vid, it, { cls: 'ytk-watch-note', timeTitle: 'Ir para este momento', onTime: () => seek(it.t), refresh: renderWatchNotes }));
    YTKNOTES.swap(watch.notesList, rows.length ? rows : [
      h('div', { class: 'ytk-watch-empty' }, owl('foco', 48),
        h('div', null, h('b', null, 'De olho na aula'), h('p', null, 'Suas anotações aparecem aqui, cada uma no seu minuto.')))
    ]);
    YTKNOTES.focusNote(watch.notesList, focusKey);
  }

  async function saveNote() {
    const raw = watch.textarea.value;
    const text = raw.trim();
    const vid = watch.videoId;
    if (!text || !vid) return;
    const t = watch.noteT !== null ? watch.noteT : currentTime();
    const info = lessonInfo(vid);
    // limpa antes de gravar: Enter duas vezes seguidas não salva em dobro
    watch.textarea.value = '';
    watch.noteT = null;
    watch.timeLabel.textContent = NOTE_HINT;
    try {
      await S.addNote(vid, { t, text, title: info && info.l.title, pageTitle: pageTitle() });
      YTKNOTES.saveDraft(vid, watch.videoId === vid ? watch.textarea.value : '', watch.noteT);
    } catch {
      YTKNOTES.saveDraft(vid, raw, t);
      if (watch.videoId === vid && !watch.textarea.value) {
        watch.textarea.value = raw;
        watch.noteT = t;
      }
      toast('Não foi possível salvar. Recarregue a página: a anotação fica como rascunho.');
      return;
    }
    renderWatchNotes();
  }

  // Grava uma anotação de uma linha (fim de aula) no mesmo formato das outras.
  async function addNote(vid, { id, t, text }, leaving) {
    const info = lessonInfo(vid);
    const note = { id, t, text, title: info && info.l.title, pageTitle: pageTitle() };
    YTKNOTES.keepSending(vid, note);
    const sent = leaving && (await chrome.runtime.sendMessage({ type: S.NOTE_MSG, videoId: vid, note }).catch(() => null));
    if (!sent || !sent.ok) await S.addNote(vid, note);
    YTKNOTES.dropSending(id);
    if (watch.videoId === vid) renderWatchNotes();
  }

  // Frase do fim de aula que não chegou a ser gravada: vai para o campo de anotação da aula, como rascunho.
  function keepDraft(vid, t, text) {
    if (watch.videoId !== vid || !watch.textarea) return YTKNOTES.addDraft(vid, text, t);
    const cur = watch.textarea.value.trimEnd();
    watch.textarea.value = cur ? cur + '\n' + text : text;
    if (!cur) watch.noteT = t;
    YTKNOTES.saveDraft(vid, watch.textarea.value, watch.noteT);
  }

  // Escrevendo em algum campo do painel da aula? (a contagem da próxima aula espera)
  function typingHere() {
    if (!watch.el) return false;
    if ((watch.textarea && watch.textarea.value.trim()) || watch.el.querySelector('.ytk-note-edit')) return true;
    const a = document.activeElement;
    return !!(a && watch.el.contains(a) && a.matches('textarea, input[type="text"]'));
  }

  // ---------- fim de aula e próxima aula automática ----------
  // Minuto da frase do fim de aula: o do vídeo. No finzinho recua 5 s, para "abrir neste momento" não cair
  // no fim do vídeo; durante um anúncio vale o último ponto da aula.
  function endNoteTime() {
    const v = getVideo();
    if (!v || isAd()) return (track.prog && track.prog.t) || 0;
    return v.duration > 0 ? Math.min(v.currentTime, Math.max(0, v.duration - 5)) : v.currentTime;
  }

  // A aula acabou (chegou no ponto de conclusão, terminou ou foi concluída no botão): mostra o avanço no
  // painel da aula, sem tirar o cursor de lugar. Devolve { ctx, complete, first } ou null.
  async function lessonEnded(vid) {
    const ctx = findCtx(vid);
    if (!ctx || !watch.el || watch.videoId !== vid) return null;
    const vids = ctx.m.lessons.map((l) => l.videoId);
    const raw = await chrome.storage.local.get(vids.flatMap((v) => ['p:' + v, 'n:' + v]));
    const motiva = await S.getMotiva();
    if (watch.videoId !== vid) return null;
    const data = { progress: {}, notes: {} };
    for (const v of vids) {
      if (raw['p:' + v]) data.progress[v] = raw['p:' + v];
      if (raw['n:' + v]) data.notes[v] = raw['n:' + v];
    }
    const left = S.moduleLeft(ctx.m, data.progress);
    const complete = left.total > 0 && !left.left;
    const first = complete && !(motiva.done || []).includes(ctx.m.id);
    const el = M.showEnd(ctx, data, { time: endNoteTime, celebrate: first });
    await renderWatchLesson();
    announce(complete ? `Módulo ${ctx.m.title} concluído.` : `Aula ${ctx.i + 1} de ${left.total} concluída.`);
    // comemorado aqui: o painel não repete. Só vale se o cartão ficou à vista
    if (first) {
      setTimeout(() => {
        if (inView(el)) S.updateMotiva((m) => S.markCelebrated(m, [ctx.m.id])).catch(() => {});
      }, 1500);
    }
    return { ctx, complete, first, el };
  }

  function inView(el) {
    if (!el || !el.isConnected || document.visibilityState !== 'visible') return false;
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
  }

  async function startAutoNext() {
    const vid = watch.videoId;
    const r = await lessonEnded(vid);
    if (!r || watch.videoId !== vid) return;
    if (watch.stopToday && watch.stopToday === vid) return; // "Parar por hoje" neste vídeo
    const next = r.ctx.m.lessons[r.ctx.i + 1];
    if (!next || r.first) return; // fim da lista ou módulo que acabou de ser concluído: você decide o próximo
    M.startCount(r.ctx, next, cancelAutoNext);
  }

  function cancelAutoNext() {
    M.stopCount();
  }

  // =========================================================
  // Acompanhamento do vídeo: onde parou, concluída, tempo estudado
  // =========================================================
  const track = {
    vid: null,
    prog: null,
    loaded: false,
    isLesson: false,
    pendingResume: false,
    staleSrc: null,
    lastSrc: null,
    lastSrcVid: null,
    startedAt: 0,
    lastTick: 0,
    lastFlush: 0,
    acc: 0,
    dirty: false,
    endedHandled: false,
    autoplayDone: false,
    noAuto: false,
    speed: null,    // estado da velocidade nesta aula (S.speedStart/speedStep)
    speedMod: null  // módulo dono da velocidade
  };

  function startTrack(vid) {
    track.staleSrc = track.lastSrcVid && track.lastSrcVid !== vid ? track.lastSrc : null;
    track.vid = vid;
    track.prog = null;
    track.loaded = false;
    track.pendingResume = true;
    track.acc = 0;
    track.dirty = false;
    track.endedHandled = false;
    track.autoplayDone = false;
    track.noAuto = false;
    track.resume = null;
    track.speed = null;
    track.speedMod = null;
    track.startedAt = performance.now();
    track.lastTick = performance.now();
    track.isLesson = !!vid && isLessonVideo(vid);
    if (!vid) return;
    loadProgress(vid);
  }

  function loadProgress(vid) {
    return S.readProgress(vid).then(({ progress, gen }) => {
      if (track.vid !== vid) return;
      track.prog = progress || { t: 0, d: 0, w: 0, done: false };
      track.gen = gen;
      track.loaded = true;
    });
  }

  // Os dados foram trocados em outra tela (restaurar, apagar, desfazer). O player ainda está no ponto antigo:
  // a aba para de acompanhar e recarrega, para continuar do ponto que veio com os dados novos.
  function dataReplaced() {
    if (track.stopped) return;
    track.stopped = true;
    track.acc = 0;
    M.clearEnd(); // frase ainda no cartão vira rascunho
    // sem o minuto do endereço (&t=): vale o ponto que veio com os dados novos (tick)
    sessionStorage.setItem('ytk-restored', track.vid);
    const url = new URL(location.href);
    url.searchParams.delete('t');
    url.searchParams.delete('start');
    if (url.href === location.href || url.hash) {
      url.hash = '';
      history.replaceState(history.state, '', url.href);
      location.reload();
    } else location.replace(url.href);
  }

  // `leaving`: a página pode fechar já; grava direto, sem esperar a vez.
  async function flush(force, leaving) {
    if (track.stopped) return;
    if (!track.vid || !track.loaded || !track.isLesson) {
      track.acc = 0;
      return;
    }
    if (!track.dirty && !force && track.acc <= 0) return;
    const vid = track.vid;
    const acc = track.acc;
    track.acc = 0;
    track.dirty = false;
    track.lastFlush = performance.now();
    const p = track.prog;
    const gen = track.gen;
    p.w = Math.round((p.w || 0) + acc);
    p.at = Date.now();
    const write = (guard) => writeProgress(vid, p, acc, gen, guard);
    let ok;
    try {
      ok = await (leaving ? write(() => {}) : S.withLock('ytk-data', write));
    } catch { // não gravou: o tempo volta para a conta e vai na próxima
      p.w -= acc;
      if (track.vid === vid) {
        track.acc += acc;
        track.dirty = true;
      }
      return;
    }
    if (!ok) {
      if (track.vid === vid && track.gen === gen) dataReplaced();
      return;
    }
    if (acc > 0) sprintTick(acc, vid);
  }

  // false: os dados foram trocados desde que esta aba leu o progresso (não grava por cima).
  async function writeProgress(vid, p, acc, gen, guard) {
    const now = await S.readProgress(vid);
    if (now.gen !== gen) return false;
    const stored = now.progress || {};
    const merged = { ...stored, ...p };
    // Respeita "concluída" marcada em outra aba ou na lista de aulas.
    if (!p.done && stored.done && (stored.doneAt || 0) > (p.doneAt || 0)) {
      merged.done = p.done = true;
      merged.doneAt = p.doneAt = stored.doneAt;
    }
    guard();
    await S.setProgress(vid, merged);
    if (acc > 0) await S.addStudySeconds(acc);
    return true;
  }

  // ---------- velocidade por módulo ----------
  function setRate(video, rate) {
    try {
      video.playbackRate = rate;
    } catch (e) {
      // velocidade fora do que o navegador aceita: deixa como está
    }
  }

  function handleSpeed(video, vid, now) {
    if (!settings.moduleSpeed) {
      track.speed = null;
      return;
    }
    if (!track.speed) {
      const ctx = track.isLesson ? findCtx(vid) : null;
      const mid = ctx ? ctx.m.id : null;
      const saved = mid ? speeds[mid] || null : null;
      const r = S.speedStart(saved, video.playbackRate, now, lastAppliedSpeed);
      track.speed = r.state;
      track.speedMod = mid;
      lastAppliedSpeed = saved;
      if (r.apply != null) {
        setRate(video, r.apply);
        if (saved) toast('Velocidade do módulo: ' + S.speedLabel(saved));
      }
      return;
    }
    const r = S.speedStep(track.speed, video.playbackRate, now);
    track.speed = r.state;
    if (r.apply != null) setRate(video, r.apply);
    if (r.save != null) {
      if (!track.speedMod) {
        lastAppliedSpeed = null; // fora de módulo a velocidade é da pessoa
        return;
      }
      lastAppliedSpeed = r.save === 1 ? null : r.save;
      speeds = S.withModuleSpeed(speeds, track.speedMod, r.save);
      S.saveModuleSpeed(track.speedMod, r.save).catch(() => {});
      toast(r.save === 1 ? 'Velocidade normal para este módulo' : 'Velocidade ' + S.speedLabel(r.save) + ' lembrada para este módulo');
    }
  }

  // A velocidade do módulo mudou em outra aba ou na página do módulo: aplica na aula aberta.
  function applyChangedSpeed() {
    if (!settings.moduleSpeed || !track.speed || !track.speedMod) return;
    const rate = speeds[track.speedMod] || 1;
    const video = getVideo();
    if (!video || isAd() || rate === track.speed.known) return;
    track.speed = { ...track.speed, known: rate, until: 0 };
    lastAppliedSpeed = rate === 1 ? null : rate;
    setRate(video, rate);
  }

  // ---------- modo foco ----------
  // Conta o tempo de vídeo tocando fora dos módulos (grava a cada 10 s) e, passado o limite do dia,
  // pausa o vídeo e pergunta se você quer voltar aos estudos.
  const focusUi = { acc: 0, busy: false, card: null, pausedByUs: false };

  function focusTick(video, elapsed) {
    const limit = Number(settings.focusMinutes) || 0;
    if (!limit) {
      focusUi.acc = 0;
      hideFocusCard();
      return;
    }
    if (!video.paused && !video.ended) focusUi.acc += elapsed;
    if (focusUi.acc < 10 || focusUi.busy) return;
    const add = focusUi.acc;
    focusUi.acc = 0;
    focusUi.busy = true;
    S.addFocusSeconds(add)
      .then((st) => {
        if (S.focusDue(st, Number(settings.focusMinutes) || 0) && !track.isLesson && currentVideoId()) showFocusCard(st);
      })
      .catch(() => {})
      .finally(() => {
        focusUi.busy = false;
      });
  }

  function showFocusCard(st) {
    const msg = h('p', null, S.focusMessage(st.seconds));
    if (focusUi.card) {
      // já está na tela: só atualiza o tempo (não pausa de novo quem escolheu continuar assistindo)
      focusUi.card.querySelector('p').replaceWith(msg);
      return;
    }
    const video = getVideo();
    if (video && !video.paused && !isAd()) {
      video.pause();
      focusUi.pausedByUs = true;
    }
    const after = async (fn, resume) => {
      await S.updateFocus(fn).catch(() => {});
      const v = getVideo();
      hideFocusCard();
      if (resume && v && focusUi.pausedByUs) v.play().catch(() => {});
      focusUi.pausedByUs = false;
    };
    const card = h('div', { class: 'ytk ytk-focus-card', role: 'dialog', 'aria-label': 'Modo foco' },
      h('div', { class: 'ytk-focus-head' }, owl('volta', 56),
        h('div', null,
          h('b', null, 'Modo foco'),
          msg,
          h('span', { class: 'ytk-focus-sub' }, 'Quer voltar para os seus estudos?'))),
      h('div', { class: 'ytk-focus-actions' },
        h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: () => (location.href = '/') }, 'Voltar aos estudos'),
        modules.length && watch.el
          ? h('button', {
              class: 'ytk-btn ytk-btn-sm',
              type: 'button',
              title: 'Mostra o painel "Estudar este vídeo"; ao adicionar, o vídeo vira aula e o aviso some',
              onclick: () => {
                watch.el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                const sel = watch.lessonBox && watch.lessonBox.querySelector('select');
                if (sel) sel.focus({ preventScroll: true });
              }
            }, 'Adicionar a um módulo')
          : null,
        h('button', { class: 'ytk-btn ytk-btn-sm', type: 'button', onclick: () => after(S.focusSnooze, true) }, 'Mais ' + S.focusLabel(10)),
        h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', onclick: () => after(S.focusMute, true) }, 'Não avisar hoje')
      )
    );
    focusUi.card = card;
    document.body.append(card);
  }

  function hideFocusCard() {
    if (!focusUi.card) return;
    focusUi.card.remove();
    focusUi.card = null;
  }

  function hasTimeParam() {
    const sp = new URLSearchParams(location.search);
    return sp.has('t') || sp.has('start') || /[#&]t=/.test(location.hash);
  }

  async function tick() {
    const vid = currentVideoId();
    if (!vid && focusUi.card) hideFocusCard();
    if (!vid && sprintCard.el) closeSprintCard();
    if (vid !== track.vid) {
      await flush(true);
      startTrack(vid);
    }
    if (!vid || track.stopped) return;

    const now = performance.now();
    const elapsed = Math.min((now - track.lastTick) / 1000, 2);
    track.lastTick = now;

    if (settings.disableAutoplay && !track.autoplayDone) {
      const btn = document.querySelector('#movie_player .ytp-autonav-toggle-button');
      if (btn) {
        if (btn.getAttribute('aria-checked') === 'true') btn.click();
        track.autoplayDone = true;
      }
    }

    const video = getVideo();
    if (!video || !track.loaded || isAd()) return;
    if (track.staleSrc && video.src === track.staleSrc && now - track.startedAt < 8000) return;
    if (!(video.duration > 0) || !isFinite(video.duration)) return;
    const flexy = document.querySelector('ytd-watch-flexy');
    const flexyId = flexy && flexy.getAttribute('video-id');
    if (flexyId && flexyId !== vid) return;

    track.lastSrc = video.src;
    track.lastSrcVid = vid;
    handleSpeed(video, vid, now);
    if (watch.el && watch.videoId === vid) watch.captions = S.pushCaption(watch.captions, visibleCaption(), Date.now());
    if (!track.isLesson) {
      focusTick(video, elapsed);
      return;
    }
    hideFocusCard();

    const p = track.prog;
    const d = video.duration;

    if (track.pendingResume) {
      track.pendingResume = false;
      const restored = sessionStorage.getItem('ytk-restored') === vid;
      sessionStorage.removeItem('ytk-restored');
      if (restored && !p.done) track.resume = { target: Math.max(0, p.t || 0), until: now + 8000, tries: 0, exact: true };
      else if (settings.resume && !p.done && p.t > 10 && p.t < d - 15 && (!p.d || Math.abs(p.d - d) < 5) &&
          !hasTimeParam() && video.currentTime < p.t - 5) {
        track.resume = { target: p.t, until: now + 8000, tries: 0 };
        toast('Continuando de ' + S.formatTime(p.t));
      }
    }
    // O player do YouTube às vezes aplica a posição dele logo depois da nossa:
    // por alguns segundos, confere e reaplica o ponto onde você parou.
    if (track.resume) {
      const r = track.resume;
      if (now > r.until || r.tries >= 4) track.resume = null;
      else if (S.offResume(video.currentTime, r, now, video.playbackRate)) {
        video.currentTime = r.target;
        r.at = r.at || now;
        r.tries++;
        return;
      }
    }

    const t = video.currentTime;
    if (Math.abs(t - (p.t || 0)) >= 1 || p.d !== d) {
      p.t = t;
      p.d = d;
      track.dirty = true;
    }
    if (!video.paused && !video.ended) track.acc += elapsed;

    if (!p.done && !track.noAuto && (t / d) * 100 >= settings.completeAt) {
      p.done = true;
      p.doneAt = Date.now();
      track.dirty = true;
      await flush(true);
      const shown = await lessonEnded(vid);
      if (!shown || !inView(shown.el)) toast('Aula concluída');
    }

    if (video.ended && !track.endedHandled) {
      track.endedHandled = true;
      if (!p.done) {
        p.done = true;
        p.doneAt = Date.now();
        track.dirty = true;
      }
      await flush(true);
      if (settings.autoNext) startAutoNext();
      else lessonEnded(vid);
    } else if (!video.ended) {
      track.endedHandled = false;
    }

    if (now - track.lastFlush > 5000 || (video.paused && track.dirty)) await flush();
  }

  // =========================================================
  // Navegação e sincronização
  // =========================================================
  function route() {
    lastHref = location.href;
    YTKQuickAdd.route(settings.quickAdd, modules);
    document.documentElement.classList.toggle('ytk-on-home', location.pathname === '/');
    if (location.pathname === '/') mountHome();
    if (location.pathname === '/watch') mountWatch();
    else {
      M.saveDraft();
      cancelAutoNext();
      document.documentElement.classList.remove('ytk-study-docked');
    }
  }

  function onStorage(changes, area) {
    if (area !== 'local') return;
    if (changes.settings) {
      const before = settings;
      settings = { ...S.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
      if (location.pathname === '/' && settings.homePanel && !before.homePanel) mountHome();
      if (before.shortcuts !== settings.shortcuts && watch.el && currentVideoId()) renderWatchLesson();
      if ((before.studyMode !== settings.studyMode || before.studySide !== settings.studySide) && watch.el) {
        updateWatchTools();
        if (currentVideoId()) placeWatchPanel();
      }
    }
    if (changes.dataGen && track.vid && changes.dataGen.newValue !== track.gen) return dataReplaced();
    if (changes.sprint && watch.el && currentVideoId()) updateSprintUi();
    if (changes.speeds) {
      speeds = S.cleanSpeeds(changes.speeds.newValue);
      applyChangedSpeed();
    }
    if (changes.modules) {
      modules = Array.isArray(changes.modules.newValue) ? changes.modules.newValue : [];
      if (track.vid) track.isLesson = isLessonVideo(track.vid);
      if (watch.el && currentVideoId()) renderWatchLesson();
    }
    if (changes.settings || changes.modules) YTKQuickAdd.sync(settings.quickAdd, modules);
    const keys = Object.keys(changes);
    if (watch.el && currentVideoId()) {
      if (keys.includes('n:' + watch.videoId)) renderWatchNotes();
      const doneChanged = keys.some((k) => {
        if (!k.startsWith('p:')) return false;
        const a = changes[k].oldValue;
        const b = changes[k].newValue;
        return !!(a && a.done) !== !!(b && b.done);
      });
      if (doneChanged) renderWatchLesson();
    }
    // foco e conquistas gravados pelo próprio desenho: já estão na tela
    if (keys.length === 1 && changes.motiva && JSON.stringify(S.cleanMotiva(changes.motiva.newValue)) === shownMotiva) return;
    if (location.pathname === '/' && homeEl) scheduleHomeRender();
  }

  // A extensão foi recarregada (versão nova): este script ficou órfão e não salva mais nada.
  // Recarrega a página quando não atrapalha: aba em segundo plano, ou fora de um vídeo tocando
  // e sem nada sendo digitado. Senão mostra um aviso com botão e espera a aba sair de foco.
  function extensionAlive() {
    try {
      return !!(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function busyHere() {
    const v = getVideo();
    if (location.pathname === '/watch' && v && !v.paused && !v.ended) return true;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && a.closest('.ytk')) return true;
    return !!document.querySelector('.ytk-overlay');
  }

  // A versão nova responde? (arquivo exposto em web_accessible_resources). Recarregar antes
  // disso abriria a página sem a extensão, porque ela ainda está voltando.
  async function waitExtensionBack(extId, maxMs = 30000) {
    const url = `chrome-extension://${extId}/icons/icon16.png`;
    const end = Date.now() + maxMs;
    while (Date.now() < end) {
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (r.ok) return true;
      } catch {}
    }
    return false;
  }

  function watchOrphan() {
    const extId = extensionAlive() ? chrome.runtime.id : null;
    const timer = setInterval(async () => {
      if (extensionAlive()) return;
      clearInterval(timer);
      if (extId) await waitExtensionBack(extId);
      const reload = () => location.reload();
      if (document.hidden || !busyHere()) {
        reload();
        return;
      }
      document.addEventListener('visibilitychange', () => document.hidden && reload());
      const barEl = h('div', { class: 'ytk ytk-update-bar', role: 'status' },
        mark(24),
        h('span', null, 'O Focoruja foi atualizado.'),
        h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: reload }, 'Recarregar agora'),
        h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', title: 'Fechar', onclick: () => barEl.remove() }, icon('close'))
      );
      document.body.append(barEl);
    }, 3000);
  }

  async function init() {
    watchOrphan();
    const all = await S.getAll();
    settings = all.settings;
    modules = all.modules;
    speeds = all.speeds;
    // primeira vez desta versão: o que já estava concluído entra como visto, sem comemoração atrasada
    // (sem esperar: o painel e o acompanhamento da aula não dependem desta gravação)
    S.updateMotiva((cur) => (cur.done && cur.wins ? null : S.motivaSync(cur, all).motiva)).catch(() => {});

    chrome.storage.onChanged.addListener(onStorage);
    window.addEventListener('keydown', onShortcut, true);
    document.addEventListener('yt-navigate-finish', route);
    window.addEventListener('popstate', () => setTimeout(route, 0));
    setInterval(() => {
      if (location.href !== lastHref) route();
    }, 500);
    window.addEventListener('resize', debounce(placeWatchPanel, 300));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush(true, true);
      else checkHomeDay();
    });
    watchHomeDay();
    window.addEventListener('pagehide', () => {
      M.saveDraft(true);
      flush(true, true);
      S.releaseSprint(tabId).catch(() => {});
    });

    YTKNOTES.resend().catch(() => {});
    route();
    setInterval(() => {
      tick().catch(() => {});
    }, 1000);
  }

  init();
})();

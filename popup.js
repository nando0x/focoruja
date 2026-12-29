// Ícone da extensão: a próxima aula em um clique, o dia de hoje, os ajustes mais usados e o backup em uma linha.
(() => {
  const S = YTK;
  const { h, setKids, icon, bar } = YTKUI;
  const { owl, brand } = YTKCORUJA;
  const app = document.getElementById('app');
  const HOME = 'https://www.youtube.com/';

  // As abas do YouTube respondem o que têm aberto (ver src/aba.js). Assim a extensão não precisa da permissão
  // de ler os endereços das abas. Aba comum recusa na hora; a do YouTube pode estar ocupada e tem 1,5 s.
  async function youtubeTabs() {
    const [all, win] = await Promise.all([chrome.tabs.query({}), chrome.windows.getCurrent().catch(() => ({}))]);
    const ask = async (t) => {
      const timeout = new Promise((r) => setTimeout(r, 1500));
      const st = await Promise.race([chrome.tabs.sendMessage(t.id, { type: S.TAB_STATE_MSG }).catch(() => null), timeout]);
      return st ? { ...st, id: t.id, windowId: t.windowId, lastAccessed: t.lastAccessed, active: t.active && t.windowId === win.id } : null;
    };
    return (await Promise.all(all.map(ask))).filter(Boolean);
  }

  async function show(url, videoId) {
    const pick = S.pickYouTubeTab(await youtubeTabs().catch(() => []), videoId);
    if (pick) {
      await chrome.tabs.update(pick.tab.id, pick.ready ? { active: true } : { url, active: true });
      await chrome.windows.update(pick.tab.windowId, { focused: true }).catch(() => {});
    } else {
      await chrome.tabs.create({ url });
    }
    window.close();
  }

  const openLesson = (t) => show(S.lessonUrl(t.l.videoId, t.m.id), t.l.videoId);
  const openHome = () => show(HOME);

  // Cartão com a coruja: no meio na primeira vez, ao lado do texto (que ela olha) nas outras.
  const owlCard = (pose, title, text, button, side = true) =>
    h('section', { class: 'pop-empty' + (side ? ' is-side' : '') },
      owl(pose, 77),
      h('h2', null, title),
      h('p', null, text),
      h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: openHome }, button));

  function lessonCard(data, target, sprint) {
    const running = sprint && sprint.state !== 'done';
    if (!target) {
      if (data.modules.length && data.modules.every((m) => m.archived)) return owlCard('pausa', 'Tudo arquivado', 'Seus módulos estão arquivados. Traga um de volta ou crie o próximo.', 'Abrir o painel');
      return data.modules.length
        ? owlCard('festa', 'Tudo em dia', 'Você concluiu todas as aulas dos seus módulos. Que tal criar o próximo?', 'Abrir o painel')
        : owlCard('volta', 'Você ainda não tem módulos', 'Junte aulas num módulo, na ordem que você quer estudar.', 'Criar no painel');
    }
    const { l, p } = target;
    const verb = running ? 'Voltar à aula' : p && p.t > 0 && !p.done ? 'Continuar' : target.label === 'Comece por aqui' ? 'Começar' : 'Próxima aula';
    const pct = p && p.d && !p.done ? (p.t / p.d) * 100 : 0;
    return h('section', null,
      h('button', { class: 'pop-next', type: 'button', 'aria-label': `${verb}: ${l.title || 'Aula'}`, onclick: () => openLesson(target) },
        h('span', { class: 'pop-play' }, icon('play')),
        h('span', { class: 'pop-next-text' },
          h('small', null, verb),
          h('b', null, l.title || 'Aula'),
          h('small', { class: 'pop-meta' }, S.nextLessonMeta(target)),
          pct ? bar(pct) : null
        )
      ),
      running
        ? h('div', { class: 'pop-sprint' }, h('span', null, 'Só 10 minutos · ' + S.sprintLeftText(sprint.left)), bar(sprint.pct))
        : data.settings.sprintCard
          ? h('button', {
              class: 'ytk-btn pop-ten',
              type: 'button',
              title: 'Abre a aula e avisa quando der 10 minutos. Depois, você decide se continua.',
              onclick: async () => {
                await S.updateSprint((sp) => S.sprintStart(sp));
                await openLesson(target);
              }
            }, icon('clock'), sprint ? 'Mais 10 minutos' : 'Só 10 minutos')
          : null
    );
  }

  // Dias seguidos, ao lado da marca. Sem sequência não aparece nada (nada de "0 dias").
  function streakPill(days) {
    const streak = S.streakInfo(days);
    if (!streak.count) return null;
    return h('p', { class: 'pop-streak', title: S.streakNote(streak) || null }, icon('flame'), h('b', null, String(streak.count)),
      h('span', null, streak.count === 1 ? 'dia' : 'dias seguidos'));
  }

  // `party`: a coruja comemora a meta batida, se já não houver outra coruja na tela.
  function today(days, goalMin, party) {
    const g = S.goalToday(days, goalMin);
    return h('section', { class: 'pop-goal' + (g.met && party ? ' has-owl' : ''), 'aria-label': 'Hoje' },
      g.met && party ? owl('festa', 44) : null,
      h('b', null, g.met ? 'Meta de hoje batida!' : goalMin ? 'Meta de hoje' : 'Hoje'),
      h('span', null, goalMin ? `${S.formatDuration(g.seconds)} de ${S.goalLabel(goalMin)}` : `${S.formatDuration(g.seconds)} estudados`),
      goalMin ? bar(g.pct) : null
    );
  }

  function backup(info, settings) {
    const st = S.backupLine(info, settings);
    return h('button', { class: 'pop-backup' + (st.warn ? ' is-warn' : ''), type: 'button', title: st.problem ? S.autoBackupHelp(st.problem) : 'Abrir o backup nos ajustes', onclick: openOptions },
      icon('download'), h('span', null, st.text));
  }

  function openOptions() {
    chrome.runtime.openOptionsPage();
    window.close();
  }

  const quick = (settings) =>
    h('section', { class: 'pop-quick', 'aria-label': 'Ajustes rápidos' },
      S.SETTINGS_META.filter((m) => m.quick).map((m) => YTKSET.settingRow(m, settings, { compact: true })));

  async function draw() {
    const [all, data] = [await chrome.storage.local.get(null), await S.getAll()];
    const days = (data.stats && data.stats.days) || {};
    const head = h('header', null, h('h1', null, brand(26)), streakPill(days));
    const options = h('button', { class: 'ytk-btn ytk-btn-ghost pop-options', type: 'button', onclick: openOptions }, 'Todos os ajustes');
    if (S.needsWelcome(all)) { // primeira vez: só o convite. Meta, sequência e backup ainda não dizem nada
      setKids(app, head,
        owlCard('volta', 'Bora estudar?', 'Escolha as aulas e eu troco o feed do YouTube por elas, com seu progresso e suas anotações.', 'Começar no YouTube', false),
        quick(data.settings), h('footer', null, options));
      return;
    }
    const focus = S.focusModules(await S.getMotiva(), data.modules).map((m) => m.id); // a mesma aula que o painel propõe
    const [info, sprint] = [await S.getBackupInfo(), S.sprintStatus(await S.getSprint())];
    const target = S.nextLesson(data.modules, data.progress, focus);
    setKids(app, head,
      lessonCard(data, target, sprint),
      today(days, Number(data.settings.dailyGoal) || 0, !!target),
      quick(data.settings),
      backup(info, data.settings),
      h('footer', null,
        h('button', { class: 'ytk-btn ytk-btn-ghost pop-home', type: 'button', onclick: openHome }, 'Meus estudos'),
        options)
    );
  }

  draw();

  // Atualizada com o navegador fechado, a extensão pode ficar com o service worker antigo (sem backup automático):
  // ele não responde ao ping. Recarrega a extensão, no máximo uma vez por versão.
  async function healWorker() {
    const version = chrome.runtime.getManifest().version;
    if (localStorage.getItem('ytk-healed') === version) return;
    const r = await chrome.runtime.sendMessage({ type: S.PING_MSG }).catch(() => null);
    localStorage.setItem('ytk-healed', version);
    if (!r) chrome.runtime.reload();
  }
  healWorker().catch(() => {});
})();

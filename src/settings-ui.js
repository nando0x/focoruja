// Ajustes e dados (backup, restaurar, importar, apagar): a mesma tela na aba Ajustes do painel e na página de opções.
// Os ajustes vêm de SETTINGS_META e SETTINGS_GROUPS (shared.js); aqui só se monta a tela.
var YTKSET = (() => {
  const S = YTK;
  const { h, setKids, icon, toast } = YTKUI;

  // ---------- avisos e janelas ----------
  // O leitor de tela só lê uma região que já estava na página quando o texto chega: por isso ela é fixa,
  // separada do aviso visível, e o texto entra um instante depois.
  let live = null;
  let liveTimer = null;
  function speak(text) {
    if (!live || !live.isConnected) {
      live = h('div', { class: 'ytk-sr-only', role: 'status' });
      document.body.append(live);
    }
    live.textContent = '';
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => (live.textContent = text), 120);
  }

  function say(text) {
    toast(text);
    speak(text);
  }

  // A tela é remontada depois de cada ação. O foco volta para o mesmo controle na tela nova.
  const twin = (el) => {
    const row = el.closest('[data-key]');
    if (row) return document.querySelector(`.ytk-settings [data-key="${row.dataset.key}"] :is(input, select)`);
    const act = el.closest('[data-act]');
    return act && (document.querySelector(`.ytk-settings [data-act="${act.dataset.act}"]`) || document.querySelector('.ytk-settings [data-act="backup"]'));
  };
  function refocus(el, retry = true) {
    const to = el && (el.isConnected ? el : twin(el));
    if (to) to.focus({ preventScroll: true });
    else if (el && retry) setTimeout(() => refocus(el, false), 100); // as linhas de backup entram depois de ler os dados
  }

  // Aviso com um botão (ex.: Desfazer). Fica 10 s, e o tempo não corre com o mouse ou o teclado nele.
  function actionToast(text, label, onAction, focus = false) {
    document.querySelectorAll('.ytk-toast').forEach((t) => t.remove());
    let timer = null;
    const close = () => {
      clearTimeout(timer);
      el.remove();
    };
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(close, 10000);
    };
    const btn = h('button', { type: 'button', onclick: () => { close(); onAction(); } }, label);
    const el = h('div', { class: 'ytk-toast ytk-toast-action', role: 'group', 'aria-label': text }, h('span', null, text), btn);
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', start);
    btn.addEventListener('focus', () => clearTimeout(timer));
    btn.addEventListener('blur', start);
    document.body.append(el);
    speak(text);
    start();
    if (focus) btn.focus();
    return el;
  }

  // Janela de confirmação. `run` é a ação do botão principal: se falhar, o erro aparece na janela e nada fecha.
  let dialogs = 0;
  function confirmDialog({ title, body, label, danger = false, run }) {
    const back = document.activeElement;
    const error = h('p', { class: 'ytk-dialog-error', role: 'alert', hidden: true });
    const cancel = h('button', { class: 'ytk-btn ytk-btn-ghost', type: 'button' }, 'Cancelar');
    const go = h('button', { class: 'ytk-btn ' + (danger ? 'ytk-btn-danger' : 'ytk-btn-accent'), type: 'button' }, label);
    const textId = 'ytk-dialog-text-' + ++dialogs;
    const overlay = h('div', { class: 'ytk ytk-overlay' },
      h('div', { class: 'ytk-modal ytk-dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title, 'aria-describedby': textId },
        h('h2', null, title), h('div', { id: textId }, body), error,
        h('div', { class: 'ytk-modal-foot' }, cancel, go)
      )
    );
    let busy = false;
    const close = () => {
      if (busy) return;
      overlay.remove();
      refocus(back);
    };
    cancel.addEventListener('click', close);
    overlay.addEventListener('mousedown', (e) => e.target === overlay && close());
    overlay.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === cancel ? go : cancel).focus();
      }
    });
    go.addEventListener('click', async () => {
      if (busy) return;
      busy = go.disabled = true;
      error.hidden = true;
      try {
        await run();
        busy = false;
        close();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        busy = go.disabled = false;
        go.focus();
      }
    });
    document.body.append(overlay);
    cancel.focus();
  }

  // ---------- backup ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Acompanha o download até ele terminar. A página do YouTube não tem chrome.downloads: quem olha é o service
  // worker, uma pergunta curta por vez (ele pode dormir enquanto a janela "Salvar como" está aberta).
  async function downloadResult(url, size) {
    const ask = async () => {
      if (chrome.downloads) return S.downloadState(url, size);
      const r = await chrome.runtime.sendMessage({ type: S.DOWNLOAD_STATE_MSG, url, size });
      return (r && r.state) || 'none';
    };
    for (let blank = 0; blank < 20; ) {
      await wait(150);
      const state = await ask().catch(() => 'none');
      if (state === 'none') blank++; // ainda não apareceu, ou ninguém sabe responder
      else if (state !== 'wait') return state;
    }
    return 'none';
  }

  // Um backup por vez. Só conta como feito quando o arquivo está no disco.
  let backupRunning = null;
  function backupNow() {
    if (!backupRunning) backupRunning = runBackup().finally(() => (backupRunning = null));
    return backupRunning;
  }

  async function runBackup() {
    let url = '';
    try {
      const { name, text, at } = await S.makeBackup();
      const blob = new Blob([text], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      const state = await downloadResult(url, blob.size);
      if (state === 'ok') {
        await S.markBackupDone(at);
        say('Backup baixado: ' + name);
        return true;
      }
      if (state === 'canceled') say('Backup cancelado. Nenhum arquivo foi salvo');
      else if (state === 'none') say('Não deu para confirmar o backup. Veja se o arquivo está em Downloads');
      else say('O navegador não conseguiu salvar o backup. Tente de novo');
    } catch {
      say('Não foi possível fazer o backup');
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
    return false;
  }

  // Pede ao service worker a cópia automática agora. Devolve 'ok', 'ask', 'perm', 'empty', 'fail'...
  async function autoBackupNow() {
    try {
      const r = await chrome.runtime.sendMessage({ type: S.AUTO_BACKUP_MSG });
      return (r && r.result) || 'fail';
    } catch {
      return 'fail';
    }
  }

  async function tryAutoBackup() {
    const result = await autoBackupNow();
    if (result === 'ok') say('Backup automático ligado. A primeira cópia já está em Downloads/Focoruja.');
    else if (result === 'ask') say('O navegador ainda pergunta onde salvar cada arquivo');
    else if (result === 'empty') say('Ainda não há nada seu para guardar');
    else say('O backup automático não conseguiu salvar');
    return result;
  }

  // Botão que espera: não aceita outro clique até terminar. Fica focado (`disabled` tiraria o foco do teclado).
  const busyClick = (fn) => async (e) => {
    const btn = e.currentTarget;
    if (btn.getAttribute('aria-disabled') === 'true') return;
    btn.setAttribute('aria-disabled', 'true');
    try {
      await fn();
    } finally {
      btn.removeAttribute('aria-disabled');
      if (!btn.isConnected && document.activeElement === document.body) refocus(btn);
    }
  };

  // "Falta um passo": Brave (que pergunta onde salvar) ou depois que uma pergunta dessas apareceu.
  function autoProblemActions(problem, after) {
    return h('button', {
      class: 'ytk-btn ytk-auto-try',
      type: 'button',
      'data-act': 'auto',
      onclick: busyClick(async () => {
        await tryAutoBackup();
        await after();
      })
    }, problem === 'confirm' ? 'Ligar agora' : 'Tentar de novo');
  }

  // ---------- restaurar ----------
  const plural = (n, one, many) => `${Number(n).toLocaleString('pt-BR')} ${n === 1 ? one : many}`;

  function summaryTable(file, now) {
    const line = (label, a, b, warn) => h('tr', { class: warn ? 'is-less' : '' }, h('th', { scope: 'row' }, label), h('td', null, a), h('td', null, b));
    const n = (label, key) => line(label, file[key].toLocaleString('pt-BR'), now[key].toLocaleString('pt-BR'), file[key] < now[key]);
    return h('table', { class: 'ytk-summary' },
      h('thead', null, h('tr', null, h('td'), h('th', { scope: 'col' }, 'No arquivo'), h('th', { scope: 'col' }, 'Agora'))),
      h('tbody', null,
        n('Módulos', 'modules'),
        n('Aulas concluídas', 'done'),
        n('Anotações', 'notes'),
        line('Tempo de estudo', S.formatDuration(file.seconds), S.formatDuration(now.seconds), file.seconds < now.seconds - 60)
      )
    );
  }

  async function askRestore(file, after) {
    let parsed;
    try {
      parsed = S.parseBackup(await file.text());
    } catch (err) {
      confirmDialog({
        title: 'Não dá para restaurar este arquivo',
        body: h('p', null, `${file.name}: ${err.message}. Nada foi mudado.`),
        label: 'Escolher outro',
        run: async () => pickFile((f) => askRestore(f, after))
      });
      return;
    }
    const current = S.backupSummary(await chrome.storage.local.get(null));
    const when = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }) : 'data desconhecida';
    confirmDialog({
      title: 'Restaurar este backup?',
      body: h('div', null,
        h('p', { class: 'ytk-muted' }, 'Feito em ', h('b', null, when), '.'),
        summaryTable(parsed.summary, current),
        h('p', null, 'Os dados de agora serão trocados pelos do arquivo. Uma cópia deles fica guardada por 7 dias, e dá para desfazer.')
      ),
      label: 'Restaurar',
      run: async () => {
        let at;
        try {
          at = (await S.replaceData(parsed.data, 'restore')).at;
        } catch {
          throw new Error('A restauração não terminou. Se algo parecer fora do lugar, use Desfazer restauração.');
        } finally {
          await after();
        }
        actionToast('Backup restaurado', 'Desfazer', () => undoNow(after, at));
      }
    });
  }

  async function undoNow(after, at) {
    try {
      say((await S.undoReplace(Date.now(), at)) ? 'Pronto, os dados de antes voltaram' : 'A cópia de antes não existe mais');
    } catch {
      say('Não foi possível desfazer');
    }
    await after();
  }

  function askWipe(after) {
    confirmDialog({
      title: 'Apagar todos os seus dados?',
      body: h('p', null, 'Os módulos, o progresso e as anotações saem da extensão. Os ajustes continuam. Uma cópia fica guardada por 7 dias, caso você mude de ideia.'),
      label: 'Apagar tudo',
      danger: true,
      run: async () => {
        let at;
        try {
          at = (await S.wipeData()).at;
        } finally {
          await after();
        }
        actionToast('Dados apagados', 'Desfazer', () => undoNow(after, at));
      }
    });
  }

  function pickFile(onFile) {
    const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, class: 'ytk-file' });
    document.querySelectorAll('input.ytk-file').forEach((x) => x.remove());
    input.addEventListener('change', () => {
      const f = input.files[0];
      input.remove();
      if (f) onFile(f);
    });
    document.body.append(input);
    input.click();
  }

  // Soma um arquivo de módulos aos atuais (não apaga nada).
  async function importModules(file, after) {
    try {
      const valid = S.parseModules(JSON.parse(await file.text()));
      let merged;
      await S.updateModules((list) => {
        merged = S.mergeModules(list, valid);
        return merged.modules;
      });
      say(`${plural(merged.added, 'módulo novo', 'módulos novos')} e ${plural(merged.updated, 'atualizado', 'atualizados')}`);
      await after();
    } catch (err) {
      say('Não foi possível importar: ' + (err instanceof SyntaxError ? 'o arquivo não é um .json válido' : err.message));
    }
  }

  // ---------- a tela ----------
  const line = (title, text, ...actions) =>
    h('div', { class: 'ytk-setting' }, h('div', null, h('b', null, title), text), h('div', { class: 'ytk-setting-actions' }, actions));

  // Um ajuste: liga/desliga ou lista. `compact` (ícone) deixa a explicação só na dica do mouse.
  // O leitor de tela lê o nome e, depois, a explicação (o rótulo inteiro viraria um nome enorme).
  function settingRow(meta, settings, { onChange, compact = false } = {}) {
    const save = async (value) => {
      let next;
      try {
        next = await S.setSettings({ [meta.key]: value });
      } catch {
        showSettings(await S.getSettings());
        say('Não foi possível salvar o ajuste');
        return;
      }
      if (onChange) onChange(meta.key, value, next);
    };
    const id = 'ytk-set-' + meta.key;
    const hint = compact ? '' : meta.hint;
    const names = { 'aria-labelledby': id, 'aria-describedby': hint ? id + '-hint' : null };
    const text = h('div', null, h('b', { id }, meta.label), hint ? h('span', { id: id + '-hint' }, hint) : null);
    const input = meta.options
      ? h('select', { class: 'ytk-select', ...names, onchange: (e) => save(Number(e.target.value)) },
          meta.options().map(([v, name]) => h('option', { value: String(v), selected: Number(settings[meta.key]) === v }, name)))
      : h('input', { type: 'checkbox', role: 'switch', ...names, checked: !!settings[meta.key], onchange: (e) => save(e.target.checked) });
    return h('label', { class: 'ytk-setting' + (meta.options ? ' has-select' : ''), 'data-key': meta.key, title: compact ? meta.hint : null },
      text, input);
  }

  // Põe nos controles que já estão na tela o que está salvo (mudou em outra aba, no ícone ou numa restauração).
  function showSettings(settings) {
    for (const row of document.querySelectorAll('.ytk-setting[data-key]')) {
      const value = settings[row.dataset.key];
      const input = row.querySelector('input, select');
      if (input.type === 'checkbox') input.checked = !!value;
      else input.value = String(value);
    }
  }

  // Linhas de backup, restauração e importação. `after` avisa a página que os dados mudaram.
  function dataRows(after) {
    const box = h('div', { class: 'ytk-data' });
    const draw = async () => {
      const [info, settings, undo] = [await S.getBackupInfo(), await S.getSettings(), await S.getUndo()];
      const st = S.backupLine(info, settings);
      const changed = async () => {
        await draw();
        await after();
      };
      const undoInfo = undo && S.undoText(undo);
      const place = settings.autoBackup !== false ? S.autoBackupPlace(info) : '';
      const focused = box.contains(document.activeElement) ? document.activeElement : null;
      setKids(box,
        h('div', { class: 'ytk-setting ytk-backup-row' + (st.warn ? ' is-warn' : '') },
          h('div', null,
            h('b', null, 'Backup'),
            h('span', { class: 'ytk-backup-when' }, st.text + '.'),
            st.problem ? h('span', { class: 'ytk-backup-help' }, S.autoBackupHelp(st.problem)) : null,
            place ? h('span', { class: 'ytk-backup-place' }, place) : null
          ),
          h('div', { class: 'ytk-setting-actions' },
            st.problem && st.problem !== 'perm' ? autoProblemActions(st.problem, changed) : null,
            h('button', { class: 'ytk-btn ytk-backup-now', type: 'button', 'data-act': 'backup', onclick: busyClick(async () => { await backupNow(); await changed(); }) }, icon('download'), 'Fazer backup')
          )
        ),
        line('Restaurar backup', h('span', null, 'Troca os dados de agora pelos de um arquivo. Antes de confirmar, você vê o que há nele.'),
          h('button', { class: 'ytk-btn ytk-restore', type: 'button', 'data-act': 'restore', 'aria-label': 'Escolher arquivo de backup para restaurar', onclick: () => pickFile((f) => askRestore(f, changed)) }, 'Escolher arquivo')),
        undoInfo
          ? h('div', { class: 'ytk-setting ytk-undo-row' },
              h('div', null, h('b', null, undoInfo.title), h('span', null, undoInfo.text)),
              h('div', { class: 'ytk-setting-actions' },
                h('button', { class: 'ytk-btn ytk-btn-ghost', type: 'button', 'data-act': 'discard', title: 'Apaga a cópia guardada', onclick: async () => { await chrome.storage.local.remove('undo'); await draw(); } }, 'Descartar cópia'),
                h('button', { class: 'ytk-btn ytk-undo', type: 'button', 'data-act': 'undo', onclick: () => undoNow(changed, undo.at) }, undoInfo.button)))
          : null,
        line('Importar módulos', h('span', null, 'Soma os módulos de um arquivo .json aos que você já tem. Nada é apagado.'),
          h('button', { class: 'ytk-btn ytk-import', type: 'button', 'data-act': 'import', 'aria-label': 'Escolher arquivo de módulos para importar', onclick: () => pickFile((f) => importModules(f, changed)) }, 'Escolher arquivo'))
      );
      if (focused) refocus(focused);
    };
    box.redraw = draw;
    current = box;
    draw().catch(() => {});
    return box;
  }

  // A cópia automática pode sair com a tela aberta: a linha do backup acompanha.
  let current = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.settings) showSettings({ ...S.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) });
    if ((changes.backupInfo || changes.undo || changes.settings) && current && current.isConnected) current.redraw().catch(() => {});
  });

  // Todos os ajustes em grupos. onChange(chave, valor, ajustes) depois de salvar; onData() quando os dados mudam.
  let advancedOpen = false;
  function render(settings, { onChange, onData = async () => {} } = {}) {
    const section = (g) => {
      const id = 'ytk-grupo-' + g.id;
      const rows = [
        g.id === 'dados' ? dataRows(onData) : null,
        g.items.map((m) => settingRow(m, settings, { onChange })),
        g.id === 'avancado'
          ? line('Apagar tudo', h('span', null, 'Remove todos os módulos, o progresso e as anotações. Os ajustes continuam.'),
              h('button', { class: 'ytk-btn ytk-btn-danger ytk-wipe', type: 'button', 'data-act': 'wipe', onclick: () => askWipe(async () => { if (current) await current.redraw(); await onData(); }) }, 'Apagar meus dados'))
          : null
      ];
      if (g.id !== 'avancado') {
        return h('section', { class: 'ytk-set-group', 'data-group': g.id, id, 'aria-label': g.title }, h('h2', null, g.title), g.hint ? h('p', { class: 'ytk-muted' }, g.hint) : null, h('div', { class: 'ytk-set-rows' }, rows));
      }
      const d = h('details', { class: 'ytk-set-group', 'data-group': g.id, id, open: advancedOpen }, h('summary', null, h('h2', null, g.title), g.hint ? h('span', { class: 'ytk-muted' }, g.hint) : null), h('div', { class: 'ytk-set-rows' }, rows));
      d.addEventListener('toggle', () => (advancedOpen = d.open));
      return d;
    };
    return h('div', { class: 'ytk-settings' }, S.settingsGroups().map(section));
  }

  return { render, settingRow, say, actionToast, confirmDialog, backupNow, tryAutoBackup, autoProblemActions };
})();

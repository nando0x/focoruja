// Teste do ícone (popup.html) e da página de opções na página de teste, num Chromium separado com perfil temporário:
// continuar a aula em um clique, só 10 minutos, reaproveitar a aba, situação do backup, casos vazios, ajustes em
// grupos, restaurar com resumo e desfazer. Uso: npm run e2e:popup (SHOT=arquivo.png salva fotos no claro e no escuro)
import { readFileSync } from 'node:fs';
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go: open, check, shot, send, viewport, toasts, mouse, key }) => {
  // downloads de mentira: localStorage 'ytk-mock-dl' = como termina o backup ('ok', 'cancel' ou 'wait')
  const downloads = `chrome.downloads = { search: async ({ url }) => {
    const how = localStorage.getItem('ytk-mock-dl') || 'ok';
    const size = (await (await fetch(url)).blob()).size;
    return [{ ok: { state: 'complete', fileSize: size }, cancel: { state: 'interrupted', error: 'USER_CANCELED' }, wait: { state: 'in_progress' } }[how]];
  } };`;
  const src = ['mock-chrome.js', 'mock-paginas.js'].map((f) => readFileSync(new URL('../harness/' + f, import.meta.url), 'utf8')).join('\n') + downloads;
  // abre e espera a página montar (com a máquina ocupada, só o tempo fixo não basta)
  const go = async (path, wait) => {
    await open(path, wait);
    for (let i = 0; i < 60 && !(await ev(`typeof YTK !== 'undefined' && !!document.querySelector('.ytk-home .ytk-tabs, .popup footer, .ytk-backup-when')`)); i++) await sleep(200);
  };
  const inject = async () => (await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (/\\/(popup|options)\\.html$/.test(location.pathname)) {${src}}` })).result.identifier;
  const theme = (v) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] });
  const set = (obj) => ev(`(() => { for (const [k, v] of Object.entries(${JSON.stringify(obj)})) localStorage.setItem('ytk-mock:' + k, JSON.stringify(v)); return true; })()`);
  const get = (k) => ev(`JSON.parse(localStorage.getItem('ytk-mock:${k}') || 'null')`);
  const tabs = (list) => ev(`localStorage.setItem('ytk-mock-tabs', ${JSON.stringify(JSON.stringify(list))}); true`);
  // o que a página pediu, depois que ela terminou (o ícone sempre fecha no fim)
  const calls = async (last = 'close') => {
    for (let i = 0; i < 40 && !(await ev(`window.__calls.some((c) => c[0] === '${last}')`)); i++) await sleep(100);
    return ev('window.__calls');
  };
  const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).innerText || ''`);
  const photos = async (name, w, h) => {
    if (!SHOT) return;
    for (const v of ['light', 'dark']) {
      await theme(v);
      await sleep(250);
      await shot(SHOT.replace('.png', `-${name}-${v}.png`), { x: 0, y: await ev('scrollY'), width: w, height: h });
    }
    await theme('light');
  };

  await go('/?seed=pack&reset=1&days=1', 3000);
  await inject();
  await theme('light');
  const target = await ev(`YTK.getAll().then((d) => { const t = YTK.nextLesson(d.modules, d.progress); return { vid: t.l.videoId, mid: t.m.id, title: t.l.title }; })`);
  const now = Date.now();
  await set({ backupInfo: { since: 1, lastAt: now, auto: { at: now, day: 'x' } } });
  await viewport(340, 560);

  // ---------- ícone ----------
  await go('/popup.html', 1200);
  check('continuar: o que é e o nome da aula', await ev(`document.querySelector('.pop-next').getAttribute('aria-label')`), 'Continuar: ' + target.title);
  check('meta, sequência e backup', [/Meta de hoje\s+20 min de 30 min/.test(await text('.pop-goal')), /^\d+\s+dias seguidos$/.test(await text('.pop-streak')), /^Backup automático hoje às/.test(await text('.pop-backup'))], [true, true, true]);
  check('no máximo 5 ajustes rápidos', await ev(`document.querySelectorAll('.pop-quick .ytk-setting').length`), 5);
  const fits = () => ev(`[document.body.scrollWidth <= 340, Math.ceil(document.querySelector('main').getBoundingClientRect().height) <= 600]`);
  check('cabe sem rolagem', await fits(), [true, true]);
  check('a marca no topo', await ev(`!!document.querySelector('.popup h1 .ytk-wordmark[aria-label="Focoruja"]')`), true);
  check('ajuste: nome curto no leitor de tela', await ev(`document.getElementById(document.querySelector('.pop-quick input').getAttribute('aria-labelledby')).textContent`), 'Painel de estudo na página inicial');
  check('sem null/undefined', /\b(null|undefined|NaN)\b/.test(await text('body')), false);
  await photos('popup', 340, 560);

  const url = `https://www.youtube.com/watch?v=${target.vid}#ytk-m=${target.mid}`;
  await ev(`document.querySelector('.pop-next').click(); true`);
  check('sem aba do YouTube: abre uma', await calls(), [['create', { url }], ['close']]);

  await tabs([{ id: 5, windowId: 1, active: true }, { id: 7, windowId: 2, active: false, state: { home: true, videoId: '', playing: false } }]);
  await go('/popup.html', 1200);
  await ev(`document.querySelector('.pop-next').click(); true`);
  check('com aba do YouTube: usa a que existe', await calls(), [['update', 7, { url, active: true }], ['window', 2, { focused: true }], ['close']]);

  await tabs([{ id: 7, windowId: 1, active: false, state: { home: false, videoId: target.vid, playing: true } }]);
  await go('/popup.html', 1200);
  await ev(`document.querySelector('.pop-ten').click(); true`);
  check('só 10 minutos com a aula já aberta: só mostra a aba', await calls(), [['update', 7, { active: true }], ['window', 1, { focused: true }], ['close']]);
  const sp = await get('sprint');
  check('combinado começou', [sp.state, sp.goal], ['active', 600]);

  await go('/popup.html', 1200);
  check('combinado em andamento', [(await text('.pop-next small')), await text('.pop-sprint span'), await ev(`!!document.querySelector('.pop-ten')`)], ['Voltar à aula', 'Só 10 minutos · faltam 10 min', false]);
  await photos('popup-combinado', 340, 560);
  await ev(`document.querySelector('.pop-home').click(); true`);
  check('meus estudos não interrompe a aula tocando', await calls(), [['create', { url: 'https://www.youtube.com/' }], ['close']]);
  await ev(`window.__calls.length = 0; document.querySelector('.pop-options').click(); true`);
  check('todos os ajustes abre as opções', (await calls('options'))[0], ['options']);

  await ev(`document.querySelector('.pop-quick [data-key="hideShorts"] input').click(); true`);
  await sleep(300);
  check('ajuste rápido salva', (await get('settings')).hideShorts, false);

  await ev(`localStorage.removeItem('ytk-mock:sprint'); true`);
  await set({ backupInfo: { since: 1, auto: { error: 'confirm' } } });
  await go('/popup.html', 1200);
  check('backup com problema chama atenção', [await text('.pop-backup'), await ev(`document.querySelector('.pop-backup').classList.contains('is-warn')`)], ['Nenhum backup ainda · falta ligar o automático', true]);
  await photos('popup-problema', 340, 560);

  // o pior caso de altura: título enorme, combinado em andamento, meta batida e problema no backup
  const mods = await get('modules');
  const statsBefore = await get('stats');
  const today = await ev('YTK.todayKey()');
  await set({
    modules: mods.map((m) => ({ ...m, title: 'Módulo com um nome bem comprido para caber', lessons: m.lessons.map((l) => ({ ...l, title: 'Uma aula com um título muito comprido que precisa quebrar em mais de uma linha e ainda sobra texto depois' })) })),
    stats: { days: { ...statsBefore.days, [today]: 2100 } },
    backupInfo: { since: 1, lastAt: now - 9 * 86400000, auto: { error: 'ask' } },
    sprint: sp
  });
  await viewport(340, 600);
  await go('/popup.html', 1200);
  check('meta batida: festa discreta', [/^Meta de hoje batida!/.test(await text('.pop-goal')), await ev(`!!document.querySelector('.pop-goal .ytk-owl-festa')`)], [true, true]);
  check('pior caso cabe sem rolagem', await fits(), [true, true]);
  await photos('popup-cheio', 340, 600);
  await ev(`localStorage.removeItem('ytk-mock:sprint'); true`);
  await set({ modules: mods, backupInfo: { since: 1, lastAt: now, auto: { at: now } } });
  await go('/popup.html', 1200);
  await photos('popup-meta', 340, 560);

  await set({ modules: [{ id: 'u', title: 'Um', lessons: [{ videoId: target.vid, title: 'x' }] }], ['p:' + target.vid]: { t: 1, d: 1, done: true, at: 1 } });
  await go('/popup.html', 1200);
  check('tudo concluído: mensagem, sem rolagem', [/^Tudo em dia/.test(await text('.pop-empty')), await fits()], [true, [true, true]]);
  await photos('popup-em-dia', 340, 600);
  await set({ modules: [{ id: 'u', title: 'Um', archived: true, lessons: [{ videoId: 'AAAAAAAAAA2', title: 'x' }] }] });
  await go('/popup.html', 1200);
  check('tudo arquivado: não diz que você concluiu tudo', /^Tudo arquivado/.test(await text('.pop-empty')), true);
  await set({ modules: [] });
  await go('/popup.html', 1200);
  check('sem módulos: mensagem', /^Você ainda não tem módulos/.test(await text('.pop-empty')), true);
  check('sem módulos: cabe sem rolagem', await fits(), [true, true]);
  await photos('popup-vazio', 340, 600);
  await ev(`localStorage.clear(); true`);
  await go('/popup.html', 1200);
  check('primeira vez: convite, sem meta nem backup', [/^Bora estudar\?/.test(await text('.pop-empty')), await ev(`!!document.querySelector('.pop-goal, .pop-backup, .pop-streak')`), await fits()], [true, false, [true, true]]);
  await photos('popup-primeira', 340, 600);
  await ev(`document.querySelector('.pop-empty button').click(); true`);
  check('primeira vez: leva ao YouTube', await calls(), [['create', { url: 'https://www.youtube.com/' }], ['close']]);

  // ---------- opções ----------
  await go('/?seed=pack&reset=1&notes=1&days=1', 2500);
  await set({ backupInfo: { since: 1, lastAt: now, auto: { at: now, day: 'x' } }, settings: { dailyGoal: 45, hideShorts: false } });
  await viewport(1000, 2400);
  await go('/options.html', 1500);
  check('grupos', await ev(`[...document.querySelectorAll('.ytk-set-group h2')].map((x) => x.textContent)`), ['Distrações', 'Durante a aula', 'Metas e lembretes', 'Módulos e dados', 'Avançado', 'Sobre']);
  check('índice leva a todas as seções', await ev(`[...document.querySelectorAll('#index a')].every((a) => document.querySelector(a.getAttribute('href')))`), true);
  check('sobre: versão, código, problemas e licença', [await text('#version'), await ev(`[...document.querySelectorAll('.opt-about a')].map((a) => a.href)`)], ['0', ['https://github.com/nando0x/focoruja', 'https://github.com/nando0x/focoruja/issues', 'https://github.com/nando0x/focoruja/blob/main/LICENSE']]);
  check('todos os ajustes, uma vez cada', await ev(`(() => { const k = [...document.querySelectorAll('[data-key]')].map((x) => x.dataset.key); return k.length === YTK.SETTINGS_META.length && new Set(k).size === k.length; })()`), true);
  check('mostra o que está salvo', await ev(`[document.querySelector('[data-key="dailyGoal"] select').value, document.querySelector('[data-key="hideShorts"] input').checked]`), ['45', false]);
  check('Avançado fechado', await ev(`document.querySelector('[data-group="avancado"]').open`), false);
  await photos('opcoes', 1000, 2400);
  await ev(`(() => { const s = document.querySelector('[data-key="completeAt"] select'); s.value = '80'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sleep(300);
  check('lista salva número', (await get('settings')).completeAt, 80);
  await ev(`document.querySelector('[data-key="resume"] input').focus(); chrome.storage.local.set({ settings: { ...JSON.parse(localStorage.getItem('ytk-mock:settings')), hideShorts: true } }).then(() => 1)`);
  check('mudou em outro lugar: o ajuste acompanha', await ev(`document.querySelector('[data-key="hideShorts"] input').checked`), true);

  await ev(`document.querySelectorAll('.ytk-toast').forEach((t) => t.remove()); true`);

  // só conta como feito quando o arquivo está no disco
  const old = now - 9 * 86400000;
  await set({ backupInfo: { since: 1, lastAt: old } });
  for (const [how, toast, counted] of [['cancel', /^Backup cancelado/, false], ['ok', /^Backup baixado/, true]]) {
    await ev(`localStorage.setItem('ytk-mock-dl', 'wait'); document.querySelector('.ytk-backup-now').focus(); document.querySelector('.ytk-backup-now').click(); true`);
    await sleep(900);
    check(`backup (${how}): enquanto não termina, não conta`, [(await get('backupInfo')).lastAt, await toasts()], [old, '']);
    await ev(`localStorage.setItem('ytk-mock-dl', '${how}'); true`);
    await sleep(700);
    check(`backup (${how}): aviso e data`, [toast.test(await toasts()), (await get('backupInfo')).lastAt > old], [true, counted]);
    check(`backup (${how}): o foco fica no botão`, await ev(`document.activeElement.classList.contains('ytk-backup-now')`), true);
    await ev(`document.querySelectorAll('.ytk-toast').forEach((t) => t.remove()); true`);
  }
  await set({ backupInfo: { since: 1, lastAt: now, auto: { at: now, day: 'x', file: 'YouTube Estudos/automatico-ab12-1-segunda.json' } } });
  await go('/options.html', 1500);
  check('diz onde está a cópia e para onde vão as próximas', /Downloads\/YouTube Estudos\. As próximas vão para Downloads\/Focoruja/.test(await text('.ytk-backup-place')), true);
  await ev(`document.querySelector('[data-group="avancado"]').open = true; document.querySelector('[data-group="dados"]').scrollIntoView({ behavior: 'instant' }); true`);
  await viewport(1000, 1000);
  await ev(`document.querySelector('[data-group="dados"]').scrollIntoView({ behavior: 'instant' }); true`);
  await photos('opcoes-dados', 1000, 1000);
  await ev(`scrollTo({ top: 99999, behavior: 'instant' }); true`);
  await photos('opcoes-sobre', 1000, 1000);

  // arquivo errado, depois um backup menor: resumo, confirmar, desfazer
  const pick = async (name, body) => {
    await ev(`document.querySelector('.ytk-restore').click(); true`);
    await ev(`(() => { const i = document.querySelector('input.ytk-file'); const d = new DataTransfer(); d.items.add(new File([${JSON.stringify(body)}], '${name}')); i.files = d.files; i.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(500);
  };
  const all = () => ev(`chrome.storage.local.get(null).then((a) => { delete a.backupInfo; delete a.undo; delete a.dataGen; return JSON.stringify(Object.entries(a).sort()); })`);
  const before = await all();
  await pick('foto.json', '{"app":');
  check('arquivo quebrado: explica e não muda nada', [/incompleto ou não é um \.json válido\. Nada foi mudado/.test(await text('.ytk-dialog')), (await all()) === before], [true, true]);
  await key('Escape', 'Escape', { keyCode: 27 });
  await sleep(200);
  check('Esc fecha a janela', await ev(`!!document.querySelector('.ytk-dialog')`), false);
  await pick('velho.json', JSON.stringify({ app: 'youtube-estudos', version: 1, exportedAt: '2026-11-03T14:05:00.000Z', data: { modules: mods.slice(0, 2), 'n:AAAAAAAAAAA': { title: '', items: [{ id: 'z', t: 1, text: 'velha', at: 1 }] } } }));
  check('resumo com data e o que há no arquivo e agora', [/3 de novembro de 2026/.test(await text('.ytk-dialog')), /Módulos\s+2\s+\d+/.test(await text('.ytk-summary')), /Anotações\s+1\s+5/.test(await text('.ytk-summary'))], [true, true, true]);
  check('o foco começa em Cancelar', await ev(`document.activeElement.textContent`), 'Cancelar');
  check('nada muda antes de confirmar', (await all()) === before, true);
  await viewport(1000, 700);
  await photos('restaurar', 1000, 700);
  await mouse('.ytk-dialog .ytk-btn-accent');
  await sleep(900);
  check('restaurou', [(await get('modules')).length, await ev(`localStorage.getItem('ytk-mock:n:AAAAAAAAAAA') !== null`)], [2, true]);
  check('aviso com desfazer', await text('.ytk-toast'), 'Backup restaurado\nDesfazer');
  check('ajustes mostram Desfazer restauração', await text('.ytk-undo'), 'Desfazer restauração');
  await ev(`document.querySelector('.ytk-undo-row').scrollIntoView({ block: 'center' }); true`);
  await photos('desfazer', 1000, 700);
  await ev(`document.querySelector('.ytk-undo').click(); true`);
  await sleep(900);
  check('desfazer traz tudo de volta', (await all()) === before, true);

  // situação do automático e o botão de tentar de novo
  await set({ backupInfo: { since: 1, auto: { error: 'ask' } } });
  await ev(`localStorage.setItem('ytk-mock-auto', 'ask'); true`);
  await go('/options.html', 1500);
  check('automático parado: explica', /Perguntar onde salvar cada arquivo/.test(await text('.ytk-backup-row')), true);
  await ev(`document.querySelector('.ytk-auto-try').click(); true`);
  await sleep(500);
  check('tentar de novo avisa', await toasts(), 'O navegador ainda pergunta onde salvar cada arquivo');

  await viewport(420, 900);
  await go('/options.html', 1200);
  check('opções em tela estreita: sem rolagem para o lado', await ev(`document.documentElement.scrollWidth <= window.innerWidth`), true);
  await ev(`document.querySelector('[data-group="avancado"]').open = true; document.querySelector('.ytk-data').scrollIntoView(); true`);
  await photos('opcoes-estreita', 420, 900);
  await viewport(null);
});

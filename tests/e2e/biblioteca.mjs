// Teste da biblioteca na página de teste: o menu ⋯ dos cartões (mouse e teclado), o modo Selecionar, arquivar e
// excluir vários de uma vez, o Desfazer e a tela estreita. Uso: npm run e2e:biblioteca (SHOT=arquivo.png salva fotos)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, mouse, key, viewport, toasts }) => {
  const mods = () => ev(`JSON.parse(localStorage.getItem('ytk-mock:modules')).map((m) => m.id + (m.archived ? '*' : '')).join(' ')`);
  const until = async (expr) => { for (let i = 0; i < 40; i++) { if (await ev(expr)) return true; await sleep(100); } return false; };
  const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const texts = (sel) => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent)`);
  const press = (label, scope = '.ytk') => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
  const focused = () => ev(`document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label')`);
  const card = (id) => `.ytk-lib .ytk-card[data-id="${id}"]`;
  const undo = () => press('Desfazer', '.ytk-toast-action');
  const photo = async (name, w = 1280, h = 900) => { if (SHOT) await shot(SHOT.replace('.png', `-${name}.png`), { x: 0, y: await ev('scrollY'), width: w, height: h }); };
  const enter = () => key('Enter', 'Enter', { keyCode: 13, text: '\r' });
  const esc = () => key('Escape', 'Escape', { keyCode: 27 });
  const down = () => key('ArrowDown', 'ArrowDown', { keyCode: 40 });
  const seed = async () => {
    await ev(`(() => {
      const m = (id, title, track, extra) => ({ id, title, track, channelName: 'Canal ' + id, lessons: [1, 2, 3].map((i) => ({ id: id + i, videoId: ('AAAAAAAAA' + id + i).slice(-11), title: 'Aula ' + i, d: 600 })), ...extra });
      const s = (k, v) => localStorage.setItem('ytk-mock:' + k, JSON.stringify(v));
      for (const k of Object.keys(localStorage)) if (k.startsWith('ytk-mock:')) localStorage.removeItem(k);
      s('modules', [m('a', 'Fotografia para começar', 'Criatividade'), m('b', 'Desenho todo dia', 'Criatividade'), m('c', 'Inglês para conversar', 'Idiomas'), m('d', 'Astronomia a olho nu', 'Ciência'), m('v', 'Velho', 'Ciência', { archived: true })]);
      s('p:AAAAAAAAAb1', { t: 600, d: 600, done: true, at: 5, doneAt: 5 });
      s('n:AAAAAAAAAb1', { title: 'Aula 1', items: [{ id: 'n1', t: 3, text: 'Soltar a mão', at: 5 }] });
      s('motiva', { focus: [], why: {}, focusSkip: 1 });
      s('packChoice', { tracks: [], at: 1 });
      s('settings', { todayPlan: false, backupReminder: false, channelNews: false });
      s('view', { showArchived: true });
      return true; })()`);
    await go('/?pacotes=0', 2500);
    await until(`document.querySelectorAll('.ytk-lib .ytk-card-more').length === 5`);
  };

  // ---------- menu ⋯ ----------
  await go('/?pacotes=0', 1500);
  await seed();
  check('cada cartão tem o ⋯, com nome próprio', [await ev(`document.querySelectorAll('.ytk-lib .ytk-card-more').length`), await ev(`document.querySelector('${card('b')} .ytk-card-more').getAttribute('aria-label')`)], [5, 'Opções do módulo Desenho todo dia']);
  await ev(`document.querySelector('.ytk-lib').scrollIntoView(); true`);
  await sleep(200);
  await mouse(card('b') + ' .ytk-card-more');
  await sleep(150);
  check('o ⋯ abre o menu e não o módulo', [await texts('.ytk-menu-item'), await has('.ytk-lib'), await ev(`document.querySelector('${card('b')} .ytk-card-more').getAttribute('aria-expanded')`)], [['Editar', 'Selecionar', 'Arquivar', 'Excluir'], true, 'true']);
  check('menu inteiro na tela', await ev(`(() => { const r = document.querySelector('.ytk-menu').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`), true);
  await photo('menu');
  await mouse(card('b') + ' .ytk-card-more');
  await sleep(100);
  check('outro clique no ⋯ fecha', await has('.ytk-menu'), false);
  await mouse(card('b') + ' .ytk-card-more');
  await mouse('.ytk-lib-head h2');
  check('clique fora fecha', await has('.ytk-menu'), false);

  // só com o teclado
  await ev(`document.querySelector('${card('c')} .ytk-card-more').focus(); true`);
  await enter();
  check('teclado: abre no primeiro item', await focused(), 'Editar');
  await key('ArrowUp', 'ArrowUp', { keyCode: 38 });
  check('teclado: setas dão a volta', await focused(), 'Excluir');
  await esc();
  check('teclado: Esc fecha e o foco volta', [await has('.ytk-menu'), await focused()], [false, 'Opções do módulo Inglês para conversar']);
  await enter();
  await enter();
  check('editar abre o editor do módulo', [await until(`!!document.querySelector('.ytk-editor[open]')`), await ev(`[...document.querySelectorAll('.ytk-editor input')].some((i) => i.value === 'Inglês para conversar')`)], [true, true]);
  await esc();
  await until(`!document.querySelector('.ytk-editor[open]')`);

  // ---------- arquivar e excluir um ----------
  await mouse(card('b') + ' .ytk-card-more');
  await press('Arquivar', '.ytk-menu');
  await until(`!!document.querySelector('.ytk-toast-action')`);
  check('arquivar: foi e oferece desfazer', [await mods(), await toasts()], ['a b* c d v*', 'Módulo arquivadoDesfazer']);
  await undo();
  await until(`!document.querySelector('.ytk-toast-action')`);
  check('desfazer: volta como estava', await mods(), 'a b c d v*');
  await mouse(card('v') + ' .ytk-card-more');
  check('arquivado: o menu desarquiva', (await texts('.ytk-menu-item'))[2], 'Desarquivar');
  await esc();

  await mouse(card('b') + ' .ytk-card-more');
  await press('Excluir', '.ytk-menu');
  check('excluir pergunta antes', [await text('.ytk-dialog h2'), await texts('.ytk-lib-names li'), await mods()], ['Excluir este módulo?', ['Desenho todo dia'], 'a b c d v*']);
  await photo('excluir');
  await press('Cancelar', '.ytk-dialog');
  check('cancelar não muda nada', [await mods(), await focused()], ['a b c d v*', 'Opções do módulo Desenho todo dia']);
  await mouse(card('b') + ' .ytk-card-more');
  await press('Excluir', '.ytk-menu');
  await press('Excluir', '.ytk-dialog');
  await until(`!!document.querySelector('.ytk-toast-action')`);
  check('excluir: saiu, e o que você estudou ficou', [await mods(), await ev(`JSON.parse(localStorage.getItem('ytk-mock:p:AAAAAAAAAb1')).done`), await ev(`JSON.parse(localStorage.getItem('ytk-mock:n:AAAAAAAAAb1')).items.length`)], ['a c d v*', true, 1]);
  await undo();
  await until(`!!document.querySelector('${card('b')}')`);
  check('desfazer: volta ao mesmo lugar', await mods(), 'a b c d v*');

  // ---------- selecionar vários ----------
  await press('Selecionar', '.ytk-lib-actions');
  await until(`!!document.querySelector('.ytk-pickbar')`);
  check('selecionar: some o que não serve agora', [await has('.ytk-lib .ytk-card-more'), await has('.ytk-lib .ytk-card-new'), await text('.ytk-pickbar b'), await ev(`[...document.querySelectorAll('.ytk-pickbar button')].map((b) => b.disabled)`)], [false, false, 'Toque nos módulos para escolher', [false, true, true]]);
  await mouse(card('a'));
  await mouse(card('c'));
  check('clicar escolhe em vez de abrir', [await text('.ytk-pickbar b'), await ev(`[...document.querySelectorAll('.ytk-lib [role=checkbox]')].map((c) => c.getAttribute('aria-checked')).join()`)], ['2 módulos selecionados', 'true,false,true,false,false']);
  await ev(`document.querySelector('${card('c')}').focus(); true`);
  await key(' ', 'Space', { keyCode: 32, text: ' ' });
  check('espaço tira', await text('.ytk-pickbar b'), '1 módulo selecionado');
  await press('Todos (1 de 2)', '.ytk-track-head');
  check('a trilha inteira de uma vez', [await text('.ytk-pickbar b'), await text('.ytk-track-head [data-pick]')], ['2 módulos selecionados', 'Tirar todos']);
  await photo('selecionar');
  await press('Arquivar', '.ytk-pickbar');
  await until(`!!document.querySelector('.ytk-toast-action')`);
  check('arquivar vários e sair do modo', [await mods(), await toasts(), await has('.ytk-pickbar')], ['a* b* c d v*', '2 módulos arquivadosDesfazer', false]);
  await undo();
  await until(`!document.querySelector('.ytk-toast-action')`);
  check('desfazer vários', await mods(), 'a b c d v*');

  await press('Selecionar', '.ytk-lib-actions');
  await until(`!!document.querySelector('.ytk-pickbar')`);
  await mouse(card('v'));
  check('só arquivados: o botão desarquiva', await ev(`[...document.querySelectorAll('.ytk-pickbar button')].map((b) => b.textContent)`), ['Todos (1 de 5)', 'Desarquivar', 'Excluir']);
  await press('Todos (1 de 5)', '.ytk-pickbar');
  await press('Tirar todos', '.ytk-pickbar');
  await mouse(card('b'));
  await mouse(card('d'));
  await press('Excluir', '.ytk-pickbar');
  check('excluir vários: pergunta com os nomes', [await text('.ytk-dialog h2'), await texts('.ytk-lib-names li')], ['Excluir 2 módulos?', ['Desenho todo dia', 'Astronomia a olho nu']]);
  // Esc fecha só a pergunta; a seleção continua
  await esc();
  check('Esc na pergunta mantém a seleção', [await has('.ytk-dialog'), await text('.ytk-pickbar b')], [false, '2 módulos selecionados']);
  // a gravação falha: avisa na janela, nada some
  await press('Excluir', '.ytk-pickbar');
  await ev(`window.__set = chrome.storage.local.set; chrome.storage.local.set = () => Promise.reject(new Error('cheio')); true`);
  await press('Excluir', '.ytk-dialog');
  check('falhou: avisa e nada some', [await until(`!document.querySelector('.ytk-dialog-error').hidden`), await text('.ytk-dialog-error'), await mods()], [true, 'Não consegui excluir. Tente de novo.', 'a b c d v*']);
  await ev(`chrome.storage.local.set = window.__set; true`);
  await press('Excluir', '.ytk-dialog');
  await until(`!!document.querySelector('.ytk-toast-action')`);
  check('excluir vários', [await mods(), await toasts()], ['a c v*', '2 módulos excluídosDesfazer']);
  // criou outro antes de desfazer: os dois ficam
  await ev(`YTK.updateModules((l) => [...l, { id: 'z', title: 'Novo', lessons: [] }]).then(() => true)`);
  await undo();
  await until(`!!document.querySelector('${card('b')}')`);
  check('desfazer devolve cada um ao seu lugar e mantém o novo', await mods(), 'a b c d v* z');

  // sair: Esc, aba e abrir módulo
  await press('Selecionar', '.ytk-lib-actions');
  await until(`!!document.querySelector('.ytk-pickbar')`);
  await esc();
  check('Esc sai da seleção', await until(`!document.querySelector('.ytk-pickbar')`), true);
  await press('Selecionar', '.ytk-lib-actions');
  await until(`!!document.querySelector('.ytk-pickbar')`);
  await press('Anotações', '.ytk-tabs');
  await until(`document.querySelector('.ytk-tab[aria-selected="true"]').textContent.startsWith('Anotações')`);
  await press('Módulos', '.ytk-tabs');
  await until(`!!document.querySelector('.ytk-lib')`);
  check('trocar de aba sai da seleção', await has('.ytk-pickbar'), false);

  // página do módulo: excluir também tem volta
  await mouse(card('c'));
  await until(`!!document.querySelector('.ytk-edit-module')`);
  await press('Excluir');
  await press('Clique de novo para excluir');
  await until(`!!document.querySelector('.ytk-toast-action')`);
  check('página do módulo: exclui, volta à biblioteca e oferece desfazer', [await mods(), await has('.ytk-lib'), await toasts()], ['a b d v* z', true, 'Módulo excluídoDesfazer']);
  await undo();
  await until(`!!document.querySelector('${card('c')}')`);
  check('página do módulo: desfazer', await mods(), 'a b c d v* z');
  check('sem null/undefined', await ev(`/\\b(null|undefined|NaN)\\b/.test(document.querySelector('.ytk-home').textContent)`), false);

  // tela estreita e tema escuro
  await viewport(400, 860);
  await ev(`document.documentElement.setAttribute('dark', ''); true`);
  await press('Selecionar', '.ytk-lib-actions');
  await until(`!!document.querySelector('.ytk-pickbar')`);
  await mouse(card('a'));
  check('estreita: nada sai para o lado', await ev(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ytk-pickbar, .ytk-pickbar *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth); })`), true);
  check('estreita: a barra acompanha a rolagem', await ev(`(() => { const r = document.querySelector('.ytk-pickbar').getBoundingClientRect(); return r.bottom <= innerHeight; })()`), true);
  await ev(`YTKUI.toast('Aviso'); true`);
  check('estreita: o aviso não cobre a barra', await ev(`document.querySelector('.ytk-toast').getBoundingClientRect().bottom <= document.querySelector('.ytk-pickbar').getBoundingClientRect().top`), true);
  await photo('estreita', 400, 860);
  await viewport(null);
});

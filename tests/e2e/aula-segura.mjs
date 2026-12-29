// Nada se perde com a aula aberta: restauração feita em outra tela, falha ao gravar a frase do fim de aula e
// contagem da próxima aula durante a edição de uma anotação. Página de teste, Chromium separado.
// Uso: npm run e2e:aula-segura
import { runHarness, sleep } from './lib.mjs';

await runHarness(async ({ eval: ev, go, check, send, key, moduleLessons }) => {
  const get = (k) => ev(`JSON.parse(localStorage.getItem(${JSON.stringify('ytk-mock:' + k)}) || 'null')`);
  const until = async (expr, tries = 60) => { for (let i = 0; i < tries; i++) { if (await ev(expr).catch(() => false)) return true; await sleep(150); } return false; };
  const type = (t) => send('Input.insertText', { text: t });
  const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const finish = async () => {
    await until(`(document.querySelector('#movie_player video') || {}).duration > 0`);
    await ev(`(() => { const v = document.querySelector('#movie_player video'); v.currentTime = v.duration - 0.6; v.play(); return true; })()`);
    return until(`!!document.querySelector('.ytk-fim')`);
  };

  await go('/?seed=pack&reset=1', 2500);
  const vids = await moduleLessons('ex-aprender');

  // ---------- restaurar com a aula aberta ----------
  await go('/watch?v=' + vids[1], 3000);
  check('fim da aula aparece', await finish(), true);
  check('aula concluída', (await get('p:' + vids[1])).done, true);
  await ev(`document.querySelector('#movie_player video').pause(); window.__antes = true; true`);
  await ev(`YTK.getModules().then((modules) => YTK.replaceData({ modules, 'p:${vids[1]}': { t: 7, d: 60, w: 7, done: false } }, 'restore')).then(() => true)`).catch(() => {});
  check('restaurou em outra tela: a aba da aula recarrega', await until(`!window.__antes && !!document.querySelector('.ytk-watch')`), true);
  await sleep(4000); // vários ciclos do acompanhamento, com a aba saindo de foco no fim
  await ev(`(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return true; })()`);
  await sleep(500);
  const p = await get('p:' + vids[1]);
  check('e não grava o progresso antigo', [p.t < 30, p.done], [true, false]);

  // aberta por uma anotação (&t=): vale o ponto restaurado, não o do endereço
  await go('/watch?v=' + vids[5] + '&t=80s', 3000);
  await until(`document.querySelector('#movie_player video').duration > 0`);
  await ev(`(() => { const v = document.querySelector('#movie_player video'); v.currentTime = 80; v.play(); window.__antes = true; return true; })()`);
  await sleep(2500);
  await ev(`YTK.getModules().then((modules) => YTK.replaceData({ modules, 'p:${vids[5]}': { t: 78, d: 120, w: 20, done: false } }, 'restore')).then(() => true)`).catch(() => {});
  await until(`!window.__antes && document.querySelector('#movie_player video')?.duration > 0`);
  await ev(`(() => { const v = document.querySelector('#movie_player video'); v.currentTime = 90; v.play(); return true; })()`); // o player volta sozinho ao ponto antigo
  await sleep(5000);
  await ev(`(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return true; })()`);
  await sleep(400);
  const q = await get('p:' + vids[5]);
  check('restaurou com &t= no endereço: continua do ponto restaurado', [q.t >= 75 && q.t < 89, await ev(`location.search.includes('t=')`)], [true, false]);

  // ---------- a gravação falha ----------
  await go('/watch?v=' + vids[2], 3000);
  await finish();
  await ev(`(() => { const s = chrome.storage.local; window.__set = s.set; s.set = async (o) => { if (Object.keys(o).some((k) => k.startsWith('n:'))) throw new Error('disco cheio'); return window.__set(o); }; return true; })()`);
  await ev(`document.querySelector('#ytk-fim-input').focus(); true`);
  await type('Uma frase que não pode sumir');
  await ev(`document.querySelector('.ytk-fim-close').click(); true`);
  await until(`document.querySelector('.ytk-fim-saved')?.textContent.startsWith('Não consegui')`);
  check('falhou: o cartão fica, com a frase e o aviso', await ev(`[!!document.querySelector('.ytk-fim'), document.querySelector('#ytk-fim-input')?.value]`), [true, 'Uma frase que não pode sumir']);
  // desmarcar a aula tira o cartão: a frase vira rascunho no campo de anotação
  await ev(`YTK.readProgress('${vids[2]}').then(() => true)`);
  await ev(`[...document.querySelectorAll('.ytk-watch button')].find((b) => b.textContent.trim() === 'Concluída').click(); true`);
  await until(`!document.querySelector('.ytk-fim')`);
  check('cartão saiu: a frase vira rascunho da aula', await ev(`document.querySelector('.ytk-watch textarea').value`), 'Uma frase que não pode sumir');
  await ev(`(() => { chrome.storage.local.set = window.__set; return true; })()`);

  // ---------- a página fecha com a frase escrita ----------
  await go('/watch?v=' + vids[4], 3000);
  await finish();
  await ev(`document.querySelector('#ytk-fim-input').focus(); true`);
  await type('Escrita e não guardada');
  await go('/', 2500);
  check('fechou a página: a frase foi gravada, uma vez só', ((await get('n:' + vids[4])) || { items: [] }).items.map((x) => x.text), ['Escrita e não guardada']);
  check('nada pendente', await ev(`Object.keys(sessionStorage).filter((k) => k.startsWith('ytk-fim:')).length`), 0);

  // ---------- duas frases seguidas ----------
  await go('/watch?v=' + vids[6], 3000);
  await finish();
  for (const frase of ['Primeira', 'Segunda']) {
    await ev(`document.querySelector('#ytk-fim-input').focus(); true`);
    await type(frase);
    await ev(`document.querySelector('.ytk-fim-row button').click(); true`);
  }
  await sleep(600);
  check('duas frases seguidas: ficam as duas', ((await get('n:' + vids[6])) || { items: [] }).items.map((x) => x.text), ['Primeira', 'Segunda']);

  // ---------- contagem durante a edição ----------
  await ev(`YTK.setSettings({ autoNext: true }).then(() => YTK.addNote('${vids[3]}', { t: 5, text: 'anotação antiga' })).then(() => true)`);
  await go('/watch?v=' + vids[3], 3000);
  await finish();
  check('contagem ligada', await until(`!!document.querySelector('.ytk-autonext')`), true);
  await ev(`document.querySelector('.ytk-note-change').click(); true`);
  await sleep(1300);
  check('editando uma anotação: a contagem espera', await ev(`document.querySelector('.ytk-autonext-label').textContent`), 'Contagem em pausa');
  await key('Escape', 'Escape', { keyCode: 27 });
  await sleep(1300);
  check('fechou a edição: a contagem segue', await ev(`document.querySelector('.ytk-autonext-label')?.textContent.startsWith('Próxima aula em')`), true);
  check('sem edição aberta', await has('.ytk-note-edit'), false);
});

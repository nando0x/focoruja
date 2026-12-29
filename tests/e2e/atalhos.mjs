// Teste dos atalhos de teclado na página de teste (tests/harness), num Chromium separado
// com perfil temporário (nunca o navegador ou a conta do usuário). Uso: npm run e2e:atalhos
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, key, c, shot, moduleLessons, toasts }) => {
  const N = () => key('n', 'KeyN', { text: 'n', keyCode: 78 });
  const altC = () => key('c', 'KeyC', { modifiers: 1, keyCode: 67 });
  const altRight = () => key('ArrowRight', 'ArrowRight', { modifiers: 1, keyCode: 39 });
  const focusedNote = () => ev(`document.activeElement === document.querySelector('.ytk-watch textarea')`);
  const noteValue = () => ev(`document.querySelector('.ytk-watch textarea').value`);
  const prog = (vid) => ev(`JSON.parse(localStorage.getItem('ytk-mock:p:${vid}') || 'null')`);
  const notes = (vid) => ev(`(JSON.parse(localStorage.getItem('ytk-mock:n:${vid}') || '{"items":[]}').items || []).map((x) => x.text)`);
  const path = () => ev(`location.pathname + location.search`);

  await go('/?seed=pack&reset=1', 2500);
  const les = await moduleLessons('ex-aprender');
  const vid = les[2];

  await go('/watch?v=' + vid, 4000);
  check('painel da aula aparece na página do vídeo', await ev(`!!document.querySelector('.ytk-watch .ytk-watch-nav')`), true);
  check('dica dos atalhos no painel', await ev(`(document.querySelector('.ytk-shortcuts-hint') || {}).textContent || ''`), 'N anotar·Alt+→ próxima·Alt+C concluir');
  if (SHOT) await shot(SHOT, { x: 820, y: 0, width: 460, height: 420 });

  // N: abre a anotação no minuto atual, sem escrever o "n"
  await N();
  await sleep(300);
  check('N foca a anotação', await focusedNote(), true);
  check('o "n" não vai para o texto', await noteValue(), '');
  check('minuto da anotação marcado', /^Anotação em/.test(await ev(`document.querySelector('.ytk-note-form-foot span').textContent`)), true);
  // digitando, as teclas são texto (inclusive o n)
  await c.send('Input.insertText', { text: 'anotação pelo teclado' });
  await N();
  check('dentro da anotação, N é texto', await noteValue(), 'anotação pelo teclado' + 'n');
  await key('Enter', 'Enter', { text: '\r', keyCode: 13 });
  await sleep(500);
  check('Enter salva a anotação', await notes(vid), ['anotação pelo teclado' + 'n']);
  await key('Escape', 'Escape', { keyCode: 27 });
  await sleep(200);
  check('Esc sai da anotação', await focusedNote(), false);

  // Shift+N é do YouTube: não abre a anotação
  await key('N', 'KeyN', { modifiers: 8, text: 'N', keyCode: 78 });
  await sleep(300);
  check('Shift+N não é nosso', await focusedNote(), false);

  // Alt+C conclui e desmarca
  await altC();
  await sleep(600);
  check('Alt+C conclui a aula', !!(await prog(vid) || {}).done, true);
  check('aviso de aula concluída', /Aula concluída/.test(await toasts()), true);
  await altC();
  await sleep(600);
  check('Alt+C de novo desmarca', !!(await prog(vid) || {}).done, false);

  // Alt+→ vai para a próxima aula do módulo
  await altRight();
  await sleep(3000);
  check('Alt+→ abre a próxima aula', await path(), '/watch?v=' + les[3]);

  // na última aula, avisa e fica
  await go('/watch?v=' + les[les.length - 1], 4000);
  await altRight();
  await sleep(800);
  check('última aula: fica na mesma página', await path(), '/watch?v=' + les[les.length - 1]);
  check('última aula: avisa', /última aula/.test(await toasts()), true);

  // vídeo fora dos módulos: N funciona, Alt+C não
  await go('/watch?v=AAAAAAAAAAA', 4000);
  await altC();
  await sleep(600);
  check('fora dos módulos Alt+C não marca nada', await prog('AAAAAAAAAAA'), null);
  await N();
  await sleep(300);
  check('fora dos módulos N anota', await focusedNote(), true);

  // ajuste desligado
  await ev(`(() => { const s = JSON.parse(localStorage.getItem('ytk-mock:settings') || '{}'); s.shortcuts = false; localStorage.setItem('ytk-mock:settings', JSON.stringify(s)); return true; })()`);
  await go('/watch?v=' + vid, 4000);
  await N();
  await sleep(300);
  check('ajuste desligado: N não faz nada', await focusedNote(), false);
  await altC();
  await sleep(600);
  check('ajuste desligado: Alt+C não marca', !!(await prog(vid) || {}).done, false);
  check('ajuste desligado: sem dica no painel', await ev(`!!document.querySelector('.ytk-shortcuts-hint')`), false);
});

// Teste do modo foco na página de teste (tests/harness), num Chromium separado com perfil temporário.
// O contador começa perto do limite para não esperar minutos. Uso: npm run e2e:foco
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, moduleLessons }) => {
  const card = () => ev(`!!document.querySelector('.ytk-focus-card')`);
  const cardText = () => ev(`(document.querySelector('.ytk-focus-card p') || {}).textContent || ''`);
  const paused = () => ev(`document.querySelector('#movie_player video').paused`);
  const focus = () => ev(`JSON.parse(localStorage.getItem('ytk-mock:focus') || 'null')`);
  const setFocus = (seconds, extra = '') => ev(`localStorage.setItem('ytk-mock:focus', JSON.stringify({ day: YTK.todayKey(), seconds: ${seconds}${extra} })); true`);
  const setLimit = (min) => ev(`(() => { const s = JSON.parse(localStorage.getItem('ytk-mock:settings') || '{}'); s.focusMinutes = ${min}; localStorage.setItem('ytk-mock:settings', JSON.stringify(s)); return true; })()`);
  const clickBtn = (label) => ev(`[...document.querySelectorAll('.ytk-focus-card button')].find((b) => b.textContent === ${JSON.stringify(label)}).click(); true`);

  await go('/?seed=pack&reset=1', 2500);
  const les = await moduleLessons('ex-aprender');
  await setLimit(5);

  // aula de módulo não conta
  await setFocus(5 * 60 - 3);
  await go('/watch?v=' + les[0], 13000);
  check('aula de módulo: sem aviso', await card(), false);
  check('aula de módulo: não conta tempo', (await focus()).seconds, 5 * 60 - 3);

  // vídeo fora dos módulos: conta e avisa ao passar do limite, pausando o vídeo
  await go('/watch?v=AAAAAAAAAAA', 13000);
  check('fora dos módulos: conta o tempo', (await focus()).seconds >= 5 * 60 + 5, true);
  check('passou do limite: aviso aparece', await card(), true);
  check('texto do aviso', await cardText(), 'Hoje você já passou 5 min em vídeos fora dos seus módulos.');
  check('passou do limite: vídeo pausado', await paused(), true);
  check('botões do aviso', await ev(`[...document.querySelectorAll('.ytk-focus-card button')].map((b) => b.textContent)`),
    ['Voltar aos estudos', 'Adicionar a um módulo', 'Mais 10 min', 'Não avisar hoje']);
  if (SHOT) await shot(SHOT);

  // continuar assistindo sem responder: não pausa de novo
  await ev(`document.querySelector('#movie_player video').play(); true`);
  await sleep(12000);
  check('ignorar o aviso: não pausa de novo', await paused(), false);

  // mais 10 min: some, volta a tocar e adia
  await clickBtn('Mais 10 min');
  await sleep(800);
  check('mais 10 min: aviso some', await card(), false);
  check('mais 10 min: vídeo continua', await paused(), false);
  const f = await focus();
  check('mais 10 min: próximo aviso 10 min depois', f.nextAt - f.seconds >= 590 && f.nextAt - f.seconds <= 600, true);

  // passou o adiamento: avisa de novo; "não avisar hoje" silencia
  await setFocus(20 * 60, ', nextAt: 20 * 60');
  await go('/watch?v=BBBBBBBBBBB', 13000);
  check('depois do adiamento: avisa de novo', await card(), true);
  await clickBtn('Não avisar hoje');
  await sleep(800);
  check('não avisar hoje: some', await card(), false);
  check('não avisar hoje: gravado', (await focus()).muted, true);
  await go('/watch?v=CCCCCCCCCCC', 13000);
  check('não avisar hoje: não volta', await card(), false);

  // voltar aos estudos
  await setFocus(6 * 60);
  await go('/watch?v=DDDDDDDDDDD', 13000);
  await clickBtn('Voltar aos estudos');
  await sleep(2500);
  check('voltar aos estudos abre o painel', await ev(`location.pathname`), '/');

  // desligado
  await setLimit(0);
  await setFocus(60 * 60);
  await go('/watch?v=EEEEEEEEEEE', 13000);
  check('desligado: sem aviso', await card(), false);
  check('desligado: não conta', (await focus()).seconds, 60 * 60);
});

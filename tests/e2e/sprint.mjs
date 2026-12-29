// Teste do "Só 10 minutos" na página de teste (tests/harness), num Chromium separado com perfil temporário.
// Para não esperar 10 minutos, o teste põe o tempo de hoje perto da meta. Uso: npm run e2e:sprint
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, mouse, toasts, key }) => {
  const sprint = () => ev(`JSON.parse(localStorage.getItem('ytk-mock:sprint') || 'null')`);
  const cardText = () => ev(`(document.querySelector('.ytk-sprint-card') || {}).textContent || ''`);
  const line = () => ev(`(() => { const el = document.querySelector('.ytk-sprint-line'); return el && !el.hidden ? el.textContent : ''; })()`);
  // situação do combinado no bloco Hoje ('' = sem combinado: só o botão Só 10 minutos)
  const homeCard = () => ev(`(document.querySelector('.ytk-today .ytk-sprint-status b') || {}).textContent || ''`);
  const goBtn = () => ev(`!!document.querySelector('.ytk-today .ytk-sprint-go')`);
  const clickToday = (text) => ev(`(() => { const b = [...document.querySelectorAll('.ytk-today button')].find((x) => x.textContent === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);
  const nextLesson = () => ev(`(() => { const n = document.querySelector('.ytk-next'); return n ? [n.querySelector('.ytk-eyebrow').textContent, n.querySelector('.ytk-next-title').textContent, n.querySelector('.ytk-next-meta').textContent] : null; })()`);
  const paused = () => ev(`document.querySelector('#movie_player video').paused`);
  // combinado com `already` segundos já estudados
  const nearGoal = (already) => ev(`(() => {
    const sp = JSON.parse(localStorage.getItem('ytk-mock:sprint'));
    sp.studied = ${already}; localStorage.setItem('ytk-mock:sprint', JSON.stringify(sp));
    return true; })()`);

  await go('/?seed=pack&reset=1', 4000);
  check('painel: botão Só 10 minutos', await ev(`(document.querySelector('.ytk-sprint-go') || {}).textContent || ''`), 'Só 10 minutos');
  check('painel: botão ao lado de Assistir', await ev(`document.querySelector('.ytk-sprint-go').previousElementSibling.textContent`), 'Assistir');
  check('painel: dica', await ev(`document.querySelector('.ytk-next-hint').textContent`), 'Sem vontade? Combine só 10 minutos: o painel avisa quando der o tempo.');
  check('painel: sem combinado ainda', await homeCard(), '');
  const first = await nextLesson();
  check('painel: mostra a aula que vai abrir', first[0] === 'Continuar de onde parou' && first[1].length > 0 && / · Parou em /.test(first[2]), true);
  if (SHOT) await shot(SHOT.replace('.png', '-painel.png'), { x: 0, y: 0, width: 1280, height: 330 });

  await mouse('.ytk-sprint-go');
  await sleep(4500);
  check('abre a aula', await ev(`location.pathname`), '/watch');
  let sp = await sprint();
  check('combinado começa', sp.state, 'active');
  check('meta de 10 min', sp.goal, 600);
  check('na aula: linha do combinado', /^Só 10 minutos · faltam (10|9) min/.test(await line()), true);

  // quase lá: o próximo flush (a cada 5 s tocando) passa da meta
  await nearGoal(595);
  await sleep(9000);
  check('na meta: aviso aparece', /Pronto, combinado cumprido!/.test(await cardText()), true);
  check('na meta: primeira vez', /primeira vez que você cumpre o combinado/.test(await cardText()), true);
  check('na meta: vídeo continua tocando', await paused(), false);
  sp = await sprint();
  check('na meta: gravado como cumprido', [sp.state, sp.total], ['done', 1]);
  check('na meta: linha some', await line(), '');
  check('na meta: aviso dentro do painel da aula', await ev(`!!document.querySelector('.ytk-watch .ytk-sprint-card')`), true);
  check('na meta: anunciado para leitor de tela', /Combinado cumprido/.test(await ev(`(document.getElementById('ytk-live') || {}).textContent || ''`)), true);
  if (SHOT) await shot(SHOT, { x: 820, y: 0, width: 460, height: 900 });
  await key('Escape', 'Escape', { keyCode: 27 });
  await sleep(300);
  check('Esc fecha o aviso', await cardText(), '');
  check('fechar: vídeo segue', await paused(), false);
  await sleep(6000);
  check('não avisa de novo', await cardText(), '');

  // de volta ao painel: cumprido, com mais 10
  await go('/', 3500);
  check('painel: cumprido', await homeCard(), 'Combinado de hoje cumprido. Boa!');
  check('painel: cumprido tem Assistir e Mais 10 minutos', await ev(`[...document.querySelectorAll('.ytk-next-actions button')].map((b) => b.textContent)`), ['Assistir', 'Mais 10 minutos']);
  check('mais 10: clicou', await clickToday('Mais 10 minutos'), true);
  await sleep(4500);
  check('mais 10: combinado novo', (await sprint()).state, 'active');
  await go('/', 3500);
  check('painel: em andamento', /^Só 10 minutos em andamento: \d+ de 10 min$/.test(await homeCard()), true);
  check('painel: em andamento tem Voltar à aula e Encerrar', await ev(`[...document.querySelectorAll('.ytk-next-actions button')].map((b) => b.textContent)`), ['Voltar à aula', 'Encerrar']);
  check('encerrar: clicou', await clickToday('Encerrar'), true);
  await sleep(1000);
  check('encerrar: volta o botão', [await homeCard(), await goBtn()], ['', true]);
  check('encerrar: total continua', [(await sprint()).state, (await sprint()).total], ['off', 1]);

  // segunda vez, e parar por hoje
  await mouse('.ytk-sprint-go');
  await sleep(4500);
  await nearGoal(597);
  await sleep(9000);
  check('segunda vez: 2ª vez', /É a 2ª vez que você cumpre o combinado/.test(await cardText()), true);
  await ev(`[...document.querySelectorAll('.ytk-sprint-card button')].find((b) => b.textContent === 'Parar por hoje').click(); true`);
  await sleep(500);
  check('parar por hoje: pausa o vídeo', await paused(), true);
  check('parar por hoje: despedida', /O dia de hoje já conta/.test(await toasts()), true);
  // o fim do vídeo não abre a próxima aula sozinho depois de "parar por hoje"
  await ev(`(() => { const v = document.querySelector('#movie_player video'); v.currentTime = v.duration - 0.5; v.play(); return true; })()`);
  await sleep(3500);
  check('parar por hoje: sem próxima aula automática', await ev(`!!document.querySelector('.ytk-autonext')`), false);

  // trocar de vídeo tira o aviso
  await go('/', 3000);
  check('terceira vez: clicou em Mais 10 minutos', await clickToday('Mais 10 minutos'), true);
  await sleep(4500);
  await nearGoal(597);
  await sleep(9000);
  check('terceira vez: aviso', /3ª vez/.test(await cardText()), true);
  await ev(`window.__ytGo('YYYYYYYYYYY'); true`);
  await sleep(2500);
  check('trocar de vídeo: aviso sai', await cardText(), '');

  // vídeo fora dos módulos não conta para o combinado
  await go('/', 3000);
  check('painel: cumprido de novo', await homeCard(), 'Combinado de hoje cumprido. Boa!');
  check('fora dos módulos: clicou em Mais 10 minutos', await clickToday('Mais 10 minutos'), true);
  await sleep(4000);
  const before = (await sprint()).studied;
  await go('/watch?v=ZZZZZZZZZZZ', 12000);
  check('fora dos módulos: sem linha do combinado', await line(), '');
  check('fora dos módulos: não conta', (await sprint()).studied - before < 1, true);

  // o módulo mais recente acabou, mas outro tem aula pendente: o convite continua
  await ev(`(() => {
    const mods = JSON.parse(localStorage.getItem('ytk-mock:modules'));
    const m1 = { id: 'u1', title: 'Terminado', lessons: [{ id: 'a', videoId: 'AAAAAAAAAA1', title: 'Feita' }] };
    const m2 = { id: 'u2', title: 'Pendente', lessons: [{ id: 'b', videoId: 'BBBBBBBBBB2', title: 'Falta esta' }] };
    localStorage.setItem('ytk-mock:modules', JSON.stringify([m1, m2]));
    localStorage.setItem('ytk-mock:p:AAAAAAAAAA1', JSON.stringify({ t: 100, d: 100, w: 100, done: true, doneAt: Date.now(), at: Date.now() }));
    const sp = JSON.parse(localStorage.getItem('ytk-mock:sprint')); sp.state = 'off'; localStorage.setItem('ytk-mock:sprint', JSON.stringify(sp));
    return true; })()`);
  await go('/', 3500);
  check('último módulo terminado: aula de outro módulo', await nextLesson(), ['Próxima aula', 'Falta esta', 'Pendente']);
  check('último módulo terminado: Só 10 minutos continua', await goBtn(), true);

  // casos da segunda revisão, num combinado novo
  const restart = (extra = '') => ev(`(() => {
    localStorage.setItem('ytk-mock:sprint', JSON.stringify({ day: YTK.todayKey(), studied: 0, goal: 600, startedAt: Date.now() - 60000, state: 'active', total: 3 ${extra} }));
    return true; })()`);
  // 1) próxima aula na mesma aba: a página nova conta sem esperar 15 s
  await restart();
  await go('/?seed=pack&reset=1', 3000);
  await restart();
  const les = await ev(`JSON.parse(localStorage.getItem('ytk-mock:modules')).find((m) => m.id === 'ex-aprender').lessons.map((l) => l.videoId)`);
  await go('/watch?v=' + les[0], 7000);
  await key('ArrowRight', 'ArrowRight', { modifiers: 1, keyCode: 39 });
  await sleep(1500); // a aula antiga já gravou o que faltava e soltou a vez
  const s1 = (await sprint()).studied;
  await sleep(8500);
  check('Alt+→: abriu a próxima aula', await ev(`location.search`), '?v=' + les[1]);
  check('Alt+→: a aula nova já conta (sem esperar 15 s)', (await sprint()).studied - s1 >= 3, true);

  // 2) a conclusão chega durante a troca para um vídeo fora dos módulos: sem aviso no vídeo errado
  await ev(`(() => { const sp = JSON.parse(localStorage.getItem('ytk-mock:sprint')); sp.studied = 598.5; localStorage.setItem('ytk-mock:sprint', JSON.stringify(sp)); return true; })()`);
  await sleep(2000);
  await ev(`window.__ytGo('XXXXXXXXXXX'); true`);
  await sleep(6000);
  check('troca durante a conclusão: combinado cumprido', (await sprint()).state, 'done');
  check('troca durante a conclusão: sem aviso no vídeo de fora', await cardText(), '');

  // 3) combinado vencendo com o vídeo aberto: a linha some sozinha
  await ev(`localStorage.setItem('ytk-mock:sprint', JSON.stringify({ day: YTK.todayKey(), studied: 100, goal: 600, startedAt: Date.now() - 3 * 3600000 + 9000, state: 'active', total: 3 })); true`);
  await go('/watch?v=' + les[2], 2500);
  await ev(`document.querySelector('#movie_player video').pause(); true`);
  check('perto de vencer: linha aparece', /faltam/.test(await line()), true);
  await sleep(9000);
  check('venceu: linha some mesmo pausado', await line(), '');

  // 4) desligar em Ajustes (ou dado antigo de quem fechou o cartão): o botão sai, o bloco Hoje fica,
  //    e um combinado começado ainda aparece
  await ev(`localStorage.removeItem('ytk-mock:sprint'); true`);
  await go('/', 3500);
  check('desligar: botão no bloco Hoje', await goBtn(), true);
  check('desligar: sem X de cartão', await ev(`!!document.querySelector('.ytk-sprint-close')`), false);
  await ev(`YTK.setSettings({ sprintCard: false }).then(() => true)`);
  await sleep(1200);
  check('desligado: botão e dica saem', await ev(`[!!document.querySelector('.ytk-sprint-go'), !!document.querySelector('.ytk-next-hint')]`), [false, false]);
  check('desligado: Assistir continua', await ev(`!!document.querySelector('.ytk-today .ytk-next-play')`), true);
  await go('/', 3500);
  check('desligado: continua sem o botão depois de recarregar', await goBtn(), false);
  await ev(`localStorage.setItem('ytk-mock:sprint', JSON.stringify({ day: YTK.todayKey(), studied: 60, goal: 600, startedAt: Date.now(), state: 'active', total: 3 })); true`);
  await go('/', 3500);
  check('desligado: combinado em andamento ainda aparece', /Só 10 minutos em andamento/.test(await homeCard()), true);
  await ev(`localStorage.removeItem('ytk-mock:sprint'); YTK.setSettings({ sprintCard: true }); true`);
  await sleep(1200);
  check('ligar em Ajustes: botão volta', [await homeCard(), await goBtn()], ['', true]);

  // 5) F5 durante o combinado: a vez é da aba, então a página nova conta na hora,
  //    mesmo quando a página antiga não consegue soltar a vez antes de sair
  const myTab = await ev(`'tab:' + sessionStorage.getItem('ytk-mock-tab')`);
  await ev(`localStorage.setItem('ytk-mock:sprint', JSON.stringify({ day: YTK.todayKey(), studied: 100, goal: 600, startedAt: Date.now() - 60000, state: 'active', total: 3 })); true`);
  await go('/watch?v=' + les[0], 7000);
  sp = await sprint();
  check('F5: a aula conta com a identidade da aba', [sp.owner, sp.studied > 100], [myTab, true]);
  await ev(`YTK.releaseSprint = async () => {}; true`); // a saída da página antiga não chega a soltar a vez
  await go('/watch?v=' + les[0], 1500);
  sp = await sprint();
  check('F5: a vez ainda está com a aba (não foi solta)', [sp.owner, Date.now() - sp.ownerAt < 15000], [myTab, true]);
  const f5 = sp.studied;
  await sleep(7000);
  sp = await sprint();
  check('F5: a página nova já conta (sem esperar 15 s)', sp.studied - f5 >= 3, true);
  check('F5: mesma identidade depois de recarregar', sp.owner, myTab);

  // outra aba com a vez: esta continua esperando (duas abas não contam em dobro)
  await ev(`(() => { const sp = JSON.parse(localStorage.getItem('ytk-mock:sprint')); sp.owner = 'tab:999999'; sp.ownerAt = Date.now(); localStorage.setItem('ytk-mock:sprint', JSON.stringify(sp)); return true; })()`);
  const other = (await sprint()).studied;
  await sleep(6500);
  sp = await sprint();
  check('outra aba com a vez: esta não soma', [sp.studied, sp.owner], [other, 'tab:999999']);

  // service worker sem responder: volta ao id da página, e o combinado segue contando
  await ev(`localStorage.setItem('ytk-mock-no-tab-id', '1'); (() => { const sp = JSON.parse(localStorage.getItem('ytk-mock:sprint')); sp.owner = ''; sp.ownerAt = 0; localStorage.setItem('ytk-mock:sprint', JSON.stringify(sp)); return true; })()`);
  await go('/watch?v=' + les[0], 1500);
  const noSw = (await sprint()).studied;
  await sleep(7500);
  sp = await sprint();
  check('sem resposta do service worker: continua contando', sp.studied - noSw >= 3, true);
  check('sem resposta do service worker: usa o id da página', !!sp.owner && !sp.owner.startsWith('tab:'), true);
  await ev(`localStorage.removeItem('ytk-mock-no-tab-id'); true`);
});


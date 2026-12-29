// Teste da sequência que perdoa na página de teste (tests/harness), num Chromium separado com perfil temporário.
// Uso: npm run e2e:sequencia (SHOT=arquivo.png salva a tela do marco)
import { runHarness } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, key }) => {
  // grava stats.days com 10 min nos dias pedidos (em dias antes de hoje)
  const setDays = (offsets) => ev(`(() => {
    const days = {};
    for (const o of ${JSON.stringify(offsets)}) { const d = new Date(); d.setDate(d.getDate() - o); days[YTK.todayKey(d)] = 600; }
    localStorage.setItem('ytk-mock:stats', JSON.stringify({ days }));
    return true; })()`);
  const streakStat = () => ev(`(() => { const el = document.querySelector('.ytk-stat-streak'); return el ? [el.querySelector('b').textContent, (el.querySelector('.ytk-stat-note') || {}).textContent || ''] : null; })()`);
  const milestone = () => ev(`(document.querySelector('.ytk-milestone b') || {}).textContent || ''`);

  await go('/?seed=pack&reset=1', 2500);

  // sem estudo: zero, sem nota e sem marco
  await setDays([]);
  await go('/', 2000);
  check('sem estudo', await streakStat(), ['0 dias', 'começa com 1 minuto de aula']);
  check('sem estudo: sem marco', await milestone(), '');

  // 7 dias seguidos com hoje: marco aparece no topo
  await setDays([0, 1, 2, 3, 4, 5, 6]);
  await go('/', 2000);
  check('7 dias: número', (await streakStat())[0], '7 dias');
  check('7 dias: marco', await milestone(), '7 dias de sequência!');
  check('marco logo abaixo do bloco Hoje', await ev(`document.querySelector('.ytk-today').nextElementSibling.classList.contains('ytk-milestone')`), true);
  check('texto do marco', await ev(`document.querySelector('.ytk-milestone span').textContent`), 'Sete dias de estudo na sequência. Uma semana assim não é pouca coisa.');
  if (SHOT) await shot(SHOT);
  await ev(`[...document.querySelectorAll('.ytk-milestone button')].find((b) => b.textContent === 'Fechar').click(); true`);
  await new Promise((r) => setTimeout(r, 800));
  check('fechar: marco some', await milestone(), '');
  await go('/', 2000);
  check('fechado continua fechado depois de recarregar', await milestone(), '');

  // folga no meio não quebra e não soma
  await setDays([0, 1, 2, 4, 5]);
  await go('/', 2000);
  check('folga no meio', await streakStat(), ['5 dias', 'folga liberada em 4 dias']);
  check('dica explica a folga', /Um dia sem estudo a cada 7.*Folga usada, a última em/.test(await ev(`document.querySelector('.ytk-stat-streak').title`)), true);

  // ontem foi a folga e hoje ainda não estudou: aviso em destaque
  await setDays([2, 3, 4]);
  await go('/', 2000);
  check('ontem foi a folga', await streakStat(), ['3 dias', 'ontem foi a folga: estude hoje']);
  check('aviso em destaque', await ev(`document.querySelector('.ytk-stat-note').classList.contains('is-warn')`), true);
  check('sem marco antes de estudar hoje', await milestone(), '');

  // dois dias sem estudo quebram
  await setDays([0, 3, 4, 5]);
  await go('/', 2000);
  check('dois dias vazios quebram', await streakStat(), ['1 dia', '1 folga disponível']);

  // estudar hoje com o painel aberto: o marco de 3 dias aparece sozinho
  await setDays([1, 2]);
  await go('/', 2000);
  check('antes de estudar hoje', (await streakStat())[0], '2 dias');
  await ev(`YTK.addStudySeconds(120).then(() => true)`);
  await new Promise((r) => setTimeout(r, 1500));
  check('estudou hoje: 3 dias', (await streakStat())[0], '3 dias');
  check('estudou hoje: marco de 3 dias', await milestone(), '3 dias de sequência!');

  // com o foco num botão do painel: números e marco atualizam sem tirar o foco
  await setDays([1, 2]);
  await go('/', 2000);
  await ev(`document.querySelector('.ytk-activity-head button').focus(); true`);
  await ev(`YTK.addStudySeconds(59).then(() => true)`);
  await new Promise((r) => setTimeout(r, 1500));
  check('foco no painel, 59 s: ainda 2 dias', (await streakStat())[0], '2 dias');
  await ev(`YTK.addStudySeconds(1).then(() => true)`);
  await new Promise((r) => setTimeout(r, 1500));
  check('foco no painel, 60 s: 3 dias', (await streakStat())[0], '3 dias');
  check('foco no painel: marco aparece', await milestone(), '3 dias de sequência!');
  check('foco continua no botão', await ev(`document.activeElement === document.querySelector('.ytk-activity-head button')`), true);

  // Fechar pelo teclado: o foco vai para o próximo botão, não para o começo da página
  await ev(`document.querySelector('.ytk-milestone button').focus(); true`);
  await key('Enter', 'Enter', { keyCode: 13, text: '\r' });
  await new Promise((r) => setTimeout(r, 1000));
  check('Enter fecha o marco', await milestone(), '');
  check('foco segue no painel', await ev(`document.activeElement !== document.body && !!document.activeElement.closest('.ytk-home')`), true);

  // painel aberto na virada do dia: ao voltar para a aba, o dia novo aparece (sem marco de ontem, 0 min hoje)
  await setDays([0, 1, 2]);
  await ev(`(() => { const v = JSON.parse(localStorage.getItem('ytk-mock:view') || '{}'); delete v.milestone; localStorage.setItem('ytk-mock:view', JSON.stringify(v)); return true; })()`);
  await go('/', 2000);
  check('antes da meia-noite: marco de 3', await milestone(), '3 dias de sequência!');
  await ev(`(() => {
    const Real = Date;
    const now = new Real();
    const shift = new Real(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5) - now;
    class Shifted extends Real {
      constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    }
    window.Date = Shifted;
    document.dispatchEvent(new Event('visibilitychange'));
    return true; })()`);
  await new Promise((r) => setTimeout(r, 1500));
  check('depois da meia-noite: sem o marco de ontem', await milestone(), '');
  check('depois da meia-noite: sequência segue, hoje ainda pendente', await streakStat(), ['3 dias', '1 folga disponível']);
  check('depois da meia-noite: 0 min hoje', await ev(`document.querySelector('.ytk-today .ytk-goal-head span').textContent`), '0 min de 30 min');
});

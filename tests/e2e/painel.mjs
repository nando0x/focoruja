// Teste do painel "Meus estudos" na página de teste (tests/harness), num Chromium separado com perfil temporário:
// a ordem dos blocos, o bloco Hoje (próxima aula, meta, sequência e plano), a linha do ano, a atualização
// com o foco no painel, os casos vazios e a tela estreita. Uso: npm run e2e:painel (SHOT=arquivo.png salva fotos)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';
const ORDER = ['ytk-hero', 'ytk-today', 'ytk-foco', 'ytk-notice', 'ytk-activity', 'ytk-tabs', 'corpo'];

await runHarness(async ({ eval: ev, go, check, shot, mouse, key, viewport, toasts }) => {
  // filhos diretos do painel, pelo nome do bloco
  const order = () => ev(`[...document.querySelector('.ytk-home').children].map((el) => ${JSON.stringify(ORDER)}.find((c) => el.classList.contains(c)) || 'corpo')`);
  const next = () => ev(`(() => { const n = document.querySelector('.ytk-today .ytk-next'); return n ? [n.querySelector('.ytk-eyebrow').textContent, n.querySelector('.ytk-next-title').textContent, n.querySelector('.ytk-next-meta').textContent] : null; })()`);
  const actions = () => ev(`[...document.querySelectorAll('.ytk-next-actions button')].map((b) => b.textContent)`);
  const goal = () => ev(`(() => { const g = document.querySelector('.ytk-today .ytk-goal'); return g ? [g.querySelector('.ytk-goal-head b').textContent, g.querySelector('.ytk-goal-head span').textContent] : null; })()`);
  const yearLine = () => ev(`(document.querySelector('.ytk-activity-sum') || {}).textContent || ''`);
  const mods = () => ev(`JSON.parse(localStorage.getItem('ytk-mock:modules'))`);
  const noNull = () => ev(`!/\\bnull\\b|undefined|NaN/.test(document.querySelector('.ytk-home').textContent)`);

  await go('/?seed=pack&reset=1&backup=old', 4500);
  const m0 = (await mods())[0];

  // ordem: o que fazer hoje, os módulos em foco, um aviso, o histórico e a biblioteca
  let got = await order();
  check('ordem dos blocos', got, ORDER.filter((c) => got.includes(c)));
  check('começa pelo título e pelo bloco Hoje', got.slice(0, 2), ['ytk-hero', 'ytk-today']);
  // um aviso por vez: o backup vence os convites (foco e plano), que esperam
  const notices = () => ev(`[...document.querySelectorAll('.ytk-milestone, .ytk-week, .ytk-backup-bar, .ytk-feito, .ytk-foco-invite, .ytk-plan-invite')].map((el) => [...el.classList].find((c) => /^ytk-(milestone|week|backup-bar|feito|foco-invite|plan-invite)$/.test(c)))`);
  check('só o lembrete de backup, depois do bloco Hoje', [await notices(), got[2], await ev(`!!document.querySelector('.ytk-notice.ytk-backup-bar')`)], [['ytk-backup-bar'], 'ytk-notice', true]);
  check('sem os números soltos e sem o cartão Continuar repetido', await ev(`[!!document.querySelector('.ytk-stats'), !!document.querySelector('.ytk-continue'), !!document.querySelector('.ytk-sprint-close')]`), [false, false, false]);

  // bloco Hoje: a aula em que você parou, com Assistir e Só 10 minutos
  const n = await next();
  check('próxima aula: continuar', n[0], 'Continuar de onde parou');
  check('próxima aula: título', n[1].startsWith(m0.lessons[1].title), true);
  check('próxima aula: módulo e onde parou', /^.+ · Parou em 5:00( de \d+:\d\d)?$/.test(n[2]) && n[2].startsWith(m0.title + ' · '), true);
  check('botões', await actions(), ['Assistir', 'Só 10 minutos']);
  check('meta de hoje ao lado', await goal(), ['Meta de hoje', '0 min de 30 min']);
  check('sequência ao lado', await ev(`document.querySelector('.ytk-today .ytk-streak b').textContent`), '0 dias');
  check('plano de hoje espera, com um botão discreto no bloco', await ev(`(document.querySelector('.ytk-today-side .ytk-today-plan') || {}).textContent`), 'Montar o plano de hoje');
  // sem backup pendente e com o convite do foco dispensado, é a vez do plano
  await ev(`localStorage.removeItem('ytk-mock:backupInfo'); YTK.updateMotiva((m) => ({ ...m, focusSkip: Date.now() })).then(() => true)`);
  await go('/', 3500);
  check('agora o convite do plano, sozinho', await notices(), ['ytk-plan-invite']);
  check('plano de hoje embaixo, dentro do bloco', await ev(`!!document.querySelector('.ytk-today > .ytk-plan-invite h2')`), true);
  check('linha do ano', /^0 dias com estudo · 0 min nos últimos 12 meses · 1 de \d+ aulas concluídas$/.test(await yearLine()), true);
  check('meta fora da linha do ano', await ev(`!!document.querySelector('.ytk-activity .ytk-goal')`), false);
  check('sem null/undefined', await noNull(), true);
  if (SHOT) await shot(SHOT.replace('.png', '-hoje.png'), { x: 0, y: 0, width: 1280, height: 560 });

  // calendário: abre e fecha dentro da linha do ano
  const calBtn = () => ev(`document.querySelector('.ytk-activity-head button').textContent`);
  check('calendário recolhido de início', [await calBtn(), await ev(`!!document.querySelector('.ytk-heat')`)], ['Mostrar calendário', false]);
  await mouse('.ytk-activity-head button');
  await sleep(600);
  check('calendário aberto dentro da linha do ano', [await calBtn(), await ev(`!!document.querySelector('.ytk-activity .ytk-heat')`)], ['Esconder calendário', true]);
  await mouse('.ytk-activity-head button');
  await sleep(600);

  // as outras abas mantêm o bloco Hoje no topo
  await ev(`[...document.querySelectorAll('.ytk-tab')].find((t) => t.textContent.startsWith('Anotações')).click(); true`);
  await sleep(800);
  check('aba Anotações: bloco Hoje continua no topo', (await order()).slice(0, 2), ['ytk-hero', 'ytk-today']);
  await ev(`[...document.querySelectorAll('.ytk-tab')].find((t) => t.textContent.startsWith('Módulos')).click(); true`);
  await sleep(800);

  // estudar com o foco no bloco: meta, sequência e a linha do ano mudam sem tirar o foco
  await ev(`document.querySelector('.ytk-next-play').focus(); true`);
  await ev(`YTK.addStudySeconds(600).then(() => true)`);
  await sleep(1500);
  check('com foco: meta atualiza', await goal(), ['Meta de hoje', '10 min de 30 min']);
  check('com foco: sequência atualiza', await ev(`document.querySelector('.ytk-today .ytk-streak b').textContent`), '1 dia');
  check('com foco: linha do ano atualiza', (await yearLine()).startsWith('1 dia com estudo · 10 min nos últimos 12 meses'), true);
  check('com foco: o foco fica no Assistir', await ev(`document.activeElement === document.querySelector('.ytk-next-play')`), true);

  // "Agora não" pelo teclado: o convite some e o foco fica no bloco Hoje
  await ev(`[...document.querySelectorAll('.ytk-today .ytk-plan button')].find((b) => b.textContent === 'Agora não').focus(); true`);
  await key('Enter', 'Enter', { keyCode: 13, text: '\r' });
  await sleep(1200);
  check('Agora não: convite some', await ev(`!!document.querySelector('.ytk-plan')`), false);
  check('Agora não: foco segue no bloco Hoje', await ev(`!!document.activeElement.closest('.ytk-today')`), true);
  check('Agora não: aviso', /volta amanhã/.test(await toasts()), true);

  // Assistir abre a aula
  await mouse('.ytk-next-play');
  await sleep(2500);
  check('Assistir abre a aula', await ev(`[location.pathname, new URLSearchParams(location.search).get('v')]`), ['/watch', m0.lessons[1].videoId]);

  // sem histórico: "Comece por aqui", com o módulo uma vez só (antes saía "Módulo · Módulo")
  await go('/', 1500);
  await ev(`Object.keys(localStorage).filter((k) => k.startsWith('ytk-mock:p:')).forEach((k) => localStorage.removeItem(k)); true`);
  await go('/', 3000);
  check('sem histórico: comece por aqui', await next(), ['Comece por aqui', m0.lessons[0].title + (m0.lessons[0].titlePt ? ` (${m0.lessons[0].titlePt})` : ''), m0.title]);

  // sem meta diária: mostra o tempo de hoje
  await ev(`YTK.setSettings({ dailyGoal: 0 }).then(() => true)`);
  await sleep(1200);
  check('sem meta: tempo de hoje', await goal(), ['Hoje', '10 min estudados']);
  await ev(`YTK.setSettings({ dailyGoal: 30 }).then(() => true)`);
  await sleep(800);

  // tudo concluído: o bloco diz que está em dia, sem botões
  await ev(`(() => {
    localStorage.setItem('ytk-mock:modules', JSON.stringify([{ id: 'u1', title: 'Só um', lessons: [{ id: 'a', videoId: 'AAAAAAAAAA1', title: 'Feita' }] }]));
    localStorage.setItem('ytk-mock:p:AAAAAAAAAA1', JSON.stringify({ t: 100, d: 100, done: true, doneAt: Date.now(), at: Date.now() }));
    return true; })()`);
  await go('/', 3000);
  check('tudo feito: em dia', (await next()).slice(0, 2), ['Tudo em dia', 'Você concluiu todas as aulas dos seus módulos.']);
  check('tudo feito: só o convite para o próximo assunto', await actions(), ['Novo módulo']);
  check('tudo feito: meta e sequência continuam', await ev(`[!!document.querySelector('.ytk-today .ytk-goal'), !!document.querySelector('.ytk-today .ytk-streak')]`), [true, true]);
  await ev(`(() => { localStorage.setItem('ytk-mock:modules', JSON.stringify([{ id: 'u1', title: 'Só um', archived: true, lessons: [{ id: 'a', videoId: 'AAAAAAAAAA1', title: 'Feita' }, { id: 'b', videoId: 'AAAAAAAAAA2', title: 'Falta' }] }])); return true; })()`);
  await go('/', 3000);
  check('tudo arquivado: não diz que você concluiu tudo', (await next()).slice(0, 2), ['Tudo arquivado', 'Seus módulos estão arquivados.']);
  await ev(`(() => { localStorage.setItem('ytk-mock:modules', JSON.stringify([{ id: 'u1', title: 'Só um', lessons: [{ id: 'a', videoId: 'AAAAAAAAAA1', title: 'Feita' }] }])); return true; })()`);
  await go('/', 3000);
  check('tudo feito: linha do ano', / · 1 de 1 aula concluída$/.test(await yearLine()), true);

  // sem módulos: sem bloco Hoje, a aba Módulos convida a criar o primeiro
  await ev(`localStorage.setItem('ytk-mock:modules', '[]'); true`);
  await go('/', 3000);
  got = await order();
  check('sem módulos: sem bloco Hoje', got.includes('ytk-today'), false);
  check('sem módulos: convite para criar', await ev(`(document.querySelector('.ytk-empty h3') || {}).textContent`), 'Monte seu primeiro módulo');
  check('sem módulos: linha do ano continua', got.includes('ytk-activity'), true);

  // combinado em andamento depois de apagar todos os módulos: o bloco aparece só para encerrar
  await ev(`localStorage.setItem('ytk-mock:sprint', JSON.stringify({ day: YTK.todayKey(), studied: 60, goal: 600, startedAt: Date.now(), state: 'active', total: 1 })); true`);
  await go('/', 3000);
  check('combinado sem módulos: texto', (await next()).slice(0, 2), ['Sem módulos', 'Você ainda não tem módulos.']);
  check('combinado sem módulos: só Encerrar', await actions(), ['Encerrar']);
  await ev(`localStorage.removeItem('ytk-mock:sprint'); true`);

  // tela estreita: nada sai para o lado, Assistir e Só 10 minutos na mesma linha, meta embaixo da aula
  await viewport(420, 900);
  await go('/?seed=pack&reset=1', 4000);
  check('estreita: sem rolagem para o lado', await ev(`document.documentElement.scrollWidth <= window.innerWidth`), true);
  check('estreita: botões na mesma linha', await ev(`(() => { const [a, b] = document.querySelectorAll('.ytk-next-actions button'); return Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 2; })()`), true);
  check('estreita: meta embaixo da aula', await ev(`document.querySelector('.ytk-today-side').getBoundingClientRect().top >= document.querySelector('.ytk-next').getBoundingClientRect().bottom - 1`), true);
  check('estreita: nada sai do bloco', await ev(`(() => { const box = document.querySelector('.ytk-today').getBoundingClientRect(); return [...document.querySelectorAll('.ytk-today *')].every((el) => { const r = el.getBoundingClientRect(); return !r.width || (r.left >= box.left - 0.5 && r.right <= box.right + 0.5); }); })()`), true);
  if (SHOT) await shot(SHOT.replace('.png', '-estreita.png'), { x: 0, y: 0, width: 420, height: 900 });
  await viewport(null);
});

// Teste do resumo da semana na página de teste (tests/harness), num Chromium separado com perfil temporário.
// O relógio da página é fixado pelo localStorage 'e2e-now' antes do content.js rodar.
// Uso: npm run e2e:semana (SHOT=arquivo.png salva a tela do resumo)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';
const at = (d, h = 10) => new Date(2026, 11, d, h, 0).getTime();
const k = (d, m = 12) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

await runHarness(async ({ eval: ev, go, check, shot, send, moduleLessons }) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const fixed = Number(localStorage.getItem('e2e-now'));
      if (!fixed) return;
      const Real = Date;
      const shift = fixed - Real.now();
      class Fixed extends Real {
        constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
        static now() { return Real.now() + shift; }
      }
      window.Date = Fixed;
    })();`
  });
  const set = (key, value) => ev(`localStorage.setItem(${JSON.stringify('ytk-mock:' + key)}, ${JSON.stringify(JSON.stringify(value))}); true`);
  const setNow = (ms) => ev(`localStorage.setItem('e2e-now', '${ms}'); true`);
  const week = () => ev(`(() => { const el = document.querySelector('.ytk-week'); return el ? el.querySelector('h2').textContent : ''; })()`);

  await go('/?seed=pack&reset=1', 2500);
  const les = await moduleLessons('ex-aprender');
  const title = await ev(`JSON.parse(localStorage.getItem('ytk-mock:modules')).find((m) => m.id === 'ex-aprender').title`);

  // semana de 7 a 13/12 com estudo, aulas e uma anotação; abre na segunda, 14/12
  await set('stats', { days: { [k(7)]: 1500, [k(9)]: 2400, [k(10)]: 600, [k(1)]: 1200 } });
  await set('p:' + les[0], { t: 100, d: 100, done: true, doneAt: at(9), at: at(9) });
  await set('p:' + les[1], { t: 100, d: 100, done: true, doneAt: at(10), at: at(10) });
  await set('n:' + les[1], { title: 'Aula dois', author: '', items: [{ id: 'n1', t: 75, text: 'Explicar em voz alta o que aprendi.', at: at(10) }] });
  await setNow(at(14));
  await go('/', 2500);
  check('segunda: resumo aparece', await week(), 'Sua semana de 7 a 13/12');
  check('resumo logo abaixo do bloco Hoje', await ev(`(() => { let el = document.querySelector('.ytk-today').nextElementSibling; if (el.classList.contains('ytk-milestone')) el = el.nextElementSibling; return el.classList.contains('ytk-week'); })()`), true);
  check('números', await ev(`[...document.querySelectorAll('.ytk-week-num')].map((n) => n.textContent)`),
    ['1 h 15 minde estudo', '3 diascom estudo', '2 aulasconcluídas', '1 anotaçãoescrita']);
  check('comparação e melhor dia', await ev(`document.querySelector('.ytk-week p').textContent`),
    '55 min a mais que na semana anterior. Seu melhor dia foi quarta, com 40 min.');
  check('módulo que mais andou', await ev(`document.querySelectorAll('.ytk-week p')[1].textContent`),
    `Módulo que mais andou: ${title}, 2 aulas concluídas (agora 2 de ${les.length}).`);
  check('anotação para relembrar', await ev(`document.querySelector('.ytk-week-note blockquote').textContent`), 'Explicar em voz alta o que aprendi.');
  check('legenda da anotação', await ev(`document.querySelector('.ytk-week-note figcaption span').textContent`), 'Uma anotação sua para relembrar: Aula dois · 1:15');
  if (SHOT) await shot(SHOT);

  // Rever no vídeo abre a aula no ponto da anotação
  await ev(`document.querySelector('.ytk-week-note button').click(); true`);
  await sleep(2500);
  check('Rever no vídeo', await ev(`location.pathname + location.search`), `/watch?v=${les[1]}&t=75s`);

  // quarta ainda aparece; quinta não
  await setNow(at(16, 22));
  await go('/', 2500);
  check('quarta: ainda aparece', await week(), 'Sua semana de 7 a 13/12');
  await setNow(at(17));
  await go('/', 2500);
  check('quinta: não aparece', await week(), '');

  // Fechar pelo teclado guarda e não volta
  await setNow(at(15));
  await go('/', 2500);
  await ev(`document.querySelector('.ytk-week-head button').focus(); true`);
  await ev(`document.querySelector('.ytk-week-head button').click(); true`);
  await sleep(800);
  check('Fechar: some', await week(), '');
  await go('/', 2500);
  check('fechado continua fechado', await week(), '');
  check('guardou a semana fechada', await ev(`JSON.parse(localStorage.getItem('ytk-mock:view')).weekSeen`), k(7));

  // na segunda seguinte, o resumo da semana nova aparece; semana parada com histórico: mensagem de recomeço
  await setNow(at(21));
  await go('/', 2500);
  check('semana parada', await week(), 'Sua semana de 14 a 20/12 ficou parada');
  check('texto de recomeço', await ev(`document.querySelector('.ytk-week p').textContent`), 'Tudo bem, acontece. Esta semana começa agora: que tal só 10 minutos hoje?');

  // quem nunca estudou antes não vê "semana parada"
  await ev(`localStorage.removeItem('ytk-mock:stats'); Object.keys(localStorage).filter((x) => /^ytk-mock:[pn]:/.test(x)).forEach((x) => localStorage.removeItem(x)); true`);
  await go('/', 2500);
  check('começando agora: sem resumo', await week(), '');
  await ev(`localStorage.removeItem('e2e-now'); true`);
});

// Teste do plano de hoje na página de teste (tests/harness), num Chromium separado com perfil temporário.
// O relógio da página é fixado pelo localStorage 'e2e-now' antes do content.js rodar.
// Uso: npm run e2e:plano (SHOT=arquivo.png salva as telas do convite, da escolha e do plano)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';
const at = (d, h = 9) => new Date(2026, 11, d, h, 0).getTime();

await runHarness(async ({ eval: ev, go, check, shot, send, toasts, mouse, key, moduleLessons }) => {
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
  const set = (k, value) => ev(`localStorage.setItem(${JSON.stringify('ytk-mock:' + k)}, ${JSON.stringify(JSON.stringify(value))}); true`);
  const get = (k) => ev(`JSON.parse(localStorage.getItem(${JSON.stringify('ytk-mock:' + k)}) || 'null')`);
  const setNow = (ms) => ev(`localStorage.setItem('e2e-now', '${ms}'); true`);
  const plan = () => get('plan');
  const card = () => ev(`(() => { const el = document.querySelector('.ytk-plan'); return el ? el.querySelector('h2').textContent : ''; })()`);
  const count = () => ev(`(document.querySelector('.ytk-plan-count') || {}).textContent || ''`);
  const names = () => ev(`[...document.querySelectorAll('.ytk-plan-item')].map((li) => (li.classList.contains('is-done') ? '✓ ' : '') + li.querySelector('.ytk-plan-name').textContent)`);
  const clickText = (sel, text) => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);
  const noNull = () => ev(`!/\\bnull\\b|undefined/.test(document.querySelector('.ytk-home').textContent)`);

  await go('/?seed=pack&reset=1', 1500);
  await setNow(at(15));
  await set('motiva', { focusSkip: 1 }); // um aviso por vez: sem o convite do foco, é a vez do plano
  await go('/', 3000);

  // convite logo abaixo do título
  check('convite aparece', await card(), 'Plano de hoje');
  check('convite no bloco Hoje, logo abaixo do título', await ev(`(() => { const t = document.querySelector('.ytk-hero').nextElementSibling; return t.classList.contains('ytk-today') && !!t.querySelector(':scope > .ytk-plan-invite'); })()`), true);
  check('sem plano guardado ainda', await plan(), null);
  if (SHOT) await shot(SHOT.replace('.png', '-convite.png'), { x: 0, y: 0, width: 1280, height: 330 });

  // escolher: começa vazio, no máximo 3
  check('Montar o plano', await clickText('.ytk-plan button', 'Montar o plano'), true);
  await sleep(500);
  check('escolha aberta', await card(), 'O que você vai estudar hoje?');
  const nOptions = await ev(`document.querySelectorAll('.ytk-plan-option input').length`);
  check('há sugestões (uma por módulo ativo, até 6)', nOptions, 6);
  check('nada escolhido', await count(), '0 de 3 escolhidas');
  check('Salvar desligado sem escolha', await ev(`[...document.querySelectorAll('.ytk-plan button')].find((b) => b.textContent === 'Salvar plano').disabled`), true);
  for (let i = 0; i < 3; i++) await mouse(`.ytk-plan-options li:nth-child(${i + 1}) input`);
  await sleep(200);
  check('3 escolhidas', await count(), '3 de 3 escolhidas');
  check('a 4ª fica travada', await ev(`document.querySelector('.ytk-plan-options li:nth-child(4) input').disabled`), true);
  const chosen = await ev(`[...document.querySelectorAll('.ytk-plan-option')].filter((l) => l.querySelector('input').checked).map((l) => l.querySelector('.ytk-plan-name').textContent)`);
  // a escolha sobrevive a um redesenho do painel (mudança vinda de outra aba)
  await ev(`document.activeElement.blur(); true`);
  await ev(`chrome.storage.local.set({ view: { collapsed: [] } }).then(() => true)`);
  await sleep(1200);
  check('escolha continua depois de redesenhar', await count(), '3 de 3 escolhidas');
  if (SHOT) await shot(SHOT.replace('.png', '-escolha.png'), { x: 0, y: 0, width: 1280, height: 760 });
  check('Salvar', await clickText('.ytk-plan button', 'Salvar plano'), true);
  await sleep(700);

  let p = await plan();
  check('plano guardado com o dia', [p.day, p.items.length, p.skipped], ['2026-12-15', 3, false]);
  check('plano no topo', await card(), 'Plano de hoje');
  check('mostra as aulas escolhidas', await names(), chosen);
  check('contagem', await count(), '0 de 3 aulas feitas');
  check('toast', /Plano de hoje salvo/.test(await toasts()), true);
  check('sem "null" no painel', await noNull(), true);

  // concluir a aula em outro lugar (progresso) risca o item
  const vids = p.items.map((x) => x.videoId);
  await set('p:' + vids[0], { t: 590, d: 600, done: true, doneAt: at(15, 10), at: at(15, 10) });
  await go('/', 2500);
  check('aula concluída fica riscada', (await names())[0], '✓ ' + chosen[0]);
  check('riscada de verdade', await ev(`getComputedStyle(document.querySelector('.ytk-plan-item.is-done .ytk-plan-name')).textDecorationLine`), 'line-through');
  check('contagem 1 de 3', await count(), '1 de 3 aulas feitas');
  if (SHOT) await shot(SHOT.replace('.png', '-andamento.png'), { x: 0, y: 0, width: 1280, height: 420 });
  check('concluída não tem Assistir', await ev(`document.querySelectorAll('.ytk-plan-item')[0].textContent.includes('Assistir')`), false);

  // marcar pelo círculo do plano, pelo teclado (o foco volta ao mesmo botão)
  await ev(`document.querySelectorAll('.ytk-plan-item .ytk-check')[1].focus(); true`);
  await key('Enter', 'Enter', { keyCode: 13, text: '\r' });
  await sleep(900);
  check('círculo conclui a aula', (await get('p:' + vids[1])).done, true);
  check('foco volta ao círculo', await ev(`document.activeElement.closest('.ytk-plan-item') && document.activeElement.closest('.ytk-plan-item').dataset.vid`), vids[1]);

  // tirar a terceira: plano cumprido
  await ev(`document.querySelectorAll('.ytk-plan-remove')[2].click(); true`);
  await sleep(800);
  check('tirar do plano', (await plan()).items.map((x) => x.videoId), vids.slice(0, 2));
  check('plano cumprido', await card(), 'Plano de hoje cumprido!');
  check('cumprido: contagem', await count(), '2 de 2 aulas feitas');
  check('cumprido: pôr mais uma', await ev(`[...document.querySelectorAll('.ytk-plan button')].some((b) => b.textContent === 'Pôr mais uma aula')`), true);
  if (SHOT) await shot(SHOT.replace('.png', '-cumprido.png'), { x: 0, y: 0, width: 1280, height: 400 });

  // na lista de aulas do módulo: pôr e tirar
  const mid = p.items[0].moduleId;
  const les = await moduleLessons(mid);
  const doneIds = await ev(`Object.keys(localStorage).filter((k) => k.startsWith('ytk-mock:p:') && JSON.parse(localStorage.getItem(k)).done).map((k) => k.slice(11))`);
  const open = les.filter((v) => !vids.includes(v) && !doneIds.includes(v));
  const free = open[0];
  await ev(`sessionStorage.setItem('ytk-open-module', ${JSON.stringify(mid)}); true`);
  await go('/', 2500);
  if (SHOT) {
    await ev(`document.querySelector('.ytk-lesson[data-vid="${free}"]').scrollIntoView({ block: 'center' }); true`);
    const box = await ev(`(() => { const r = document.querySelector('.ytk-lesson[data-vid="${free}"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0], y: box[1] });
    await sleep(300);
    await shot(SHOT.replace('.png', '-modulo.png'));
  }
  check('módulo: botão nas aulas', await ev(`!!document.querySelector('.ytk-lesson[data-vid="${free}"] .ytk-plan-toggle')`), true);
  check('módulo: aula concluída fora do plano não tem botão', await ev(`(() => { const done = [...document.querySelectorAll('.ytk-lesson.is-done')].filter((r) => !${JSON.stringify(vids)}.includes(r.dataset.vid)); return done.every((r) => !r.querySelector('.ytk-plan-toggle')); })()`), true);
  check('módulo: aula do plano marcada', await ev(`document.querySelector('.ytk-lesson[data-vid="${vids[0]}"] .ytk-plan-toggle').getAttribute('aria-pressed')`), 'true');
  await ev(`document.querySelector('.ytk-lesson[data-vid="${free}"] .ytk-plan-toggle').click(); true`);
  await sleep(800);
  check('módulo: pôr no plano', (await plan()).items.map((x) => x.videoId), [...vids.slice(0, 2), free]);
  check('módulo: não abriu a aula', await ev(`location.pathname`), '/');
  check('módulo: toast', /No plano de hoje \(3 de 3\)/.test(await toasts()), true);
  const another = open[1];
  await ev(`document.querySelector('.ytk-lesson[data-vid="${another}"] .ytk-plan-toggle').click(); true`);
  await sleep(800);
  check('módulo: plano cheio', /já tem 3 aulas/.test(await toasts()), true);
  check('módulo: cheio não muda', (await plan()).items.length, 3);
  await ev(`document.querySelector('.ytk-lesson[data-vid="${free}"] .ytk-plan-toggle').click(); true`);
  await sleep(800);
  check('módulo: tirar do plano', (await plan()).items.map((x) => x.videoId), vids.slice(0, 2));
  await ev(`document.querySelector('.ytk-lesson[data-vid="${free}"] .ytk-plan-toggle').click(); true`);
  await sleep(800);

  // Assistir abre a aula do plano
  await ev(`sessionStorage.removeItem('ytk-open-module'); true`);
  await go('/', 2500);
  check('Assistir', await clickText('.ytk-plan-item button', 'Assistir'), true);
  await sleep(2500);
  check('Assistir abre a aula', await ev(`location.pathname + location.search`), '/watch?v=' + free);

  // dia seguinte: o que ficou volta como sugestão
  await setNow(at(16));
  await go('/', 2500);
  check('dia novo: convite de novo', await card(), 'Plano de hoje');
  check('dia novo: avisa o que ficou', await ev(`document.querySelector('.ytk-plan-sub').textContent`), '1 aula ficou do último plano e aparece entre as sugestões.');
  await clickText('.ytk-plan button', 'Montar o plano');
  await sleep(500);
  check('dia novo: sobra é a primeira sugestão', await ev(`document.querySelector('.ytk-plan-option .ytk-plan-meta').textContent.endsWith('Ficou do plano de ontem')`), true);
  check('dia novo: aula concluída ontem não volta', await ev(`[...document.querySelectorAll('.ytk-plan-option')].some((l) => ${JSON.stringify(vids.slice(0, 2))}.some((v) => l.querySelector('img').src.includes(v)))`), false);
  await clickText('.ytk-plan button', 'Cancelar');
  await sleep(500);
  check('Cancelar volta ao convite', await card(), 'Plano de hoje');

  // Agora não: some até amanhã
  await clickText('.ytk-plan button', 'Agora não');
  await sleep(700);
  check('Agora não: some', await card(), '');
  check('Agora não: guardado', [(await plan()).day, (await plan()).skipped], ['2026-12-16', true]);
  await go('/', 2500);
  check('Agora não: continua fechado', await card(), '');
  await setNow(at(17));
  await go('/', 2500);
  check('Agora não: volta no outro dia', await card(), 'Plano de hoje');

  // dados estranhos não quebram o painel
  await set('plan', 'lixo');
  await go('/', 2500);
  check('plano inválido: convite', await card(), 'Plano de hoje');
  await set('plan', { day: '2026-12-17', items: [{ videoId: 'zzzzzzzzzzz', moduleId: 'nada' }] });
  await go('/', 2500);
  check('aula que saiu dos módulos: convite', await card(), 'Plano de hoje');
  check('sem "null" no painel', await noNull(), true);

  // ajuste desligado: nada de plano
  const st = (await get('settings')) || {};
  await set('settings', { ...st, todayPlan: false });
  await go('/', 2500);
  check('ajuste desligado: sem cartão', await card(), '');
  await ev(`sessionStorage.setItem('ytk-open-module', ${JSON.stringify(mid)}); true`);
  await go('/', 2500);
  check('ajuste desligado: sem botão nas aulas', await ev(`document.querySelectorAll('.ytk-plan-toggle').length`), 0);
});

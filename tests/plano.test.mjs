import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const at = (d, h = 9) => new Date(2026, 11, d, h, 0).getTime();
const NOW = at(15);
const TODAY = '2026-12-15';

// ids de vídeo válidos (11 caracteres)
const v = (n) => 'vid' + String(n).padStart(8, '0');
const mod = (id, title, n, extra = {}) => ({ id, title, lessons: Array.from({ length: n }, (_, i) => ({ videoId: v(id.charCodeAt(0) * 10 + i), title: `${title} ${i + 1}` })), ...extra });

test('cleanPlan aceita vazio e lixo, tira repetidos e corta em 3', () => {
  const { YTK } = loadShared();
  assert.deepEqual(plain(YTK.cleanPlan(undefined)), { day: '', items: [], skipped: false });
  assert.deepEqual(plain(YTK.cleanPlan('x')), { day: '', items: [], skipped: false });
  const p = YTK.cleanPlan({
    day: TODAY,
    skipped: 1,
    items: [null, { videoId: 'curto' }, { videoId: v(1), moduleId: 'a', at: 5 }, { videoId: v(1) }, { videoId: v(2), moduleId: 7 }, { videoId: v(3) }, { videoId: v(4) }]
  });
  assert.deepEqual(plain(p), {
    day: TODAY,
    skipped: true,
    items: [{ videoId: v(1), moduleId: 'a', at: 5 }, { videoId: v(2), moduleId: '', at: 0 }, { videoId: v(3), moduleId: '', at: 0 }]
  });
});

test('planToday: plano de outro dia não vale hoje', () => {
  const { YTK } = loadShared();
  const old = { day: '2026-12-14', items: [{ videoId: v(1) }], skipped: true };
  assert.deepEqual(plain(YTK.planToday(old, NOW)), { day: TODAY, items: [], skipped: false });
  assert.equal(YTK.planToday({ ...old, day: TODAY }, NOW).items.length, 1);
  // virada do dia pelo relógio local
  assert.equal(YTK.planToday({ day: TODAY, items: [{ videoId: v(1) }] }, at(16, 0)).items.length, 0);
});

test('planAdd põe até 3, sem repetir, e desfaz o "Agora não"', () => {
  const { YTK } = loadShared();
  let r = YTK.planAdd({ day: TODAY, items: [], skipped: true }, v(1), 'a', NOW);
  assert.deepEqual([r.added, r.reason, r.plan.skipped], [true, '', false]);
  assert.deepEqual(plain(r.plan.items), [{ videoId: v(1), moduleId: 'a', at: NOW }]);
  assert.equal(YTK.planAdd(r.plan, v(1), 'a', NOW).reason, 'dup');
  r = YTK.planAdd(r.plan, v(2), 'a', NOW);
  r = YTK.planAdd(r.plan, v(3), 'b', NOW);
  assert.equal(r.plan.items.length, 3);
  const full = YTK.planAdd(r.plan, v(4), 'b', NOW);
  assert.deepEqual([full.added, full.reason, full.plan.items.length], [false, 'full', 3]);
  assert.equal(YTK.planAdd(r.plan, 'xx', 'b', NOW).reason, 'invalid');
  // plano de ontem cheio não impede o de hoje
  const fresh = YTK.planAdd({ ...r.plan, day: '2026-12-14' }, v(4), 'b', NOW);
  assert.deepEqual(plain(fresh.plan.items.map((x) => x.videoId)), [v(4)]);
});

test('planRemove, planSet e planSkip', () => {
  const { YTK } = loadShared();
  const base = { day: TODAY, items: [{ videoId: v(1), moduleId: 'a', at: 1 }, { videoId: v(2), moduleId: 'a', at: 2 }] };
  assert.deepEqual(plain(YTK.planRemove(base, v(1), NOW).items.map((x) => x.videoId)), [v(2)]);
  // planSet mantém a hora de quem já estava e usa o módulo guardado se a escolha não trouxer
  const set = YTK.planSet(base, [{ videoId: v(2) }, { videoId: v(5), moduleId: 'b' }, { videoId: v(6) }, { videoId: v(7) }], NOW);
  assert.deepEqual(plain(set.items), [
    { videoId: v(2), moduleId: 'a', at: 2 },
    { videoId: v(5), moduleId: 'b', at: NOW },
    { videoId: v(6), moduleId: '', at: NOW }
  ]);
  // esvaziar o plano não marca "Agora não"
  assert.deepEqual(plain(YTK.planSet(base, [], NOW)), { day: TODAY, items: [], skipped: false });
  assert.equal(YTK.planSkip(null, NOW).skipped, true);
  assert.equal(YTK.planSkip(base, NOW).skipped, false, 'plano com aulas não é pulado');
  assert.deepEqual(plain(YTK.planSkip(null, NOW)), { day: TODAY, items: [], skipped: true });
});

test('planView risca o que foi feito e some com aula que saiu dos módulos', () => {
  const { YTK } = loadShared();
  const a = mod('a', 'Álgebra', 3);
  const b = mod('b', 'Bio', 2, { archived: true });
  const modules = [a, b];
  const raw = { day: TODAY, items: [{ videoId: a.lessons[0].videoId, moduleId: 'a' }, { videoId: v(9999), moduleId: 'a' }, { videoId: b.lessons[1].videoId, moduleId: 'zz' }] };
  const progress = { [a.lessons[0].videoId]: { done: true }, [b.lessons[1].videoId]: { t: 30, done: false } };
  const view = YTK.planView(raw, modules, progress, NOW);
  assert.deepEqual(plain(view.items.map((x) => [x.videoId, x.moduleId, x.lesson.title, x.done])), [
    [a.lessons[0].videoId, 'a', 'Álgebra 1', true],
    [b.lessons[1].videoId, 'b', 'Bio 2', false]
  ]);
  assert.deepEqual([view.done, view.total, view.complete, view.full], [1, 2, false, true]);
  assert.equal(YTK.planCountText(view), '1 de 2 aulas feitas');
  progress[b.lessons[1].videoId].done = true;
  const all = YTK.planView(raw, modules, progress, NOW);
  assert.equal(all.complete, true);
  assert.equal(YTK.planCountText(all), '2 de 2 aulas feitas');
  // plano vazio não é "cumprido"
  const none = YTK.planView(null, modules, progress, NOW);
  assert.deepEqual([none.total, none.complete, none.skipped], [0, false, false]);
  assert.equal(YTK.planCountText(none), '');
  // a mesma aula em dois módulos: fica no módulo guardado
  const c = { id: 'c', title: 'Cópia', lessons: [a.lessons[2]] };
  const twice = YTK.planView({ day: TODAY, items: [{ videoId: a.lessons[2].videoId, moduleId: 'c' }] }, [a, c], {}, NOW);
  assert.equal(twice.items[0].moduleId, 'c');
});

test('planSuggestions: sobras do plano anterior e a aula certa de cada módulo', () => {
  const { YTK } = loadShared();
  const a = mod('a', 'Álgebra', 4);
  const b = mod('b', 'Bio', 3);
  const c = mod('c', 'Cálculo', 2, { archived: true });
  const d = mod('d', 'Desenho', 2);
  const L = (m, i) => m.lessons[i].videoId;
  const progress = {
    [L(a, 0)]: { done: true, at: at(10) },
    [L(a, 1)]: { done: true, at: at(12) },      // a: parou depois da aula 2 → próxima é a 3
    [L(b, 1)]: { t: 120, d: 600, at: at(13) },  // b: mexido por último, parou no meio da aula 2
    [L(d, 0)]: { done: true, at: at(1) }
  };
  const prev = { day: '2026-12-14', items: [{ videoId: L(a, 3), moduleId: 'a' }, { videoId: L(a, 0), moduleId: 'a' }, { videoId: L(c, 0), moduleId: 'c' }] };
  const s = YTK.planSuggestions([a, b, c, d], progress, prev, NOW);
  assert.deepEqual(plain(s.map((x) => [x.videoId, x.moduleId, x.from])), [
    [L(a, 3), 'a', 'Ficou do plano de ontem'],   // aula 1 de a já feita e c arquivado ficam de fora
    [L(b, 1), 'b', 'Continuar de onde parou'],
    [L(a, 2), 'a', 'Próxima aula do módulo'],
    [L(d, 1), 'd', 'Próxima aula do módulo']
  ]);
  assert.equal(s[1].moduleTitle, 'Bio');
  assert.equal(s[1].lesson.title, 'Bio 2');

  // plano de 3 dias atrás: sobras com a data; de 8 dias atrás: não volta
  const older = YTK.planSuggestions([a], progress, { ...prev, day: '2026-12-12' }, NOW);
  assert.equal(older[0].from, 'Ficou do plano de 12/12');
  const tooOld = YTK.planSuggestions([a], progress, { ...prev, day: '2026-12-07' }, NOW);
  assert.deepEqual(plain(tooOld.map((x) => x.from)), ['Próxima aula do módulo']);
  // plano de hoje não é "sobra"
  const same = YTK.planSuggestions([a], progress, { ...prev, day: TODAY }, NOW);
  assert.deepEqual(plain(same.map((x) => x.videoId)), [L(a, 2)]);

  // módulo nunca aberto: começa pela primeira aula; módulo todo feito não sugere nada
  const e = mod('e', 'Economia', 2);
  const done = { [L(e, 0)]: { done: true, at: 1 }, [L(e, 1)]: { done: true, at: 2 } };
  assert.deepEqual(plain(YTK.planSuggestions([a], {}, null, NOW).map((x) => [x.videoId, x.from])), [[L(a, 0), 'Começar o módulo']]);
  assert.deepEqual(plain(YTK.planSuggestions([e], done, null, NOW)), []);
  // o fim do módulo dá a volta para a primeira aula não concluída
  const wrap = { [L(a, 3)]: { done: true, at: 5 }, [L(a, 0)]: { done: true, at: 1 } };
  assert.equal(YTK.planSuggestions([a], wrap, null, NOW)[0].videoId, L(a, 1));
  // limite
  assert.equal(YTK.planSuggestions([a, b, d], {}, null, NOW, 2).length, 2);
  // dados quebrados não derrubam
  assert.deepEqual(plain(YTK.planSuggestions(null, null, null, NOW)), []);
  assert.deepEqual(plain(YTK.planSuggestions([{ id: 'x' }, { id: 'y', lessons: [null, {}] }], {}, null, NOW)), []);
});

test('updatePlan grava com a trava: duas abas pondo aulas ao mesmo tempo não se perdem', async () => {
  const store = {};
  const locks = fakeLocks();
  const tab1 = loadShared({ store, navigator: { locks }, delay: 5 }).YTK;
  const tab2 = loadShared({ store, navigator: { locks }, delay: 5 }).YTK;
  const [r1, r2] = await Promise.all([
    tab1.updatePlan((p) => tab1.planAdd(p, v(1), 'a')),
    tab2.updatePlan((p) => tab2.planAdd(p, v(2), 'a'))
  ]);
  assert.equal(r1.added && r2.added, true);
  assert.deepEqual(plain((await tab1.getPlan()).items.map((x) => x.videoId)), [v(1), v(2)]);
  // função que devolve o plano direto também grava
  await tab1.updatePlan((p) => tab1.planRemove(p, v(1)));
  assert.deepEqual(plain((await tab2.getPlan()).items.map((x) => x.videoId)), [v(2)]);
});

test('ajuste do plano de hoje existe e vem ligado', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.DEFAULT_SETTINGS.todayPlan, true);
  assert.ok(YTK.SETTINGS_META.some((m) => m.key === 'todayPlan'));
});

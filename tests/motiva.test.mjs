// Foco atual, motivo, conquistas, avisos, busca e escolha das trilhas (lógica pura de src/shared.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const { YTK } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));
const DAY = 86400000;
const NOW = new Date(2026, 5, 17, 15).getTime(); // quarta-feira
const ago = (d) => NOW - d * DAY;
const dayKey = (d) => YTK.todayKey(new Date(2026, 5, 17 - d, 12));
const mod = (id, n, extra = {}) => ({
  id, title: 'Módulo ' + id,
  lessons: Array.from({ length: n }, (_, i) => ({ videoId: `${id}-${i}`, title: `Aula ${i + 1} de ${id}`, d: 600 })),
  ...extra
});
const done = (m, n, at = NOW) => Object.fromEntries(m.lessons.slice(0, n).map((l, i) => [l.videoId, { t: 600, d: 600, done: true, doneAt: at - (n - i) * 1000, at: at - (n - i) * 1000 }]));

test('cleanMotiva aceita lixo e limita o foco a 3', () => {
  const empty = { focus: [], focusSkip: 0, why: {}, done: null, wins: null };
  for (const bad of [undefined, null, 'x', [], 5, { focus: 'a', why: [], done: 3, wins: [] }]) assert.deepEqual(plain(YTK.cleanMotiva(bad)), empty);
  assert.deepEqual(plain(YTK.setFocusModules(null, ['a', 'b', 'a', 'c', 'd']).focus), ['a', 'b', 'c']);
});

test('focusModules mantém a ordem e ignora excluídos e arquivados', () => {
  const mods = [mod('a', 2), mod('b', 2, { archived: true }), mod('c', 2)];
  assert.deepEqual(plain(YTK.focusModules({ focus: ['c', 'x', 'b'] }, mods).map((m) => m.id)), ['c']);
  assert.deepEqual(plain(YTK.focusModules({ focus: ['c', 'a'] }, mods).map((m) => m.id)), ['c', 'a']);
});

test('motivo: uma linha curta, e vazio apaga', () => {
  let m = YTK.setModuleWhy(null, 'a', '  passar\n na  prova ');
  assert.equal(m.why.a, 'passar na prova');
  assert.equal(YTK.setModuleWhy(m, 'a', 'x'.repeat(500)).why.a.length, YTK.WHY_MAX);
  m = YTK.setModuleWhy(m, 'a', '   ');
  assert.deepEqual(plain(m.why), {});
});

test('sugestões de foco: o que já começou e não acabou, o mais recente primeiro', () => {
  const a = mod('a', 3), b = mod('b', 3), c = mod('c', 3), d = mod('d', 3);
  const prog = { ...done(a, 1, ago(5)), ...done(b, 3, ago(1)), ...done(c, 1, ago(2)) };
  assert.deepEqual(plain(YTK.focusSuggestions([a, b, c, d], prog).map((x) => x.m.id)), ['c', 'a']);
});

test('próxima aula e plano dão preferência ao foco', () => {
  const a = mod('a', 3), b = mod('b', 3);
  const prog = done(a, 1, ago(1));
  assert.equal(YTK.nextLesson([a, b], prog).m.id, 'a');
  const inFocus = YTK.nextLesson([a, b], prog, ['b']);
  assert.equal(inFocus.l.videoId, 'b-0');
  assert.equal(inFocus.label, 'Próxima aula', 'já estudou antes: não é "Comece por aqui"');
  assert.equal(YTK.nextLesson([a, b], {}, ['b']).label, 'Comece por aqui');
  // foco concluído: volta para o resto
  assert.equal(YTK.nextLesson([a, b], { ...prog, ...done(b, 3) }, ['b']).m.id, 'a');
  assert.equal(YTK.nextLesson([a, b], prog, ['sumiu']).m.id, 'a');
  assert.equal(YTK.nextLesson([], {}, ['b']), null);
  const first = (focus) => YTK.planSuggestions([a, b], prog, null, NOW, 6, focus)[0].videoId;
  assert.equal(first([]), 'a-1');
  assert.equal(first(['b']), 'b-0');
});

test('moduleLeft e o texto contam só o que falta de verdade', () => {
  const m = mod('a', 4);
  const prog = { ...done(m, 1), 'a-1': { t: 300, d: 600, done: false } };
  const st = YTK.moduleLeft(m, prog);
  assert.deepEqual(plain(st), { done: 1, total: 4, left: 3, seconds: 1500, exact: true, pct: 25 });
  assert.equal(YTK.moduleLeftText(st), 'Faltam 3 aulas, 25 min de vídeo');
  // uma aula sem duração conhecida: não inventa o tempo
  const n = { ...m, lessons: [...m.lessons, { videoId: 'z', title: 'z' }] };
  assert.equal(YTK.moduleLeftText(YTK.moduleLeft(n, prog)), 'Faltam 4 aulas');
  assert.equal(YTK.moduleLeftText(YTK.moduleLeft(m, done(m, 3))), 'Falta 1 aula, 10 min de vídeo');
  assert.equal(YTK.moduleLeftText(YTK.moduleLeft(m, done(m, 4))), 'Todas as aulas concluídas');
  assert.equal(YTK.moduleLeftText(YTK.moduleLeft({ lessons: [] }, {})), '');
});

test('duração da próxima aula em texto', () => {
  const l = { videoId: 'x', d: 600 };
  assert.equal(YTK.lessonTimeText(l, null), '10 min');
  assert.equal(YTK.lessonTimeText(l, { t: 240, d: 600 }), 'faltam 6 min');
  assert.equal(YTK.lessonTimeText(l, { t: 540, d: 600 }), 'falta 1 min');
  assert.equal(YTK.lessonTimeText(l, { t: 590, d: 600 }), 'falta menos de 1 min');
  assert.equal(YTK.lessonTimeText({ videoId: 'x' }, null), '');
});

test('dia parado: nada hoje nem ontem', () => {
  assert.equal(YTK.quietDay({}, NOW), true);
  assert.equal(YTK.quietDay({ [dayKey(2)]: 900 }, NOW), true);
  assert.equal(YTK.quietDay({ [dayKey(1)]: 900 }, NOW), false);
  assert.equal(YTK.quietDay({ [dayKey(0)]: 60 }, NOW), false);
  assert.equal(YTK.quietDay({ [dayKey(0)]: 20 }, NOW), true, 'menos de 1 minuto não conta');
});

test('linha da semana soma de segunda até hoje', () => {
  assert.equal(YTK.weekSoFarText({ [dayKey(0)]: 1200, [dayKey(2)]: 600, [dayKey(3)]: 9000 }, NOW), 'Nesta semana: 30 min de estudo em 2 dias.');
  assert.equal(YTK.weekSoFarText({}, NOW), 'Uma aula já é um bom começo.');
});

test('conquistas: de 10 a 14, nenhuma sem dados, com textos do que falta', () => {
  const list = YTK.achievements({}, NOW);
  assert.ok(list.length >= 10 && list.length <= 14);
  assert.equal(list.some((x) => x.earned), false);
  assert.equal(list.every((x) => x.title && x.desc && x.left), true);
  assert.equal(new Set(list.map((x) => x.id)).size, list.length);
});

const get = (list, id) => list.find((x) => x.id === id);

test('conquistas de módulo: data da aula que completou a parte, e quanto falta', () => {
  const m = mod('a', 8);
  const prog = done(m, 4, ago(3));
  const list = YTK.achievements({ modules: [m], progress: prog }, NOW);
  assert.equal(get(list, 'aula-1').on, dayKey(3));
  assert.equal(get(list, 'modulo-25').on, dayKey(3));
  assert.equal(get(list, 'modulo-50').earned, true);
  assert.deepEqual([get(list, 'modulo-75').earned, get(list, 'modulo-75').left], [false, 'faltam 2 aulas em Módulo a']);
  // progresso antigo, sem doneAt: conquista sem data inventada
  const old = YTK.achievements({ modules: [m], progress: Object.fromEntries(Object.keys(prog).map((k) => [k, { done: true }])) }, NOW);
  assert.deepEqual([get(old, 'modulo-50').earned, get(old, 'modulo-50').on, get(old, 'aula-1').on], [true, '', '']);
  // módulo de 1 ou 2 aulas não dá "módulo completo"
  const tiny = mod('t', 2);
  assert.equal(get(YTK.achievements({ modules: [tiny], progress: done(tiny, 2) }, NOW), 'modulo-100').earned, false);
});

test('conquistas de horas: o dia em que a soma passou, e quanto falta', () => {
  const days = { [dayKey(9)]: 3000, [dayKey(8)]: 1200, [dayKey(1)]: 6000 };
  const list = YTK.achievements({ stats: { days } }, NOW);
  assert.deepEqual([get(list, 'horas-1').earned, get(list, 'horas-1').on], [true, dayKey(8)]);
  assert.equal(get(list, 'horas-5').left, 'faltam 2 h 10 min');
});

test('voltar depois de uma pausa de uma semana', () => {
  const back = (days) => get(YTK.achievements({ stats: { days } }, NOW), 'volta');
  assert.equal(back({ [dayKey(8)]: 600, [dayKey(1)]: 600 }).earned, false, '6 dias parados');
  const x = back({ [dayKey(9)]: 600, [dayKey(1)]: 600 });
  assert.deepEqual([x.earned, x.on, x.desc], [true, dayKey(1), 'Você retomou depois de 7 dias de pausa.']);
});

test('dados antigos: tudo entra como visto, sem enxurrada de comemorações', () => {
  const m = mod('a', 4), b = mod('b', 4);
  const data = { modules: [m, b], progress: done(m, 4, ago(20)), stats: { days: { [dayKey(30)]: 40000 } } };
  const r = YTK.motivaSync(undefined, data, NOW);
  assert.equal(r.changed, true);
  assert.equal(Object.values(r.motiva.wins).every((w) => w.at === 0), true);
  assert.deepEqual(plain(r.motiva.done), ['a']);
  assert.equal(YTK.achievementsView(data, r.motiva.wins, NOW).fresh, null);
  assert.equal(YTK.moduleToCelebrate(data.modules, data.progress, r.motiva), null);
  assert.equal(YTK.motivaSync(r.motiva, data, NOW).changed, false, 'segunda vez não grava');
  assert.equal(YTK.moduleToCelebrate(data.modules, data.progress, undefined), null, 'antes da linha de base não comemora');
});

test('conquista nova: aparece uma, a maior das que vieram juntas, por 2 dias', () => {
  const m = mod('a', 4);
  const before = YTK.motivaSync(undefined, { modules: [m], progress: {} }, ago(1)).motiva;
  const data = { modules: [m], progress: done(m, 4) };
  const after = YTK.motivaSync(before, data, NOW).motiva;
  assert.equal(YTK.achievementsView(data, after.wins, NOW).fresh.id, 'modulo-100');
  assert.equal(YTK.achievementsView(data, after.wins, NOW + 3 * DAY).fresh, null);
  // módulo a comemorar, uma vez só
  assert.equal(YTK.moduleToCelebrate(data.modules, data.progress, after).m.id, 'a');
  assert.equal(YTK.moduleToCelebrate(data.modules, data.progress, YTK.markCelebrated(after, ['a'])), null);
});

test('conquista marcada sem querer sai; a confirmada fica mesmo se o módulo crescer', () => {
  const m = mod('a', 4);
  const base = YTK.motivaSync(undefined, { modules: [m], progress: {} }, ago(5)).motiva;
  const got = YTK.motivaSync(base, { modules: [m], progress: done(m, 4) }, ago(3)).motiva;
  const undone = { modules: [m], progress: {} };
  assert.deepEqual(plain(YTK.motivaSync(got, undone, ago(3) + 60000).motiva.wins), {}, 'desmarcou na hora');
  const bigger = { modules: [mod('a', 40)], progress: done(m, 4, ago(3)) };
  const kept = YTK.motivaSync(got, bigger, NOW).motiva;
  assert.equal(!!kept.wins['modulo-100'], true);
  assert.equal(get(YTK.achievementsView(bigger, kept.wins, NOW).items, 'modulo-100').earned, true);
});

test('a próxima conquista é a mais perto, e a pausa nunca é meta', () => {
  const m = mod('a', 10);
  const v = YTK.achievementsView({ modules: [m], progress: done(m, 2) }, {}, NOW);
  assert.equal(v.next.id, 'modulo-25');
  assert.equal(v.next.left, 'falta 1 aula em Módulo a');
  const all = Object.fromEntries(v.items.filter((x) => x.id !== 'volta').map((x) => [x.id, { at: 0, on: '' }]));
  assert.equal(YTK.achievementsView({}, all, NOW).next, null);
});

test('data da conquista em texto', () => {
  assert.deepEqual([dayKey(0), dayKey(1), 'x', ''].map((d) => YTK.winDateText(d, NOW)), ['hoje', 'ontem', '', '']);
  assert.match(YTK.winDateText('2026-04-04', NOW), /^4 de abr$/);
});

test('história do módulo concluído só mostra o que é sabido', () => {
  const m = mod('a', 3);
  const prog = done(m, 3);
  prog['a-0'].doneAt = ago(8);
  const notes = { 'a-1': { items: [{ text: 'x' }] } };
  assert.equal(YTK.moduleStoryText(YTK.moduleStory(m, { progress: prog, notes })), '3 aulas · 30 min de vídeo · 1 anotação sua · em 9 dias');
  delete prog['a-0'].doneAt;
  assert.equal(YTK.moduleStoryText(YTK.moduleStory(m, { progress: prog })), '3 aulas · 30 min de vídeo');
});

test('um aviso por vez, na ordem de prioridade', () => {
  const due = { plano: 'd', foco: 'sim', backup: 'b', semana: 's', marco: 'm', modulo: 'x' };
  for (const k of ['modulo', 'marco', 'semana', 'backup', 'foco', 'plano']) {
    assert.equal(YTK.pickNotice(due), k);
    due[k] = '';
  }
  assert.equal(YTK.pickNotice(due), '');
  // fechou um: os que já esperavam ficam para a próxima visita, mas um novo aparece
  const waiting = { semana: 's', foco: 'sim' };
  const quiet = YTK.noticeKeys(waiting);
  assert.equal(YTK.pickNotice(waiting, quiet), '');
  assert.equal(YTK.pickNotice({ ...waiting, modulo: 'x' }, quiet), 'modulo');
});

test('busca: sem acento, no título e na tradução, em módulos e aulas', () => {
  const m = mod('a', 1, { title: 'Lógica de programação' });
  const b = { id: 'b', title: 'Filosofia', lessons: [
    { videoId: '1', title: 'Cosmological Arguments' },
    { videoId: '2', title: 'How to Learn', titlePt: 'Como aprender lógica' },
    { videoId: '3', title: 'Logica formal' }
  ] };
  const ix = YTK.buildSearchIndex([m, b]);
  const r = YTK.searchLibrary(ix, ' LOGICA ');
  assert.deepEqual(plain(r.modules.map((x) => x.m.id)), ['a']);
  assert.deepEqual(plain(r.lessons.map((x) => x.l.videoId)), ['3', '2', '1'], 'começo do título, começo de palavra, meio');
  assert.equal(YTK.searchLibrary(ix, 'aprender como').lessons.length, 1, 'todas as palavras, em qualquer ordem');
  assert.deepEqual(plain(YTK.searchLibrary(ix, '  ')), { modules: [], lessons: [], totalModules: 0, totalLessons: 0 });
  assert.equal(YTK.searchLibrary(ix, 'nada disso').totalLessons, 0);
});

test('busca em 700 aulas é instantânea', () => {
  const ix = YTK.buildSearchIndex(Array.from({ length: 36 }, (_, i) => mod('m' + i, 20)));
  const t = performance.now();
  for (const q of ['a', 'au', 'aula', 'aula 1', 'aula 12', 'aula 12 de m3']) YTK.searchLibrary(ix, q);
  assert.ok(performance.now() - t < 200, 'seis letras em menos de 200 ms');
  const r = YTK.searchLibrary(ix, 'aula');
  assert.deepEqual([r.lessons.length, r.totalLessons], [8, 720]);
});

test('a tecla "/" só vale no painel e fora de campos', () => {
  const on = { panel: true, busy: false };
  assert.equal(YTK.searchKey({ key: '/' }, on), true);
  assert.equal(YTK.searchKey({ key: '/', ctrlKey: true, altKey: true, altGraph: true }, on), true, 'AltGr');
  assert.equal(YTK.searchKey({ key: '/' }, { panel: false }), false, 'fora do painel é do YouTube');
  assert.equal(YTK.searchKey({ key: '/' }, { panel: true, busy: true }), false);
  for (const ev of [{ key: 'a' }, { key: '/', editable: true }, { key: '/', ctrlKey: true }, { key: '/', metaKey: true }, { key: '/', isComposing: true }]) {
    assert.equal(YTK.searchKey(ev, on), false, JSON.stringify(ev));
  }
});

test('boas-vindas só sem nenhum dado', () => {
  for (const all of [{}, null, { settings: { dailyGoal: 30 } }, { modules: [] }, { packChoice: { pending: true } }]) assert.equal(YTK.needsWelcome(all), true, JSON.stringify(all));
  for (const all of [
    { modules: [mod('a', 1)] },
    { packState: { a: 'h' } }, // excluiu tudo: é escolha dele
    { packChoice: { tracks: [] } },
    { stats: { days: { '2026-01-01': 5 } } },
    { 'p:abc': { t: 1 } },
    { 'n:abc': { items: [] } }
  ]) assert.equal(YTK.needsWelcome(all), false, JSON.stringify(all));
});

test('packMode: trilha nova só por escolha, também para quem já usava', () => {
  assert.deepEqual(plain(YTK.packMode({ modules: [mod('a', 1)] })), []);
  assert.deepEqual(plain(YTK.packMode({ packState: { a: 'h' } })), []);
  assert.equal(YTK.packMode({}), 'wait');
  assert.equal(YTK.packMode({ modules: [mod('a', 1)], packChoice: { pending: true } }), 'wait');
  // backup de quem já usava, restaurado numa instalação nova
  assert.deepEqual(plain(YTK.packMode({ modules: [mod('a', 1)], packState: { a: 'h' }, packChoice: { pending: true } })), []);
  assert.deepEqual(plain(YTK.packMode({ packChoice: { tracks: ['X', 3] } })), ['X']);
});

test('entrou sem trilhas: um pacote posto depois na pasta não entra sozinho', () => {
  const all = { packChoice: { tracks: [], at: 1 } };
  assert.equal(YTK.needsWelcome(all), false);
  assert.deepEqual(plain(YTK.packMode(all)), []);
  const r = YTK.syncPackModules([], [mod('pk', 2, { track: 'Nova' })], {}, NOW, YTK.packMode(all));
  assert.equal(r.modules.length, 0);
});

test('adicionar trilha traz até o módulo excluído, e não mexe nos seus', () => {
  const pack = [mod('a', 1, { track: 'X' }), mod('b', 1, { track: 'X' }), mod('c', 1, { track: 'Y' })];
  const mine = [{ ...pack[0], title: 'Renomeado por mim' }];
  const r = YTK.addPackTracks(mine, pack, { a: 'h', b: 'h' }, ['X']);
  assert.deepEqual(plain(r.modules.map((m) => m.title)), ['Renomeado por mim', 'Módulo b']);
  assert.equal(r.added, 1);
  assert.equal('c' in r.state, true, 'a trilha não pedida fica registrada e não volta sozinha');
  assert.equal(YTK.syncPackModules(r.modules, pack, r.state, NOW, ['X']).added, 0);
});

test('updateMotiva: duas abas gravando juntas não se atropelam', async () => {
  const store = {};
  const navigator = { locks: fakeLocks() };
  const a = loadShared({ store, navigator, delay: 5 }).YTK;
  const b = loadShared({ store, navigator, delay: 5 }).YTK;
  await Promise.all([
    a.updateMotiva((m) => a.setFocusModules(m, ['x'])),
    b.updateMotiva((m) => b.setModuleWhy(m, 'x', 'porque sim'))
  ]);
  assert.deepEqual(plain(store.motiva.focus), ['x']);
  assert.deepEqual(plain(store.motiva.why), { x: 'porque sim' });
});

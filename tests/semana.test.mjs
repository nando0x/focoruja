import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const at = (d, h = 10, m = 12) => new Date(2026, m - 1, d, h, 0).getTime();
const k = (d, m = 12) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// Segunda, 14/12/2026: a semana passada é de 7 a 13/12; a anterior, de 30/11 a 6/12.
const MON = at(14);

const modules = [
  { id: 'a', title: 'Aprender a aprender', lessons: [{ videoId: 'AAAAAAAAAA1' }, { videoId: 'AAAAAAAAAA2' }, { videoId: 'AAAAAAAAAA3' }] },
  { id: 'b', title: 'Matemática básica', lessons: [{ videoId: 'BBBBBBBBBB1' }, { videoId: 'BBBBBBBBBB2' }] },
  { id: 'x', title: 'Arquivado', archived: true, lessons: [{ videoId: 'BBBBBBBBBB1' }] }
];

test('weekBounds: segunda a domingo da semana passada, pelo calendário local', () => {
  const { YTK } = loadShared();
  for (const now of [at(14), at(16), at(20, 23)]) {
    const w = plain(YTK.weekBounds(now));
    assert.equal(w.key, k(7));
    assert.deepEqual(w.days, [7, 8, 9, 10, 11, 12, 13].map((d) => k(d)));
    assert.equal(w.label, '7 a 13/12');
    assert.equal(w.end - w.start >= 7 * 24 * 3600000 - 3600000, true);
  }
  // domingo ainda é da semana atual
  assert.equal(YTK.weekBounds(at(13)).key, k(30, 11));
  // semana que cruza o mês e a virada do ano
  assert.equal(YTK.weekBounds(at(7)).label, '30/11 a 6/12');
  assert.equal(YTK.weekBounds(new Date(2027, 0, 4, 9).getTime()).label, '28/12 a 3/1');
  assert.equal(YTK.weekBounds(at(14), 2).key, k(30, 11));
});

test('weekSummary: minutos, dias, melhor dia, aulas, módulo que mais andou e anotação', () => {
  const { YTK } = loadShared();
  const data = {
    modules,
    stats: { days: { [k(7)]: 1200, [k(9)]: 1800, [k(13)]: 30, [k(14)]: 999, [k(1)]: 600 } },
    progress: {
      AAAAAAAAAA1: { done: true, doneAt: at(8) },
      AAAAAAAAAA2: { done: true, doneAt: at(9) },
      AAAAAAAAAA3: { done: true, doneAt: at(2) }, // semana anterior
      BBBBBBBBBB1: { done: true, doneAt: at(13, 23) },
      BBBBBBBBBB2: { done: false, doneAt: at(10) }, // desmarcada
      CCCCCCCCCC1: { done: true, doneAt: at(10) } // fora dos módulos: conta como aula
    },
    notes: {
      AAAAAAAAAA1: { title: 'Aula 1', items: [{ id: 'n1', t: 75, text: '  Revisar espaçado  ', at: at(8) }, { id: 'n0', t: 5, text: 'antiga', at: at(1) }] },
      BBBBBBBBBB1: { title: 'Frações', items: [{ id: 'n2', t: 10, text: 'Somar frações', at: at(12) }, { id: 'n3', t: 0, text: '   ', at: at(12) }] }
    }
  };
  const s = plain(YTK.weekSummary(data, MON));
  assert.equal(s.key, k(7));
  assert.equal(s.seconds, 3030);
  assert.equal(s.activeDays, 2); // 30 s no domingo não conta como dia
  assert.deepEqual(s.best, { key: k(9), seconds: 1800, weekday: 'quarta' });
  assert.equal(s.prevSeconds, 600);
  assert.equal(s.lessons, 4);
  assert.deepEqual(s.top, { id: 'a', title: 'Aprender a aprender', count: 2, done: 3, total: 3 });
  assert.equal(s.notes, 2);
  assert.ok(['Revisar espaçado', 'Somar frações'].includes(s.note.text));
  assert.equal(s.empty, false);
  assert.equal(s.before, true);
  // a mesma anotação a semana toda
  assert.deepEqual(plain(YTK.weekSummary(data, at(16))).note, s.note);
});

test('empate no módulo fica com o primeiro da lista; arquivado não conta', () => {
  const { YTK } = loadShared();
  const data = { modules, stats: { days: {} }, progress: { AAAAAAAAAA1: { done: true, doneAt: at(8) }, BBBBBBBBBB1: { done: true, doneAt: at(8) } }, notes: {} };
  assert.equal(YTK.weekSummary(data, MON).top.id, 'a');
  const onlyB = { ...data, progress: { BBBBBBBBBB1: { done: true, doneAt: at(8) } } };
  assert.equal(YTK.weekSummary(onlyB, MON).top.id, 'b');
});

test('dados antigos ou vazios não quebram', () => {
  const { YTK } = loadShared();
  const s = plain(YTK.weekSummary({}, MON));
  assert.equal(s.seconds, 0);
  assert.equal(s.lessons, 0);
  assert.equal(s.top, null);
  assert.equal(s.note, null);
  assert.equal(s.empty, true);
  assert.equal(s.before, false);
  const odd = YTK.weekSummary({ modules: [{ id: 'z' }], stats: { days: { [k(8)]: 'x' } }, progress: { A: null, B: { done: true } }, notes: { A: null, B: { items: [null, { text: 5 }] } } }, MON);
  assert.equal(odd.empty, true);
});

test('weekSummaryDue: de segunda a quarta, até fechar; semana parada só para quem já estudou', () => {
  const { YTK } = loadShared();
  const busy = YTK.weekSummary({ stats: { days: { [k(8)]: 600 } } }, MON);
  assert.equal(YTK.weekSummaryDue(busy, '', at(14)), true);
  assert.equal(YTK.weekSummaryDue(busy, '', at(16, 23)), true);
  assert.equal(YTK.weekSummaryDue(busy, '', at(17)), false); // quinta
  assert.equal(YTK.weekSummaryDue(busy, '', at(20)), false); // domingo
  assert.equal(YTK.weekSummaryDue(busy, k(7), at(14)), false); // já fechado
  assert.equal(YTK.weekSummaryDue(busy, k(30, 11), at(14)), true); // fechou o da semana anterior
  const idle = YTK.weekSummary({ stats: { days: { [k(1)]: 600 } } }, MON);
  assert.equal(idle.empty, true);
  assert.equal(YTK.weekSummaryDue(idle, '', at(14)), true);
  const newcomer = YTK.weekSummary({ stats: { days: { [k(14)]: 600 } } }, MON);
  assert.equal(YTK.weekSummaryDue(newcomer, '', at(14)), false);
  assert.equal(YTK.weekSummaryDue(null, '', at(14)), false);
});

test('weekCompareText sempre incentiva', () => {
  const { YTK } = loadShared();
  const t = (seconds, prevSeconds) => YTK.weekCompareText({ seconds, prevSeconds });
  assert.equal(t(0, 600), '');
  assert.equal(t(3600, 0), 'Mais que na semana anterior, que ficou parada.');
  assert.equal(t(3600, 1800), '30 min a mais que na semana anterior.');
  assert.equal(t(1800, 3600), 'Na semana anterior foram 1 h 00 min. Toda semana conta.');
  assert.equal(t(1800, 1790), 'Quase igual à semana anterior: constância é isso.');
});

test('view guarda o resumo já fechado', async () => {
  const { YTK } = loadShared({ store: { view: { milestone: '2026-12-14:7' } } });
  assert.equal((await YTK.getView()).weekSeen, '');
  await YTK.setView({ weekSeen: k(7) });
  const v = await YTK.getView();
  assert.equal(v.weekSeen, k(7));
  assert.equal(v.milestone, '2026-12-14:7');
});

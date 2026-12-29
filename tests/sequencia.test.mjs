import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
// Terça, 15/12/2026, 10h no horário local.
const NOW = new Date(2026, 11, 15, 10, 0).getTime();
const ago = (n) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// dias estudados (em dias antes de hoje), 10 min cada
const study = (...offsets) => Object.fromEntries(offsets.map((o) => [ago(o), 600]));
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test('sem estudo: sequência zero, sem folga nem nota', () => {
  const { YTK } = loadShared();
  const info = plain(YTK.streakInfo({}, NOW));
  assert.equal(info.count, 0);
  assert.equal(info.todayDone, false);
  assert.deepEqual(info.restDays, []);
  assert.equal(info.restLeft, false);
  assert.equal(YTK.streakNote(info), '');
  assert.equal(YTK.streakInfo(undefined, NOW).count, 0);
});

test('dias seguidos contam, e hoje sem estudo ainda não quebra', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.streakInfo(study(0, 1, 2), NOW).count, 3);
  const yesterday = YTK.streakInfo(study(1, 2), NOW);
  assert.equal(yesterday.count, 2);
  assert.equal(yesterday.todayDone, false);
  assert.equal(yesterday.restLeft, true);
  assert.equal(YTK.streakNote(yesterday), '1 folga disponível');
  // menos de 1 min não conta como dia de estudo
  assert.equal(YTK.streakInfo({ [ago(0)]: 59, [ago(1)]: 600 }, NOW).count, 1);
});

test('um dia sem estudo no meio vira folga e não quebra; folga não soma dia', () => {
  const { YTK } = loadShared();
  const info = plain(YTK.streakInfo(study(0, 1, 2, 4, 5), NOW));
  assert.equal(info.count, 5);
  assert.deepEqual(info.restDays, [ago(3)]);
  // a folga foi há 3 dias: a próxima só daqui a 4
  assert.equal(info.restLeft, false);
  assert.equal(info.restIn, 4);
  assert.equal(YTK.streakNote(info), 'folga liberada em 4 dias');
});

test('dois dias seguidos sem estudo quebram', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.streakInfo(study(0, 1, 4, 5, 6), NOW).count, 2);
  // hoje sem estudo e anteontem também: ontem estudou, então a sequência é só ontem
  assert.equal(YTK.streakInfo(study(1, 3, 4), NOW).count, 3); // anteontem é folga
  assert.equal(YTK.streakInfo(study(3, 4), NOW).count, 0); // ontem e anteontem vazios
});

test('uma folga a cada 7 dias: duas folgas a menos de 7 dias quebram', () => {
  const { YTK } = loadShared();
  // faltas há 8 e há 2 dias (6 de distância): a de há 8 é folga, a de há 2 não tem direito e zera
  const close = plain(YTK.streakInfo(study(0, 1, 3, 4, 5, 6, 7, 9, 10), NOW));
  assert.equal(close.count, 2);
  assert.deepEqual(close.restDays, []);
  assert.equal(close.restLeft, true);
  // folgas há 2 e há 9 dias (7 de distância): as duas valem
  const far = plain(YTK.streakInfo(study(0, 1, 3, 4, 5, 6, 7, 8, 10, 11), NOW));
  assert.equal(far.count, 10);
  assert.deepEqual(far.restDays, [ago(2), ago(9)]);
});

test('dia vazio antes do começo não é folga', () => {
  const { YTK } = loadShared();
  const info = plain(YTK.streakInfo(study(0, 1), NOW));
  assert.deepEqual(info.restDays, []);
  assert.equal(info.restLeft, true);
});

test('ontem foi a folga: estudar hoje mantém, a nota avisa', () => {
  const { YTK } = loadShared();
  const info = plain(YTK.streakInfo(study(2, 3, 4), NOW));
  assert.equal(info.count, 3);
  assert.equal(info.restYesterday, true);
  assert.equal(info.restLeft, false);
  assert.equal(YTK.streakNote(info), 'ontem foi a folga: estude hoje');
  // estudou hoje: a folga de ontem fica no meio, e a próxima é daqui a 6 dias
  const after = plain(YTK.streakInfo(study(0, 2, 3, 4), NOW));
  assert.equal(after.count, 4);
  assert.equal(after.restYesterday, false);
  assert.equal(after.restIn, 6);
  assert.equal(YTK.streakNote(after), 'folga liberada em 6 dias');
});

test('folga liberada amanhã e liberada hoje', () => {
  const { YTK } = loadShared();
  // estudou hoje, folga há 6 dias: amanhã já pode folgar
  const a = YTK.streakInfo(study(0, ...range(1, 5), ...range(7, 9)), NOW);
  assert.equal(a.restLeft, true);
  // não estudou hoje, folga há 6 dias: hoje ainda não pode, amanhã pode
  const b = YTK.streakInfo(study(...range(1, 5), ...range(7, 9)), NOW);
  assert.equal(b.restLeft, false);
  assert.equal(YTK.streakNote(b), 'folga liberada amanhã');
  // não estudou hoje, folga há 7 dias: hoje pode
  const c = YTK.streakInfo(study(...range(1, 6), ...range(8, 9)), NOW);
  assert.equal(c.restLeft, true);
});

test('sequência longa com uma folga por semana', () => {
  const { YTK } = loadShared();
  // 15 semanas: estuda 6 dias e folga 1
  const offsets = range(0, 104).filter((o) => o % 7 !== 3);
  const info = YTK.streakInfo(study(...offsets), NOW);
  assert.equal(info.count, offsets.length);
  assert.equal(info.restDays.length, 15);
});

test('marcos de 3, 7, 30, 100 e depois a cada 100', () => {
  const { YTK } = loadShared();
  assert.deepEqual([1, 2, 3, 4, 7, 8, 30, 50, 100, 150, 200, 300].map(YTK.streakMilestone), [0, 0, 3, 0, 7, 0, 30, 0, 100, 0, 200, 300]);
  for (const m of [3, 7, 30, 100, 200]) assert.match(YTK.milestoneText(m), /\.$/);
  assert.match(YTK.milestoneText(7), /semana/);
  assert.match(YTK.milestoneText(200), /^200 dias/);
});

test('view guarda o marco já celebrado e dados antigos continuam valendo', async () => {
  const { YTK, store } = loadShared({ store: { view: { collapsed: ['x'], calendarOpen: false } } });
  const v = await YTK.getView();
  assert.equal(v.milestone, '');
  assert.equal(v.calendarOpen, false);
  await YTK.setView({ milestone: '2026-12-15:7' });
  assert.equal((await YTK.getView()).milestone, '2026-12-15:7');
  assert.deepEqual(plain(store.view.collapsed), ['x']);
});

test('avançando os dias: a folga antiga vale e uma falta nova sem direito zera (não troca de folga)', () => {
  const { YTK } = loadShared();
  const at = (d, h = 10) => new Date(2026, 11, d, h, 0).getTime();
  const k = (d) => `2026-12-${String(d).padStart(2, '0')}`;
  const days = { [k(1)]: 60, [k(3)]: 60, [k(4)]: 60 }; // folga em 02/12
  const d4 = plain(YTK.streakInfo(days, at(4)));
  assert.equal(d4.count, 3);
  assert.deepEqual(d4.restDays, [k(2)]);
  assert.equal(YTK.streakMilestone(d4.count), 3);
  // dia 05, sem estudar ainda: a folga só volta daqui a 4 dias
  const d5 = plain(YTK.streakInfo(days, at(5)));
  assert.equal(d5.count, 3);
  assert.equal(YTK.streakNote(d5), 'folga liberada em 4 dias');
  // dia 06 sem ter estudado no 05: zerou, e a nota não promete nada
  const d6 = plain(YTK.streakInfo(days, at(6)));
  assert.equal(d6.count, 0);
  assert.equal(YTK.streakNote(d6), '');
  // estudou no 06: recomeça em 1 e não comemora 3 de novo
  const d6s = plain(YTK.streakInfo({ ...days, [k(6)]: 60 }, at(6)));
  assert.equal(d6s.count, 1);
  assert.deepEqual(d6s.restDays, []);
  assert.equal(YTK.streakMilestone(d6s.count), 0);
  // ...e dia 09 com 06, 07, 08 e 09 estudados: 4 dias, folga disponível de novo
  const d9 = plain(YTK.streakInfo({ ...days, [k(6)]: 60, [k(7)]: 60, [k(8)]: 60, [k(9)]: 60 }, at(9)));
  assert.equal(d9.count, 4);
  assert.equal(d9.restLeft, true);
});

test('igual a contar dia a dia em ordem: todas as combinações de 12 dias', () => {
  const { YTK } = loadShared();
  // referência simples: do mais antigo para hoje, folga só com 7+ dias desde a anterior, falta sem direito zera
  const reference = (set, todayDone) => {
    let count = 0, last = null;
    for (let o = 11; o >= (todayDone ? 0 : 1); o--) {
      if (set.has(o)) count++;
      else if (count > 0) {
        if (last !== null && last - o < 7) { count = 0; last = null; } else last = o;
      }
    }
    return count;
  };
  for (let mask = 0; mask < 4096; mask++) {
    const offs = range(0, 11).filter((o) => mask & (1 << o));
    const set = new Set(offs);
    const got = YTK.streakInfo(study(...offs), NOW).count;
    assert.equal(got, reference(set, set.has(0)), 'máscara ' + mask.toString(2));
  }
});

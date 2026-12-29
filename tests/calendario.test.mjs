import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
// Domingo, 13/12/2026, 10h no horário local.
const NOW = new Date(2026, 11, 13, 10, 0).getTime();
const key = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

test('goalLabel', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.goalLabel(0), 'Sem meta');
  assert.equal(YTK.goalLabel(30), '30 min');
  assert.equal(YTK.goalLabel(60), '1 h');
  assert.equal(YTK.goalLabel(90), '1 h 30 min');
  assert.equal(YTK.DEFAULT_SETTINGS.dailyGoal, 30);
  assert.ok(YTK.GOAL_OPTIONS.includes(30));
});

test('dayLevel com meta e sem meta', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.dayLevel(0, 30), 0);
  assert.equal(YTK.dayLevel(59, 30), 0);
  assert.equal(YTK.dayLevel(5 * 60, 30), 1);
  assert.equal(YTK.dayLevel(15 * 60, 30), 2);
  assert.equal(YTK.dayLevel(30 * 60, 30), 3);
  assert.equal(YTK.dayLevel(45 * 60, 30), 4);
  assert.equal(YTK.dayLevel(10 * 60, 0), 1);
  assert.equal(YTK.dayLevel(20 * 60, 0), 2);
  assert.equal(YTK.dayLevel(40 * 60, 0), 3);
  assert.equal(YTK.dayLevel(90 * 60, 0), 4);
});

test('calendarWeeks: colunas de domingo a sábado, última com hoje', () => {
  const { YTK } = loadShared();
  const days = { [key(2026, 12, 13)]: 600, [key(2026, 12, 1)]: 1200, [key(2025, 1, 1)]: 999 };
  const weeks = YTK.calendarWeeks(days, NOW, 53);
  assert.equal(weeks.length, 53);
  assert.ok(weeks.every((c) => c.length === 7));
  assert.ok(weeks.every((c) => new Date(c[0].time).getDay() === 0));
  const last = weeks[52];
  assert.equal(last[0].key, key(2026, 12, 13)); // 13/12/2026 é domingo: primeira linha da última coluna
  assert.equal(last[0].seconds, 600);
  assert.equal(last[0].future, false);
  assert.ok(last.slice(1).every((c) => c.future && c.seconds === 0));
  const flat = weeks.flat();
  assert.equal(flat.find((c) => c.key === key(2026, 12, 1)).seconds, 1200);
  assert.equal(flat.some((c) => c.key === key(2025, 1, 1)), false);
});

test('calendarWeeks marca dias futuros da semana atual', () => {
  const { YTK } = loadShared();
  const wed = new Date(2026, 11, 9, 8).getTime(); // quarta
  const weeks = YTK.calendarWeeks({ [key(2026, 12, 11)]: 500 }, wed, 4);
  const last = weeks[3];
  assert.equal(last[3].key, key(2026, 12, 9));
  assert.deepEqual(plain(last.map((c) => c.future)), [false, false, false, false, true, true, true]);
  assert.equal(last[5].seconds, 0);
});

test('calendarWeeks atravessa o horário de verão e a virada do ano sem repetir dias', () => {
  const { YTK } = loadShared();
  const weeks = YTK.calendarWeeks({}, new Date(2027, 0, 20, 12).getTime(), 60);
  const keys = weeks.flat().map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length);
  for (let i = 1; i < keys.length; i++) {
    const a = new Date(weeks.flat()[i - 1].time);
    const b = new Date(weeks.flat()[i].time);
    assert.equal(Math.round((b - a) / 86400000), 1, keys[i]);
  }
});

test('monthLabels põe cada mês uma vez, sem rótulos colados', () => {
  const { YTK } = loadShared();
  const weeks = YTK.calendarWeeks({}, NOW, 53);
  const labels = plain(YTK.monthLabels(weeks));
  assert.ok(labels.length >= 11 && labels.length <= 13);
  assert.equal(labels[labels.length - 1].label, 'dez');
  for (let i = 1; i < labels.length; i++) assert.ok(labels[i].col - labels[i - 1].col >= 3);
});

test('activitySummary conta dias com pelo menos 1 minuto', () => {
  const { YTK } = loadShared();
  const weeks = YTK.calendarWeeks({ [key(2026, 12, 13)]: 600, [key(2026, 12, 12)]: 30, [key(2026, 12, 10)]: 120 }, NOW, 2);
  assert.deepEqual(plain(YTK.activitySummary(weeks)), { activeDays: 2, totalSeconds: 750 });
});

test('goalToday', () => {
  const { YTK } = loadShared();
  const days = { [key(2026, 12, 13)]: 15 * 60 };
  assert.deepEqual(plain(YTK.goalToday(days, 30, NOW)), { seconds: 900, goal: 1800, pct: 50, met: false, left: 900 });
  assert.equal(YTK.goalToday(days, 10, NOW).pct, 100);
  assert.equal(YTK.goalToday(days, 10, NOW).met, true);
  assert.equal(YTK.goalToday(days, 0, NOW).met, false);
  assert.equal(YTK.goalToday({}, 30, NOW).seconds, 0);
});

test('goalStreak conta dias seguidos batendo a meta', () => {
  const { YTK } = loadShared();
  const days = { [key(2026, 12, 12)]: 1800, [key(2026, 12, 11)]: 2000, [key(2026, 12, 10)]: 600, [key(2026, 12, 9)]: 1800 };
  assert.equal(YTK.goalStreak(days, 30, NOW), 2); // hoje ainda não bateu: conta de ontem
  assert.equal(YTK.goalStreak({ ...days, [key(2026, 12, 13)]: 1800 }, 30, NOW), 3);
  assert.equal(YTK.goalStreak(days, 10, NOW), 4);
  assert.equal(YTK.goalStreak(days, 0, NOW), 0);
  assert.equal(YTK.goalStreak({}, 30, NOW), 0);
});

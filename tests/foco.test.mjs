import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const NOW = new Date(2026, 11, 13, 15, 0).getTime();
const TOMORROW = new Date(2026, 11, 14, 9, 0).getTime();

test('focusLabel e opções', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.focusLabel(0), 'Desligado');
  assert.equal(YTK.focusLabel(15), '15 min');
  assert.equal(YTK.focusLabel(60), '1 h');
  assert.ok(YTK.FOCUS_OPTIONS.includes(0) && YTK.FOCUS_OPTIONS.includes(15));
  assert.equal(YTK.DEFAULT_SETTINGS.focusMinutes, 15);
});

test('focusState: dados vazios, estranhos ou de outro dia recomeçam', () => {
  const { YTK } = loadShared();
  const fresh = { day: '2026-12-13', seconds: 0, nextAt: 0, muted: false };
  assert.deepEqual(plain(YTK.focusState(undefined, NOW)), fresh);
  assert.deepEqual(plain(YTK.focusState('x', NOW)), fresh);
  assert.deepEqual(plain(YTK.focusState({ day: '2026-12-12', seconds: 999, muted: true }, NOW)), fresh);
  assert.deepEqual(plain(YTK.focusState({ day: '2026-12-13', seconds: -5, nextAt: 'a' }, NOW)), fresh);
});

test('focusAdd soma no dia e vira o dia', () => {
  const { YTK } = loadShared();
  let st = YTK.focusAdd(null, 30.4, NOW);
  st = YTK.focusAdd(st, 30, NOW);
  assert.equal(st.seconds, 60);
  assert.equal(YTK.focusAdd(st, -10, NOW).seconds, 60);
  assert.equal(YTK.focusAdd(st, 5, TOMORROW).seconds, 5);
});

test('focusDue: avisa no limite; desligado e silenciado não avisam', () => {
  const { YTK } = loadShared();
  const st = { day: '2026-12-13', seconds: 15 * 60 - 1 };
  assert.equal(YTK.focusDue(st, 15, NOW), false);
  assert.equal(YTK.focusDue({ ...st, seconds: 15 * 60 }, 15, NOW), true);
  assert.equal(YTK.focusDue({ ...st, seconds: 9999 }, 0, NOW), false);
  assert.equal(YTK.focusDue({ ...st, seconds: 9999, muted: true }, 15, NOW), false);
  // contagem de ontem não vale hoje
  assert.equal(YTK.focusDue({ day: '2026-12-12', seconds: 9999 }, 15, NOW), false);
});

test('mais 10 min adia o aviso; não avisar hoje vale só hoje', () => {
  const { YTK } = loadShared();
  let st = { day: '2026-12-13', seconds: 16 * 60, nextAt: 0, muted: false };
  st = YTK.focusSnooze(st, NOW);
  assert.equal(st.nextAt, 26 * 60);
  assert.equal(YTK.focusDue({ ...st, seconds: 25 * 60 }, 15, NOW), false);
  assert.equal(YTK.focusDue({ ...st, seconds: 26 * 60 }, 15, NOW), true);
  // limite aumentado depois do adiamento: vale o maior
  assert.equal(YTK.focusDue({ ...st, seconds: 26 * 60 }, 30, NOW), false);
  const muted = YTK.focusMute(st, NOW);
  assert.equal(YTK.focusDue({ ...muted, seconds: 999 * 60 }, 15, NOW), false);
  assert.equal(YTK.focusDue(YTK.focusAdd(muted, 20 * 60, TOMORROW), 15, TOMORROW), true);
});

test('focusMessage', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.focusMessage(15 * 60 + 20), 'Hoje você já passou 15 min em vídeos fora dos seus módulos.');
  assert.equal(YTK.focusMessage(10), 'Hoje você já passou 1 min em vídeos fora dos seus módulos.');
  assert.equal(YTK.focusMessage(65 * 60), 'Hoje você já passou 1 h 05 min em vídeos fora dos seus módulos.');
});

test('addFocusSeconds e updateFocus gravam na chave focus', async () => {
  const { YTK, store } = loadShared();
  await YTK.addFocusSeconds(40, NOW);
  await YTK.addFocusSeconds(20, NOW);
  assert.equal(store.focus.seconds, 60);
  await YTK.updateFocus(YTK.focusSnooze, NOW);
  assert.equal(store.focus.nextAt, 60 + 600);
  await YTK.updateFocus(YTK.focusMute, NOW);
  assert.equal(store.focus.muted, true);
});

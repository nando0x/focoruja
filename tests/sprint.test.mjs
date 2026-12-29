import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const NOW = new Date(2026, 11, 15, 20, 0).getTime();
const MIN = 60000;

test('cleanSprint aceita vazio e lixo', () => {
  const { YTK } = loadShared();
  assert.deepEqual(plain(YTK.cleanSprint(undefined)), { day: '', studied: 0, goal: 600, startedAt: 0, state: 'off', doneAt: 0, total: 0, owner: '', ownerAt: 0 });
  assert.equal(YTK.cleanSprint({ state: 'xyz', total: -3, goal: 5 }).state, 'off');
  assert.equal(YTK.cleanSprint({ total: 2.7 }).total, 2);
  assert.equal(YTK.cleanSprint({ goal: 5 }).goal, 60);
  assert.equal(YTK.cleanSprint({ studied: 99999 }).studied, 600);
  assert.equal(YTK.cleanSprint({ studied: -4 }).studied, 0);
});

test('sprintStart começa do zero e mantém o total', () => {
  const { YTK } = loadShared();
  const sp = YTK.sprintStart({ total: 4, state: 'done', studied: 600 }, NOW);
  assert.deepEqual(plain(sp), { day: '2026-12-15', studied: 0, goal: 600, startedAt: NOW, state: 'active', doneAt: 0, total: 4, owner: '', ownerAt: 0 });
});

test('sprintAdd soma, e a passagem para cumprido acontece uma vez só', () => {
  const { YTK } = loadShared();
  let sp = YTK.sprintStart(null, NOW - 10 * MIN);
  let r = YTK.sprintAdd(sp, 'a', 240, NOW + MIN);
  assert.equal(r.changed, true);
  assert.equal(r.finished, false);
  const st = YTK.sprintStatus(r.sprint, NOW + MIN);
  assert.deepEqual([st.state, st.studied, st.left, st.pct], ['active', 240, 360, 40]);
  r = YTK.sprintAdd(r.sprint, 'a', 400, NOW + 2 * MIN);
  assert.equal(r.finished, true);
  assert.deepEqual([r.sprint.state, r.sprint.studied, r.sprint.total, r.sprint.doneAt], ['done', 600, 1, NOW + 2 * MIN]);
  // depois de cumprido, mais tempo não termina de novo
  const again = YTK.sprintAdd(r.sprint, 'a', 100, NOW + 3 * MIN);
  assert.deepEqual([again.changed, again.finished, again.sprint.total], [false, false, 1]);
  assert.equal(YTK.sprintStatus(r.sprint, NOW + 3 * MIN).state, 'done');
});

test('sprintAdd: uma aba conta por vez; a outra assume depois de 15 s parada', () => {
  const { YTK } = loadShared();
  let sp = YTK.sprintAdd(YTK.sprintStart(null, NOW - MIN), 'a', 5, NOW).sprint;
  // a outra aba tocando ao mesmo tempo não soma
  let r = YTK.sprintAdd(sp, 'b', 5, NOW + 5000);
  assert.equal(r.changed, false);
  sp = YTK.sprintAdd(sp, 'a', 5, NOW + 5000).sprint;
  assert.equal(sp.studied, 10);
  // a aba "a" parou: depois de 15 s, a "b" assume
  assert.equal(YTK.sprintAdd(sp, 'b', 5, NOW + 15000).changed, false);
  r = YTK.sprintAdd(sp, 'b', 5, NOW + 21000);
  assert.deepEqual([r.changed, r.sprint.owner, r.sprint.studied], [true, 'b', 15]);
});

test('sprintAdd e sprintStatus: outro dia, encerrado ou esquecido aberto não valem', () => {
  const { YTK } = loadShared();
  const sp = YTK.sprintStart(null, NOW - MIN);
  assert.equal(YTK.sprintStatus(null, NOW), null);
  assert.equal(YTK.sprintStatus(sp, NOW + 5 * 3600000), null); // passou da meia-noite
  assert.equal(YTK.sprintAdd(sp, 'a', 600, NOW + 5 * 3600000).finished, false);
  assert.equal(YTK.sprintStatus(YTK.sprintEnd(sp), NOW), null);
  assert.equal(YTK.sprintAdd(YTK.sprintEnd(sp), 'a', 600, NOW).changed, false);
  const morning = YTK.sprintStart(null, new Date(2026, 11, 15, 8).getTime());
  assert.equal(YTK.sprintStatus(morning, new Date(2026, 11, 15, 12).getTime()), null); // 4 h aberto
  // cumprido de manhã continua aparecendo como feito à noite
  const done = YTK.sprintAdd(morning, 'a', 600, new Date(2026, 11, 15, 8, 20).getTime()).sprint;
  assert.equal(YTK.sprintStatus(done, NOW).state, 'done');
});

test('textos do combinado', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.sprintLeftText(600), 'faltam 10 min');
  assert.equal(YTK.sprintLeftText(61), 'faltam 2 min');
  assert.equal(YTK.sprintLeftText(60), 'falta 1 min');
  assert.equal(YTK.sprintLeftText(30), 'falta menos de 1 min');
  assert.equal(YTK.sprintLeftText(0), 'combinado cumprido');
  assert.equal(YTK.sprintDoneText(1), 'É a primeira vez que você cumpre o combinado. Começar era a parte difícil.');
  assert.equal(YTK.sprintDoneText(3), 'É a 3ª vez que você cumpre o combinado. Começar era a parte difícil.');
});

test('getSprint, updateSprint e addSprintSeconds', async () => {
  const { YTK, store } = loadShared();
  await YTK.updateSprint((sp) => YTK.sprintStart(sp, Date.now() - MIN));
  assert.equal(store.sprint.state, 'active');
  const r = await YTK.addSprintSeconds('a', 30);
  assert.equal(r.changed, true);
  assert.equal((await YTK.getSprint()).studied, 30);
  // sem combinado ativo não grava nada
  await YTK.updateSprint(YTK.sprintEnd);
  const before = JSON.stringify(store.sprint);
  assert.equal((await YTK.addSprintSeconds('a', 30)).changed, false);
  assert.equal(JSON.stringify(store.sprint), before);
});

test('duas abas chegando na meta ao mesmo tempo: só uma conclui (com trava)', async () => {
  const store = {};
  const navigator = { locks: fakeLocks() };
  const a = loadShared({ store, navigator, delay: 5 }).YTK;
  const b = loadShared({ store, navigator, delay: 5 }).YTK;
  await a.updateSprint((sp) => ({ ...a.sprintStart(sp, Date.now() - 20 * MIN), studied: 595 }));
  const [ra, rb] = await Promise.all([a.addSprintSeconds('a', 10), b.addSprintSeconds('b', 10)]);
  assert.equal([ra.finished, rb.finished].filter(Boolean).length, 1);
  assert.deepEqual([store.sprint.state, store.sprint.total], ['done', 1]);
  // começar outro combinado no meio de uma soma atrasada não deixa a soma concluir o novo
  await a.updateSprint((sp) => ({ ...a.sprintStart(sp, Date.now() - 20 * MIN), studied: 590 }));
  const [, late] = await Promise.all([b.updateSprint((sp) => b.sprintStart(sp)), a.addSprintSeconds('a', 20)]);
  assert.equal(store.sprint.state, 'active');
  assert.equal(late.finished, false);
  // os 20 s eram de antes do combinado novo: não entram
  assert.ok(store.sprint.studied < 1);
});

test('revisão: soma atrasada só conta o tempo depois do início', () => {
  const { YTK } = loadShared();
  const sp = YTK.sprintStart(null, NOW);
  assert.equal(YTK.sprintAdd(sp, 'a', 5, NOW + 2000).sprint.studied, 2);
  assert.equal(YTK.sprintAdd(sp, 'a', 5, NOW).changed, false);
  assert.equal(YTK.sprintAdd(sp, 'a', 5, NOW + 10000).sprint.studied, 5);
});

test('revisão: soltar a vez deixa a página nova contar logo', () => {
  const { YTK } = loadShared();
  let sp = YTK.sprintAdd(YTK.sprintStart(null, NOW), 'velha', 5, NOW + 5000).sprint;
  assert.equal(YTK.sprintAdd(sp, 'nova', 5, NOW + 7000).changed, false);
  sp = YTK.sprintRelease(sp, 'velha');
  assert.equal(YTK.sprintAdd(sp, 'nova', 2, NOW + 7000).sprint.studied, 7);
  // soltar com outro id não mexe
  assert.equal(YTK.sprintRelease({ ...sp, owner: 'x', ownerAt: 1 }, 'velha').owner, 'x');
});

test('revisão: quando a linha expira e o arredondamento perto da meta', () => {
  const { YTK } = loadShared();
  const sp = YTK.sprintStart(null, new Date(2026, 11, 15, 22).getTime()); // 22h
  assert.equal(YTK.sprintExpiresAt(sp), new Date(2026, 11, 16).getTime()); // meia-noite vem antes das 3 h
  const morning = YTK.sprintStart(null, new Date(2026, 11, 15, 8).getTime());
  assert.equal(YTK.sprintExpiresAt(morning), new Date(2026, 11, 15, 11).getTime() + 1);
  assert.equal(YTK.sprintExpiresAt(YTK.sprintEnd(sp)), 0);
  assert.equal(YTK.sprintLeftText(0.2), 'falta menos de 1 min');
});

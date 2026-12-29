// Identidade estável da aba para o "Só 10 minutos": recarregar (F5) não perde a vez no combinado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const NOW = new Date(2026, 11, 15, 20, 0).getTime();
const MIN = 60000;

test('tabOwnerId só aceita id de aba inteiro e não negativo', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.tabOwnerId(0), 'tab:0');
  assert.equal(YTK.tabOwnerId(1234), 'tab:1234');
  for (const bad of [-1, 1.5, NaN, '12', null, undefined, {}, Infinity]) assert.equal(YTK.tabOwnerId(bad), '', String(bad));
});

test('resolveTabId usa a resposta do service worker quando ela é válida', async () => {
  const { YTK } = loadShared();
  assert.equal(await YTK.resolveTabId(async () => ({ id: 'tab:7' }), 'u-1'), 'tab:7');
  assert.equal(await YTK.resolveTabId(() => ({ id: 'tab:0' }), 'u-1'), 'tab:0');
});

test('resolveTabId cai no id da página sem resposta válida', async () => {
  const { YTK } = loadShared();
  // service worker fora do ar ou sem a aba (popup, opções)
  assert.equal(await YTK.resolveTabId(async () => { throw new Error('Could not establish connection'); }, 'u-1'), 'u-1');
  assert.equal(await YTK.resolveTabId(() => { throw new Error('sem chrome.runtime'); }, 'u-1'), 'u-1');
  for (const r of [undefined, null, {}, { id: '' }, { id: 7 }, { id: 'tab:' }, { id: 'tab:-1' }, { id: 'outra' }]) {
    assert.equal(await YTK.resolveTabId(async () => r, 'u-1'), 'u-1', JSON.stringify(r));
  }
  // resposta que não chega a tempo
  const t0 = Date.now();
  assert.equal(await YTK.resolveTabId(() => new Promise(() => {}), 'u-1', 50), 'u-1');
  assert.ok(Date.now() - t0 < 1000);
});

test('F5 com a mesma identidade: a página nova conta na hora, mesmo sem a antiga ter soltado a vez', () => {
  const { YTK } = loadShared();
  const start = YTK.sprintStart(null, NOW);
  // a página antiga contou e a gravação de "soltar a vez" não chegou a acontecer
  const old = YTK.sprintAdd(start, 'tab:7', 30, NOW + MIN).sprint;
  assert.equal(old.owner, 'tab:7');
  // página nova, mesma aba, 2 s depois
  const same = YTK.sprintAdd(old, 'tab:7', 2, NOW + MIN + 2000);
  assert.equal(same.changed, true);
  assert.equal(same.sprint.studied, 32);
  // antes da correção a página nova tinha outra identidade e esperava 15 s
  const other = YTK.sprintAdd(old, 'u-nova', 2, NOW + MIN + 2000);
  assert.equal(other.changed, false);
});

test('duas abas diferentes continuam sem contar em dobro', async () => {
  const store = {};
  const navigator = { locks: fakeLocks() };
  const a = loadShared({ store, navigator }).YTK;
  const b = loadShared({ store, navigator }).YTK;
  await a.updateSprint((sp) => a.sprintStart(sp, NOW));
  await a.addSprintSeconds('tab:1', 5, NOW + MIN);
  const r = await b.addSprintSeconds('tab:2', 5, NOW + MIN + 1000);
  assert.equal(r.changed, false);
  assert.equal(store.sprint.studied, 5);
  // a aba 1 recarregou: mesma identidade, continua contando
  const again = await a.addSprintSeconds('tab:1', 5, NOW + MIN + 3000);
  assert.equal(again.changed, true);
  assert.equal(store.sprint.studied, 10);
});

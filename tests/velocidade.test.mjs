import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));

test('normalizeSpeed e speedLabel', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.normalizeSpeed(1.5), 1.5);
  assert.equal(YTK.normalizeSpeed('1.25'), 1.25);
  assert.equal(YTK.normalizeSpeed(1.333333), 1.33);
  assert.equal(YTK.normalizeSpeed(0), null);
  assert.equal(YTK.normalizeSpeed(10), null);
  assert.equal(YTK.normalizeSpeed('abc'), null);
  assert.equal(YTK.normalizeSpeed(null), null);
  assert.equal(YTK.speedLabel(1), 'Normal');
  assert.equal(YTK.speedLabel(1.5), '1,5×');
  assert.equal(YTK.speedLabel(2), '2×');
  assert.equal(YTK.speedLabel(0.75), '0,75×');
  assert.equal(YTK.speedLabel(undefined), 'Normal');
});

test('cleanSpeeds descarta lixo e 1×', () => {
  const { YTK } = loadShared();
  assert.deepEqual(plain(YTK.cleanSpeeds({ a: 1.5, b: 1, c: 'x', d: 9, e: '2' })), { a: 1.5, e: 2 });
  assert.deepEqual(plain(YTK.cleanSpeeds(null)), {});
  assert.deepEqual(plain(YTK.cleanSpeeds([1.5])), {});
});

test('withModuleSpeed troca, remove com 1× e não altera o original', () => {
  const { YTK } = loadShared();
  const base = { a: 1.5 };
  assert.deepEqual(plain(YTK.withModuleSpeed(base, 'b', 2)), { a: 1.5, b: 2 });
  assert.deepEqual(plain(YTK.withModuleSpeed(base, 'a', 1)), {});
  assert.deepEqual(plain(YTK.withModuleSpeed(base, 'a', 'lixo')), {});
  assert.deepEqual(plain(YTK.withModuleSpeed(base, '', 2)), { a: 1.5 });
  assert.deepEqual(plain(base), { a: 1.5 });
});

test('speedStart: aplica a salva; sem salva não mexe', () => {
  const { YTK } = loadShared();
  const s = YTK.speedStart(1.5, 1, 1000);
  assert.equal(s.apply, 1.5);
  assert.equal(s.state.target, 1.5);
  assert.equal(s.state.until, 7000);
  assert.equal(YTK.speedStart(1.5, 1.5, 1000).apply, null);
  const none = YTK.speedStart(null, 1.25, 1000);
  assert.equal(none.apply, null);
  assert.equal(none.state.known, 1.25);
});

test('speedStart: velocidade de outro módulo não vaza', () => {
  const { YTK } = loadShared();
  // aula anterior a extensão pôs 2×; este módulo não tem velocidade: volta ao normal
  const r = YTK.speedStart(null, 2, 0, 2);
  assert.equal(r.apply, 1);
  assert.equal(r.state.known, 1);
  // a pessoa usa 1,25× no YouTube por conta própria: não mexe
  assert.equal(YTK.speedStart(null, 1.25, 0, 2).apply, null);
  // este módulo tem a própria velocidade
  assert.equal(YTK.speedStart(1.5, 2, 0, 2).apply, 1.5);
});

test('speedStep: reaplica quando o player volta para 1× logo no começo', () => {
  const { YTK } = loadShared();
  let { state } = YTK.speedStart(1.5, 1, 0);
  let r = YTK.speedStep(state, 1, 1000);
  assert.equal(r.apply, 1.5);
  assert.equal(r.save, null);
  state = r.state;
  r = YTK.speedStep(state, 1.5, 2000);
  assert.equal(r.apply, null);
  // só 3 tentativas: na 4ª desiste nesta aula, sem apagar a velocidade salva
  state = r.state;
  for (let i = 0; i < 2; i++) { r = YTK.speedStep(state, 1, 3000 + i); state = r.state; assert.equal(r.apply, 1.5); }
  r = YTK.speedStep(state, 1, 4000);
  assert.equal(r.apply, null);
  assert.equal(r.save, null);
  r = YTK.speedStep(r.state, 1, 20000);
  assert.equal(r.save, null);
});

test('speedStep: mudança da pessoa vira a velocidade do módulo', () => {
  const { YTK } = loadShared();
  let { state } = YTK.speedStart(1.5, 1.5, 0);
  // durante a proteção, escolher outra velocidade (não 1×) já conta
  let r = YTK.speedStep(state, 2, 1000);
  assert.equal(r.save, 2);
  state = r.state;
  r = YTK.speedStep(state, 2, 2000);
  assert.equal(r.save, null);
  // depois da proteção, voltar para 1× também conta
  r = YTK.speedStep(r.state, 1, 20000);
  assert.equal(r.save, 1);
  r = YTK.speedStep(r.state, 1, 21000);
  assert.equal(r.save, null);
});

test('speedStep: sem velocidade salva, só registra quando muda', () => {
  const { YTK } = loadShared();
  let { state } = YTK.speedStart(null, 1, 0);
  let r = YTK.speedStep(state, 1, 1000);
  assert.equal(r.save, null);
  r = YTK.speedStep(r.state, 1.75, 2000);
  assert.equal(r.save, 1.75);
  assert.equal(r.apply, null);
});

test('saveModuleSpeed, getSpeeds e getAll', async () => {
  const { YTK, store } = loadShared();
  assert.deepEqual(plain(await YTK.getSpeeds()), {});
  await YTK.saveModuleSpeed('m1', 1.5);
  await YTK.saveModuleSpeed('m2', 2);
  await YTK.saveModuleSpeed('m2', 1);
  assert.deepEqual(plain(store.speeds), { m1: 1.5 });
  assert.deepEqual(plain((await YTK.getAll()).speeds), { m1: 1.5 });
  // dados antigos: sem a chave
  delete store.speeds;
  assert.deepEqual(plain((await YTK.getAll()).speeds), {});
  assert.equal((await YTK.getSettings()).moduleSpeed, true);
});

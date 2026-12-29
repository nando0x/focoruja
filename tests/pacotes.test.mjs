import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));
const mod = (id, extra = {}) => ({ id, title: id.toUpperCase(), track: 'Pacote', lessons: [{ videoId: 'aaaaaaaaaaa', title: 'x' }], ...extra });

test('hashString é estável e diferencia textos', () => {
  assert.equal(YTK.hashString('abc'), YTK.hashString('abc'));
  assert.notEqual(YTK.hashString('abc'), YTK.hashString('abd'));
  assert.equal(typeof YTK.hashString(''), 'string');
});

test('packModuleHash ignora datas', () => {
  assert.equal(YTK.packModuleHash(mod('a', { createdAt: 1, updatedAt: 2 })), YTK.packModuleHash(mod('a', { createdAt: 9 })));
  assert.notEqual(YTK.packModuleHash(mod('a')), YTK.packModuleHash(mod('a', { title: 'outro' })));
});

test('primeira sincronização: adiciona novos e atualiza os já importados à mão', () => {
  const current = [{ id: 'a', title: 'A antigo', lessons: [] }, { id: 'meu', title: 'Meu', lessons: [] }];
  const r = plain(YTK.syncPackModules(current, [mod('a'), mod('b')], {}, 5));
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.deepEqual(r.modules.map((m) => m.id), ['a', 'meu', 'b']);
  assert.equal(r.modules[0].title, 'A');
  assert.equal(r.modules[0].track, 'Pacote');
  assert.deepEqual(Object.keys(r.state).sort(), ['a', 'b']);
});

test('sem mudança no pacote não mexe em nada', () => {
  const first = YTK.syncPackModules([], [mod('a')], {}, 5);
  const user = plain(first.modules);
  user[0].lessons.push({ videoId: 'bbbbbbbbbbb', title: 'minha aula' });
  const r = plain(YTK.syncPackModules(user, [mod('a')], first.state, 6));
  assert.equal(r.added + r.updated, 0);
  assert.equal(r.modules[0].lessons.length, 2);
});

test('pacote mudou: atualiza mantendo trilha e arquivamento do usuário', () => {
  const first = YTK.syncPackModules([], [mod('a')], {}, 5);
  const user = plain(first.modules);
  user[0].track = 'Minha';
  user[0].archived = true;
  const r = plain(YTK.syncPackModules(user, [mod('a', { title: 'A v2' })], first.state, 6));
  assert.equal(r.updated, 1);
  assert.deepEqual([r.modules[0].title, r.modules[0].track, r.modules[0].archived], ['A v2', 'Minha', true]);
});

test('módulo excluído pelo usuário não volta, nem quando o pacote muda', () => {
  const first = YTK.syncPackModules([], [mod('a'), mod('b')], {}, 5);
  const user = plain(first.modules).filter((m) => m.id !== 'b');
  let r = plain(YTK.syncPackModules(user, [mod('a'), mod('b')], first.state, 6));
  assert.deepEqual(r.modules.map((m) => m.id), ['a']);
  r = plain(YTK.syncPackModules(r.modules, [mod('a'), mod('b', { title: 'B v2' })], r.state, 7));
  assert.deepEqual(r.modules.map((m) => m.id), ['a']);
});

test('ignora módulos inválidos do pacote', () => {
  const r = plain(YTK.syncPackModules([], [null, { id: 'x' }, mod('ok')], {}, 1));
  assert.deepEqual(r.modules.map((m) => m.id), ['ok']);
});

test('devReloadDecision só recarrega quando a mudança se firma', () => {
  assert.equal(YTK.devReloadDecision(undefined, undefined, 'h1'), 'base');
  assert.equal(YTK.devReloadDecision('h1', 'h1', 'h1'), 'same');
  assert.equal(YTK.devReloadDecision('h1', 'h1', 'h2'), 'wait');
  assert.equal(YTK.devReloadDecision('h1', 'h2', 'h2'), 'reload');
  assert.equal(YTK.devReloadDecision('h1', 'h2', 'h3'), 'wait');
});

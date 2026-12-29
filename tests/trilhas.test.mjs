import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));
const ids = (list) => plain(list).map((m) => m.id);

const mods = () => [
  { id: 'a', title: 'A', track: 'Programação', lessons: [] },
  { id: 'b', title: 'B', lessons: [] },
  { id: 'c', title: 'C', track: 'Dinheiro', lessons: [] },
  { id: 'd', title: 'D', track: 'Programação', lessons: [] },
  { id: 'e', title: 'E', track: 'Dinheiro', archived: true, lessons: [] }
];

test('groupModulesByTrack agrupa na ordem e deixa sem trilha no fim', () => {
  const { groups, archived } = plain(YTK.groupModulesByTrack(mods()));
  assert.deepEqual(groups.map((g) => [g.name, g.modules.map((m) => m.id)]), [
    ['Programação', ['a', 'd']],
    ['Dinheiro', ['c']],
    ['', ['b']]
  ]);
  assert.deepEqual(archived.map((m) => m.id), ['e']);
});

test('groupModulesByTrack com dados antigos (sem trilha) dá um grupo só', () => {
  const { groups } = plain(YTK.groupModulesByTrack([{ id: 'x' }, { id: 'y' }]));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, '');
  assert.deepEqual(YTK.groupModulesByTrack([]).groups.length, 0);
});

test('listTracks lista trilhas sem repetir e ignora espaços', () => {
  assert.deepEqual([...YTK.listTracks([...mods(), { id: 'z', track: '  Dinheiro ' }])], ['Programação', 'Dinheiro']);
});

test('moveModule para antes/depois de outro adota a trilha dele', () => {
  let list = YTK.moveModule(mods(), 'b', { targetId: 'c' });
  assert.deepEqual(ids(list), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(plain(list)[1].track, 'Dinheiro');
  list = YTK.moveModule(mods(), 'a', { targetId: 'd', after: true });
  assert.deepEqual(ids(list), ['b', 'c', 'd', 'a', 'e']);
  assert.equal(plain(list)[3].track, 'Programação');
});

test('moveModule sem alvo vai para o fim da trilha e pode tirar a trilha', () => {
  let list = YTK.moveModule(mods(), 'a', { track: 'Dinheiro' });
  assert.deepEqual(ids(list), ['b', 'c', 'a', 'd', 'e']);
  list = YTK.moveModule(mods(), 'a', { track: '' });
  assert.deepEqual(ids(list), ['b', 'a', 'c', 'd', 'e']);
  assert.equal('track' in plain(list)[1], false);
  list = YTK.moveModule(mods(), 'b', { track: 'Nova' });
  assert.deepEqual(ids(list).at(-1), 'b');
});

test('moveModule não estraga a lista com ids inválidos', () => {
  assert.deepEqual(ids(YTK.moveModule(mods(), 'zz', { targetId: 'a' })), ids(mods()));
  assert.deepEqual(ids(YTK.moveModule(mods(), 'a', { targetId: 'zz' })), ids(mods()));
  assert.deepEqual(ids(YTK.moveModule(mods(), 'a', { targetId: 'a' })), ids(mods()));
});

test('mergeModules soma, atualiza e preserva trilha e arquivado do usuário', () => {
  const current = [
    { id: 'a', title: 'A velho', track: 'Minha trilha', archived: true, lessons: [] },
    { id: 'b', title: 'B', lessons: [] }
  ];
  const incoming = [
    { id: 'a', title: 'A novo', track: 'Do pacote', lessons: [{ videoId: 'x' }] },
    { id: 'b', title: 'B novo', track: 'Do pacote', lessons: [] },
    { id: 'c', title: 'C', track: 'Do pacote', lessons: [] },
    { id: 'd', lessons: [] },
    null
  ];
  const r = plain(YTK.mergeModules(current, incoming, 123));
  assert.equal(r.added, 1);
  assert.equal(r.updated, 2);
  assert.deepEqual(r.modules.map((m) => [m.id, m.title, m.track || '', !!m.archived]), [
    ['a', 'A novo', 'Minha trilha', true],
    ['b', 'B novo', 'Do pacote', false],
    ['c', 'C', 'Do pacote', false]
  ]);
  assert.equal(r.modules[2].createdAt, 123);
});

test('getView e setView guardam o estado com padrão seguro', async () => {
  assert.deepEqual(plain(await YTK.getView()), { collapsed: [], expanded: [], showArchived: false, calendarOpen: false, calendarSet: false, milestone: '', weekSeen: '' });
  await YTK.setView({ collapsed: ['Dinheiro'] });
  await YTK.setView({ showArchived: true });
  assert.deepEqual(plain(await YTK.getView()), { collapsed: ['Dinheiro'], expanded: [], showArchived: true, calendarOpen: false, calendarSet: false, milestone: '', weekSeen: '' });
  // o calendário só abre (ou fecha) por escolha de quem usa, e a escolha fica
  await YTK.setView({ calendarOpen: true });
  assert.equal((await YTK.getView()).calendarOpen, true);
  await YTK.setView({ showArchived: false });
  assert.equal((await YTK.getView()).calendarOpen, true);
  await YTK.setView({ calendarOpen: false });
  assert.equal((await YTK.getView()).calendarOpen, false);
});

// Arquivar e excluir vários módulos de uma vez, e desfazer sem perder o que mudou no meio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const { YTK } = loadShared();
const mod = (id, extra) => ({ id, title: id.toUpperCase(), lessons: [{ videoId: id }], ...extra });
const list = () => ['a', 'b', 'c', 'd', 'e'].map((id) => mod(id, id === 'd' ? { archived: true } : {}));
const ids = (l) => l.map((m) => m.id).join('');

test('excluir tira só os escolhidos e desfazer devolve cada um ao seu lugar', () => {
  const before = list();
  for (const out of [['a'], ['e'], ['b', 'c'], ['a', 'c', 'e'], ['a', 'b', 'c', 'd', 'e']]) {
    const after = YTK.changeModules(before, out, 'delete');
    assert.equal(ids(after), 'abcde'.split('').filter((x) => !out.includes(x)).join(''));
    assert.deepEqual(plain(YTK.undoModules(after, before, out, 'delete')), plain(before));
  }
  assert.equal(ids(before), 'abcde', 'a lista original não muda');
});

test('desfazer a exclusão respeita o que mudou no meio', () => {
  const before = list();
  let now = YTK.changeModules(before, ['c'], 'delete');
  now = [mod('novo'), now[1], now[0], mod('e', { title: 'Outro nome' })]; // criou, trocou a ordem, renomeou e excluiu d
  const back = YTK.undoModules(now, before, ['c'], 'delete');
  assert.equal(ids(back), 'novobcae');
  assert.equal(back.at(-1).title, 'Outro nome');
  // o módulo voltou por outro caminho (backup, pacote): não duplica
  assert.equal(ids(YTK.undoModules([mod('c', { title: 'Já aqui' })], before, ['c'], 'delete')), 'c');
});

test('arquivar e desarquivar vários; desfazer só mexe nos que mudaram', () => {
  const before = list();
  const after = YTK.changeModules(before, ['a', 'd'], 'archive');
  assert.deepEqual(after.filter((m) => m.archived).map((m) => m.id).join(''), 'ad');
  assert.equal(after[1], before[1], 'quem não foi escolhido continua igual');
  const undone = YTK.undoModules(after, before, ['a'], 'archive');
  assert.deepEqual(plain(undone), plain(before), 'd já estava arquivado');
  assert.equal('archived' in undone[0], false);
  const restored = YTK.changeModules(before, ['d'], 'restore');
  assert.equal('archived' in restored[3], false);
  assert.deepEqual(plain(YTK.undoModules(restored, before, ['d'], 'restore')), plain(before));
});

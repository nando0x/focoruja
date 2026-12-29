// Anotações: adicionar, editar e excluir com desfazer, sem perder id, minuto e data, e com duas abas abertas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const V = 'aaaaaaaaaaa';
const KEY = 'n:' + V;
const base = () => ({ [KEY]: { title: 'Aula', author: '', items: [{ id: 'a', t: 10, text: 'um', at: 100 }, { id: 'b', t: 20, text: 'dois', at: 200 }] } });

test('editar troca só o texto: id, minuto, data e revisões continuam', async () => {
  const { YTK, store } = loadShared({ store: { ...base(), reviews: { a: { stage: 2, at: 1 } } } });
  const r = await YTK.editNote(V, { id: 'a', t: 10, text: 'um', at: 100 }, 'um!', 999);
  assert.equal(r.status, 'saved');
  assert.deepEqual(plain(store[KEY].items[0]), { id: 'a', t: 10, text: 'um!', at: 100, editedAt: 999 });
  assert.equal(YTK.noteKey(V, store[KEY].items[0]), 'a');
  assert.deepEqual(store.reviews, { a: { stage: 2, at: 1 } });
  assert.equal(store[KEY].items[1].text, 'dois');
});

test('anotação antiga sem id: a chave de revisão não muda e só ela é editada ou excluída', async () => {
  const items = [{ t: 1, text: 'x', at: 50 }, { t: 2, text: 'y', at: 60 }, { t: 3, text: 'z', at: 60 }];
  const { YTK, store } = loadShared({ store: { [KEY]: { title: '', items } } });
  await YTK.editNote(V, items[0], 'x2');
  assert.equal(YTK.noteKey(V, store[KEY].items[0]), V + ':50');
  assert.equal('id' in store[KEY].items[0], false);
  // duas com a mesma data: o texto desempata
  const removed = await YTK.removeNote(V, items[2]);
  assert.deepEqual(store[KEY].items.map((i) => i.text), ['x2', 'y']);
  assert.equal(await YTK.undoRemoveNote(removed), true);
  assert.deepEqual(store[KEY].items.map((i) => i.text), ['x2', 'y', 'z']);
});

test('excluir e desfazer devolve a mesma anotação, mesmo sendo a única do vídeo', async () => {
  const { YTK, store } = loadShared({ store: { [KEY]: { title: 'Aula', author: 'Canal', items: [{ id: 'a', t: 10, text: 'um', at: 100 }] } } });
  const before = plain(store[KEY]);
  const removed = await YTK.removeNote(V, { id: 'a' });
  assert.equal(KEY in store, false);
  await YTK.undoRemoveNote(removed);
  assert.deepEqual(plain(store[KEY]), before);
  assert.equal(await YTK.undoRemoveNote(removed), false, 'desfazer duas vezes não duplica');
  assert.equal(store[KEY].items.length, 1);
  assert.equal(await YTK.removeNote(V, { id: 'nao-existe' }), null);
});

test('a mesma anotação mudou em outra aba: avisa e não grava por cima; salvar de novo grava', async () => {
  const { YTK, store } = loadShared({ store: base() });
  const opened = { id: 'a', t: 10, text: 'um', at: 100 };
  await YTK.editNote(V, opened, 'da outra aba');
  const r = await YTK.editNote(V, opened, 'daqui');
  assert.equal(r.status, 'conflict');
  assert.equal(store[KEY].items[0].text, 'da outra aba');
  assert.equal((await YTK.editNote(V, r.current, 'daqui')).status, 'saved');
  assert.equal(store[KEY].items[0].text, 'daqui');
});

test('excluída em outra aba durante a edição: volta com o texto novo e a mesma identidade', async () => {
  const { YTK, store } = loadShared({ store: base() });
  await YTK.removeNote(V, { id: 'a' });
  const r = await YTK.editNote(V, { id: 'a', t: 10, text: 'um', at: 100 }, 'não perca', 7);
  assert.equal(r.status, 'restored');
  assert.deepEqual(plain(store[KEY].items.find((i) => i.id === 'a')), { id: 'a', t: 10, text: 'não perca', at: 100, editedAt: 7 });
});

test('duas abas ao mesmo tempo: nenhuma operação some', async () => {
  const store = base();
  const navigator = { locks: fakeLocks() };
  const a = loadShared({ store, navigator, delay: 3 }).YTK;
  const b = loadShared({ store, navigator, delay: 3 }).YTK;
  await Promise.all([
    a.addNote(V, { t: 30.9, text: 'nova A' }),
    b.addNote(V, { t: 40, text: 'nova B' }),
    a.editNote(V, { id: 'a', t: 10, text: 'um', at: 100 }, 'um editado'),
    b.removeNote(V, { id: 'b' }),
    a.addNote(V, { t: 50, text: 'nova C' })
  ]);
  assert.deepEqual(store[KEY].items.map((i) => i.text).sort(), ['nova A', 'nova B', 'nova C', 'um editado']);
  assert.equal(store[KEY].items.find((i) => i.text === 'nova A').t, 30);
});

test('título: o da aula vale mais; sem ele fica o que havia e, por último, o da página', async () => {
  const { YTK, store } = loadShared();
  await YTK.addNote(V, { t: 0, text: 'x', pageTitle: 'Página' });
  assert.equal(store[KEY].title, 'Página');
  await YTK.addNote(V, { t: 0, text: 'y', pageTitle: 'Outra' });
  assert.equal(store[KEY].title, 'Página');
  await YTK.addNote(V, { t: 0, text: 'z', title: 'Aula' });
  assert.equal(store[KEY].title, 'Aula');
});

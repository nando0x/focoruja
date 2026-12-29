import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const DAY = 86400000;
const NOW = new Date(2026, 11, 13, 10, 0).getTime(); // 13/12/2026 10h, horário local
const ago = (days, hours = 0) => NOW - days * DAY - hours * 3600000;
const note = (id, at, text = 'texto ' + id) => ({ id, t: 30, text, at });
const plain = (x) => JSON.parse(JSON.stringify(x));

test('daysBetween conta dias de calendário', () => {
  const { YTK } = loadShared();
  const late = new Date(2026, 11, 12, 23, 50).getTime();
  const early = new Date(2026, 11, 13, 0, 10).getTime();
  assert.equal(YTK.daysBetween(late, early), 1);
  assert.equal(YTK.daysBetween(NOW, NOW), 0);
  assert.equal(YTK.daysBetween(ago(30), NOW), 30);
});

test('noteKey usa o id e tem reserva para anotações sem id', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.noteKey('vvvvvvvvvvv', { id: 'abc', at: 5 }), 'abc');
  assert.equal(YTK.noteKey('vvvvvvvvvvv', { at: 5 }), 'vvvvvvvvvvv:5');
});

test('dueReviews: 1, 7 e 30 dias depois de escrita', () => {
  const { YTK } = loadShared();
  const notes = {
    aaaaaaaaaaa: { items: [note('hoje', ago(0)), note('ontem', ago(1)), note('semana', ago(7))] },
    bbbbbbbbbbb: { items: [note('mes', ago(30)), note('vazia', ago(3), '  ')] }
  };
  const reviews = { semana: { stage: 1 }, mes: { stage: 2 } };
  const due = YTK.dueReviews(notes, reviews, NOW);
  assert.deepEqual(plain(due.map((d) => d.key)), ['mes', 'semana', 'ontem']);
  assert.deepEqual(plain(due.map((d) => d.label)), ['30 dias depois', '7 dias depois', '1 dia depois']);
  assert.equal(due[0].videoId, 'bbbbbbbbbbb');
});

test('dueReviews: etapa ainda não vencida e anotação já concluída ficam fora', () => {
  const { YTK } = loadShared();
  const notes = { aaaaaaaaaaa: { items: [note('x', ago(3)), note('y', ago(90)), note('z', ago(2))] } };
  const due = YTK.dueReviews(notes, { x: { stage: 1 }, y: { stage: 3 } }, NOW);
  assert.deepEqual(plain(due.map((d) => d.key)), ['z']);
  assert.deepEqual(plain(YTK.dueReviews({}, {}, NOW)), []);
  assert.deepEqual(plain(YTK.dueReviews({ a: { title: 'sem itens' } }, undefined, NOW)), []);
});

test('dueReviews: anotação antiga mostra a etapa mais longa que venceu', () => {
  const { YTK } = loadShared();
  const notes = { aaaaaaaaaaa: { items: [note('velha', ago(40)), note('media', ago(8))] } };
  const due = YTK.dueReviews(notes, {}, NOW);
  assert.deepEqual(plain(due.map((d) => [d.key, d.stage, d.label])), [['velha', 0, '30 dias depois'], ['media', 0, '7 dias depois']]);
});

test('reviewedStage pula etapas que já venceram', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.reviewedStage({ at: ago(1) }, 0, NOW), 1);
  assert.equal(YTK.reviewedStage({ at: ago(10) }, 0, NOW), 2);
  assert.equal(YTK.reviewedStage({ at: ago(60) }, 0, NOW), 3);
  assert.equal(YTK.reviewedStage({ at: ago(7) }, 1, NOW), 2);
  assert.equal(YTK.reviewedStage({ at: ago(31) }, 2, NOW), 3);
});

test('nextReviewIn diz quando vem a próxima', () => {
  const { YTK } = loadShared();
  const notes = { aaaaaaaaaaa: { items: [note('a', ago(3)), note('b', ago(0))] } };
  assert.equal(YTK.nextReviewIn(notes, { a: { stage: 1 } }, NOW), 1);
  assert.equal(YTK.nextReviewIn(notes, { a: { stage: 1 }, b: { stage: 1 } }, NOW), 4);
  assert.equal(YTK.nextReviewIn(notes, { a: { stage: 3 }, b: { stage: 3 } }, NOW), null);
  assert.equal(YTK.nextReviewIn({}, {}, NOW), null);
});

test('markReviewed grava a etapa e tira da lista de hoje', async () => {
  const { YTK, store } = loadShared();
  const notes = { aaaaaaaaaaa: { items: [note('a', ago(1)), note('b', ago(45))] } };
  store['n:aaaaaaaaaaa'] = notes.aaaaaaaaaaa;
  const due = YTK.dueReviews(notes, {}, NOW);
  assert.equal(due.length, 2);
  await YTK.markReviewed(due, NOW);
  assert.deepEqual(plain(store.reviews), { a: { stage: 1, at: NOW }, b: { stage: 3, at: NOW } });
  assert.equal(YTK.dueReviews(notes, store.reviews, NOW).length, 0);
  const all = await YTK.getAll();
  assert.deepEqual(plain(all.reviews), plain(store.reviews));
});

test('getAll sem reviews devolve objeto vazio (dados antigos)', async () => {
  const { YTK } = loadShared();
  assert.deepEqual(plain((await YTK.getAll()).reviews), {});
});

test('markReviewed: a mesma revisão marcada duas vezes (dois cliques, duas abas) avança uma etapa só', async () => {
  const { YTK, store } = loadShared({ delay: 5 });
  const due = YTK.dueReviews({ aaaaaaaaaaa: { items: [note('a', ago(2))] } }, {}, NOW);
  await Promise.all([YTK.markReviewed(due, NOW), YTK.markReviewed(due, NOW)]);
  assert.equal(store.reviews.a.stage, 1);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const { YTK: S } = loadShared();
const a = { id: 'a', videoId: 'aaaaaaaaaaa', title: '1. Cálculo ](I)', titlePt: 'Cálculo (parte 1)', section: 'A', added: 12, channel: 'Canal', d: 72, extra: [2, 4] };
const b = { id: 'b', videoId: 'bbbbbbbbbbb', title: 'B', section: '', d: 10 };
const c = { id: 'c', videoId: 'ccccccccccc', title: 'C', section: '## C https://example.org' };
const base = { id: 'ex', title: 'Curso', titlePt: 'Curso 1', createdAt: 1, archived: true, track: 'A', extra: { color: 3 }, lessons: [a, b, c] };
const plain = (v) => JSON.parse(JSON.stringify(v));

test('campo rápido identifica vídeos, playlists e canais sem confundir erros com seções', () => {
  const items = S.editorLinks('https://youtu.be/aaaaaaaaaaa  youtube.com/watch?v=bbbbbbbbbbb&list=PL1234567890\n' +
    'youtube.com/playlist?list=PL1234567890 @aulas youtube.com/channel/UC5678 inválido https://example.org/?list=PL1234567890');
  assert.deepEqual(Array.from(items, (i) => i.type), ['video', 'video', 'playlist', 'channel', 'channel', 'invalid', 'invalid']);
  assert.equal(items[1].videoId, b.videoId);
  assert.equal(items[2].listId, 'PL1234567890');
  assert.equal(items[3].url, 'https://www.youtube.com/@aulas');
});

test('lê duração da página sem confundir com a duração de recomendações', () => {
  assert.equal(S.editorDuration('<meta itemprop="duration" content="PT1H2M3S">'), 3723);
  assert.equal(S.editorDuration('<meta itemprop="duration" content="PT64M12S">'), 3852);
  assert.equal(S.editorDuration('{"lengthSeconds":"123"}'), 0);
});

test('ida e volta literal preserva numeração, pontuação, tradução, seção vazia e metadados', () => {
  const text = S.lessonsToText(base, true);
  let section = '';
  const back = [];
  for (const item of S.parseLessonsText(text)) {
    if (item.type === 'section') section = item.title;
    else back.push(S.editorLesson(item, base.lessons.find((l) => l.videoId === item.videoId), section));
  }
  assert.deepEqual(plain(back), base.lessons);
  const lesson = S.editorLesson({ type: 'video', title: 'Outro', titlePt: '' }, a, '');
  assert.deepEqual(plain(lesson), { ...a, title: 'Outro', titlePt: '', section: '' });
  assert.deepEqual(plain(S.editorLesson(S.parseLessonsText(a.videoId)[0], a, 'A')), a);
  const fresh = S.editorLesson({ videoId: b.videoId, length: 124 }, null, 'A', 12);
  assert.ok(fresh.id);
  assert.equal(fresh.added, 12);
  assert.equal(fresh.d, 124);
});

test('salvar sobre a última versão mantém metadados, novas aulas e mudanças compatíveis das duas abas', () => {
  const draft = { ...base, title: 'Meu curso', lessons: [c, { ...a, title: 'Nova' }] };
  delete draft.track;
  const extra = { videoId: 'ddddddddddd', title: 'Extra', added: 8 };
  const remote = { ...base, description: 'Da outra aba', lessons: [{ ...a, d: 142, other: 7 }, b, c, extra] };
  const saved = S.mergeEditorModule(base, draft, remote, 50);
  assert.deepEqual(plain(saved), { ...draft, description: remote.description, updatedAt: 50,
    lessons: [c, { ...a, d: 142, other: 7, title: 'Nova' }, extra] });
  assert.equal(remote.lessons[0].title, a.title);
  assert.equal(base.lessons.length, 3);
  const inserted = { ...base, lessons: [a, extra, b, c] };
  assert.deepEqual(plain(S.mergeEditorModule(base, { ...base, title: 'Novo' }, inserted).lessons), inserted.lessons);
  assert.deepEqual(plain(S.mergeEditorModule(base, inserted, { ...base, title: 'Novo' }).lessons), inserted.lessons);
});

test('preserva reordenação e remoção remotas e não apaga edições em conflito', () => {
  const remote = { ...base, lessons: [c, a] };
  assert.deepEqual(plain(S.mergeEditorModule(base, { ...base, title: 'Novo' }, remote).lessons), [c, a]);
  assert.throws(() => S.mergeEditorModule(base, base, null), /excluiu/);
  assert.throws(() => S.mergeEditorModule(base, { ...base, title: 'Aqui' }, { ...base, title: 'Lá' }), /Outra aba/);
  assert.throws(() => S.mergeEditorModule(base, { ...base, lessons: [b, c] }, { ...base, lessons: [{ ...a, title: 'Editada' }, b, c] }), /Outra aba/);
  assert.throws(() => S.mergeEditorModule(base, { ...base, lessons: [b, a, c] }, { ...base, lessons: [c, b, a] }), /Outra aba/);
});

test('dois editores gravando juntos preservam a inclusão e o título sob a mesma trava', async () => {
  const options = { navigator: { locks: fakeLocks() }, store: { modules: [base] }, delay: 5 };
  const one = loadShared(options).YTK, two = loadShared(options).YTK;
  const extra = { videoId: 'ddddddddddd', title: 'Extra' };
  await Promise.all([
    one.updateModules(([m]) => [one.mergeEditorModule(base, { ...base, lessons: [...base.lessons, extra] }, m)]),
    two.updateModules(([m]) => [two.mergeEditorModule(base, { ...base, title: 'Novo' }, m)])
  ]);
  assert.equal(options.store.modules[0].title, 'Novo');
  assert.deepEqual(options.store.modules[0].lessons, [...base.lessons, extra]);
});

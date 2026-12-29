import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();

test('parseVideoId aceita os formatos comuns de link', () => {
  const id = 'dQw4w9WgXcQ';
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}`,
    `https://www.youtube.com/watch?v=${id}&list=PL123&t=30`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`
  ]) assert.equal(YTK.parseVideoId(url), id, url);
  assert.equal(YTK.parseVideoId('https://example.com'), null);
});

test('parseLessonsText lê seções, markdown, pipe e tradução', () => {
  const r = YTK.parseLessonsText([
    '## Introdução',
    '- [Vectors](https://youtu.be/exe-pl_0001) (Vetores)',
    'Aula 2 | https://youtu.be/exe-pl_0003',
    'https://www.youtube.com/watch?v=exe-pl_0004',
    '',
    '## Parte 2',
    'https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab'
  ].join('\n'));
  const items = r.items || r;
  const videos = items.filter((i) => i.type === 'video');
  assert.deepEqual([...items.filter((i) => i.type === 'section').map((s) => s.title)], ['Introdução', 'Parte 2']);
  assert.equal(items[0].type, 'section');
  assert.equal(videos.length, 3);
  assert.equal(videos[0].title, 'Vectors');
  assert.equal(videos[0].titlePt, 'Vetores');
  assert.equal(videos[1].title, 'Aula 2');
  assert.equal(videos[2].title, '');
  assert.ok(items.some((i) => i.type === 'playlist'));
});

test('lessonsToText e parseLessonsText fazem ida e volta sem perder nada', () => {
  const lessons = [
    { videoId: 'exe-pl_0001', title: 'Vectors', titlePt: 'Vetores', section: 'Álgebra' },
    { videoId: 'exe-pl_0003', title: 'Linear combinations, span (and basis)', titlePt: '', section: 'Álgebra' },
    { videoId: 'exe-pl_0004', title: 'Matrices', titlePt: 'Matrizes', section: 'Outra' }
  ];
  const back = YTK.parseLessonsText(YTK.lessonsToText({ lessons }));
  let section = '';
  const vids = [];
  for (const i of back.items || back) {
    if (i.type === 'section') section = i.title;
    if (i.type === 'video') vids.push([i.videoId, i.title, i.titlePt || '', section]);
  }
  assert.deepEqual(vids, lessons.map((l) => [l.videoId, l.title, l.titlePt, l.section]));
});

test('formatTime e formatDuration', () => {
  assert.equal(YTK.formatTime(0), '0:00');
  assert.equal(YTK.formatTime(75), '1:15');
  assert.equal(YTK.formatTime(3725), '1:02:05');
  assert.ok(typeof YTK.formatDuration(5400) === 'string');
});

test('normalizeChannelUrl aceita @handle e links', () => {
  assert.equal(YTK.normalizeChannelUrl('@canalexemplo'), 'https://www.youtube.com/@canalexemplo');
  assert.equal(YTK.normalizeChannelUrl('https://www.youtube.com/@CanalExemplo/videos'), 'https://www.youtube.com/@CanalExemplo');
});

test('streak conta dias seguidos até hoje', () => {
  const today = YTK.todayKey();
  const d = new Date(); d.setDate(d.getDate() - 1);
  const y = YTK.todayKey(d);
  assert.equal(YTK.streak({ [today]: 600, [y]: 600 }), 2);
  assert.equal(YTK.streak({}), 0);
});

test('progresso e anotações salvam e removem no storage', async () => {
  await YTK.setProgress('abcdefghijk', { t: 30, d: 100 });
  const p = await YTK.getProgress('abcdefghijk');
  assert.equal(p.t, 30);
  await YTK.setNotes('abcdefghijk', { title: 'x', items: [{ id: '1', t: 1, text: 'oi' }] });
  assert.equal((await YTK.getNotes('abcdefghijk')).items.length, 1);
  await YTK.setNotes('abcdefghijk', { title: 'x', items: [] });
  const empty = await YTK.getNotes('abcdefghijk');
  assert.ok(!empty || !empty.items || empty.items.length === 0);
});

test('títulos com colchetes e traduções com parênteses sobrevivem à edição', () => {
  const lessons = [
    { videoId: 'exe-pl_0002', title: '[1h] Aula de abertura', titlePt: 'Introdução aos LLMs (palestra de 1 h)', section: '' },
    { videoId: 'exe-pl_0005', title: "Let's cook: do zero, passo a passo.", titlePt: 'Vamos construir um GPT', section: '' },
    { videoId: 'exe-pl_0006', title: 'Weird ](title) [x]', titlePt: 'a) b', section: '' }
  ];
  const vids = YTK.parseLessonsText(YTK.lessonsToText({ lessons })).filter((i) => i.type === 'video');
  assert.equal(vids[0].title, '[1h] Aula de abertura');
  assert.equal(vids[0].titlePt, 'Introdução aos LLMs (palestra de 1 h)');
  assert.equal(vids[1].titlePt, 'Vamos construir um GPT');
  assert.equal(vids[2].videoId, 'exe-pl_0006');
  assert.equal(vids[2].titlePt, 'a) b');
  assert.match(vids[2].title, /^Weird \] \(title\) \[x\]$/);
});

test('linha markdown com colchetes no texto e link de playlist', () => {
  const r = YTK.parseLessonsText('- [Curso [completo]](https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab)');
  assert.equal(r[0].type, 'playlist');
  assert.equal(r[0].title, 'Curso [completo]');
});

test('safeAvatar: foto de canal só dos servidores do YouTube e do Google', () => {
  for (const ok of ['https://yt3.ggpht.com/a=s88', 'https://yt3.googleusercontent.com/x', 'https://i.ytimg.com/a.jpg']) assert.equal(YTK.safeAvatar(ok), ok);
  for (const bad of ['', null, undefined, 'nada', 'http://yt3.ggpht.com/a', 'https://exemplo.com/a.png', 'https://ggpht.com.exemplo.com/a', 'https://falsoggpht.com/a', 'https://yt3.ggpht.com:8443/a', 'javascript:alert(1)', 'data:image/png;base64,AA']) assert.equal(YTK.safeAvatar(bad), '');
});

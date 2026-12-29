import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadShared, fakeLocks } from './helpers.mjs';

const mods = [
  { id: 'a', title: 'Álgebra', track: 'Matemática', lessons: [] },
  { id: 'b', title: 'Teoria', track: 'Música', lessons: [] },
  { id: 'c', title: 'Prática', track: 'Música', lessons: [] },
  { id: 'd', title: 'Antigo', archived: true, lessons: [] }
];
const video = { videoId: 'estudos0001', title: 'Desenho' };

test('ajuste antigo mantém preferências e ativa o novo botão por padrão', async () => {
  const { YTK } = loadShared({ store: { settings: { homePanel: false } } });
  assert.equal((await YTK.getSettings()).quickAdd, true);
  assert.equal(YTK.SETTINGS_META.filter((x) => x.key === 'quickAdd').length, 1);
  await YTK.setSettings({ quickAdd: false });
  assert.equal((await YTK.getSettings()).homePanel, false);
  assert.equal((await YTK.getSettings()).quickAdd, false);
});

test('último primeiro, por trilha, sem repetir nem listar arquivados, busca sem acentos', () => {
  const { YTK } = loadShared();
  const groups = (id, q) => structuredClone(YTK.quickAddGroups(mods, id, q).map((g) => [g.name, g.modules.map((m) => m.id)]));
  assert.deepEqual(groups('c'), [['Último usado', ['c']], ['Matemática', ['a']], ['Música', ['b']]]);
  assert.deepEqual(groups('d', 'musica'), [['Música', ['b', 'c']]]);
  assert.deepEqual(groups('b', '  ALGEBRA  '), [['Matemática', ['a']]]);
});

test('duas abas adicionam sem perder aulas e Desfazer preserva a outra adição', async () => {
  const options = { store: { modules: structuredClone(mods) }, navigator: { locks: fakeLocks() }, delay: 4 };
  const { YTK: a, store } = loadShared(options);
  const { YTK: b } = loadShared(options);
  const [added] = await Promise.all([
    a.quickAddLesson(video, 'a'), b.quickAddLesson({ ...video, videoId: 'estudos0002' }, 'a')
  ]);
  assert.equal(store.modules[0].lessons.length, 2);
  assert.equal(store.quickAddLast, 'a');
  assert.ok(store.modules[0].lessons[0].added);
  assert.equal((await b.quickAddLesson(video, 'a')).duplicate, true);
  assert.equal(await a.quickAddLesson(video, 'd'), null);
  assert.equal(await b.quickAddLesson(video, 'removido'), null);
  await a.updateModules((list) => a.undoQuickAdd(list, added));
  assert.deepEqual(store.modules[0].lessons.map((l) => l.videoId), ['estudos0002']);
  assert.equal(a.undoQuickAdd(store.modules, added), null);
});

test('Desfazer remove o módulo criado só se continuar vazio e sem alterações', async () => {
  const { YTK, store } = loadShared();
  const result = await YTK.quickAddLesson(video, null, 'Novo');
  assert.equal(YTK.undoQuickAdd(store.modules, result).length, 0);
  store.modules[0].title = 'Renomeado';
  assert.equal(YTK.undoQuickAdd(store.modules, result)[0].title, 'Renomeado');
  await YTK.quickAddLesson({ ...video, videoId: 'estudos0002' }, result.id);
  assert.equal(YTK.undoQuickAdd(store.modules, result)[0].lessons[0].videoId, 'estudos0002');
});

test('playlist separa recomendações, reconhece continuação antiga e detecta token ausente', () => {
  const { YTK } = loadShared();
  const items = [{ playlistVideoRenderer: video }];
  const page = YTK.playlistPage({
    extra: { continuationItemRenderer: { continuationCommand: { token: 'outra' } } },
    contents: { playlistVideoListRenderer: { contents: items, continuations: [{ nextContinuationData: { continuation: 'mais' } }] } }
  });
  assert.equal(page.items, items);
  assert.equal(page.token, 'mais');
  assert.equal(YTK.playlistPage({ continuationItems: [{ continuationItemRenderer: {} }] }).incomplete, true);
  const mod = YTK.quickModule('Curso', { videos: [{ ...video, length: 61 }], channelUrl: '@escola' });
  assert.equal(mod.channelUrl, 'https://www.youtube.com/@escola');
  assert.equal(mod.lessons[0].d, 61);
});

test('continuação repetida e limite de 50 páginas preservam aulas e sinalizam importação parcial', async () => {
  const { YTK } = loadShared();
  for (const repeat of [true, false]) {
    let calls = 0;
    const page = (n) => [
      { playlistVideoRenderer: { videoId: String(n).padStart(11, '0'), title: { simpleText: 'Aula ' + n } } },
      { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: repeat ? 'mais' : 't' + n } } } }
    ];
    const fetch = async (path, options) => {
      if (path.startsWith('/playlist?')) {
        const data = { playlistVideoListRenderer: { contents: page(1) } };
        return { ok: true, text: async () => 'var ytInitialData = ' + JSON.stringify(data) + ';' };
      }
      assert.ok(path.startsWith('/youtubei/v1/browse'));
      assert.equal(options.credentials, 'same-origin');
      calls++;
      return { ok: true, json: async () => ({ continuationItems: page(calls + 1) }) };
    };
    const ctx = vm.createContext({ YTK, fetch, AbortSignal });
    vm.runInContext(readFileSync(new URL('../src/yt.js', import.meta.url), 'utf8'), ctx);
    const progress = [];
    const result = await ctx.YTKYT.fetchPlaylist('curso', (n) => progress.push(n));
    assert.equal(calls, repeat ? 1 : 49);
    assert.equal(result.incomplete, true);
    assert.equal(result.videos.length, calls + 1);
    assert.equal(progress.at(-1), calls);
  }
});

// Formato que o YouTube usava em 12/2026: vídeos em lockupViewModel e continuação em continuationItemViewModel.
const lockup = (id) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } });
const nextPage = (token) => ({ continuationItemViewModel: { continuationCommand: { innertubeCommand: { continuationCommand: { token } } } } });

test('playlist no formato novo: acha a próxima página ao lado dos vídeos', () => {
  const { YTK } = loadShared();
  const data = { contents: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: [lockup('a'), lockup('b'), nextPage('T1')] } }] } } };
  const page = YTK.playlistPage(data);
  assert.equal(page.token, 'T1');
  assert.equal(page.incomplete, false);
  assert.equal(page.items.length, 3);
});

test('playlist que cabe numa página: a continuação de recomendações não conta', () => {
  const { YTK } = loadShared();
  const data = { contents: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: [lockup('a')] } }, nextPage('RECOMENDADOS')] } } };
  const page = YTK.playlistPage(data);
  assert.equal(page.token, undefined);
  assert.equal(page.incomplete, false);
});

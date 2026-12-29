import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 14, 15, 0);
const CH = 'UCabcdefghijklmnopqrstuv'; // 24 caracteres
const vid = (n) => ('vid' + n).padEnd(11, 'x');

function feed(entries) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
 <title>Canal</title>
 ${entries.map((e) => `<entry>
  <id>yt:video:${e.id}</id>
  <yt:videoId>${e.id}</yt:videoId>
  <title>${e.title}</title>
  <link rel="alternate" href="https://www.youtube.com/${e.short ? 'shorts/' : 'watch?v='}${e.id}"/>
  <published>${new Date(e.pub).toISOString()}</published>
 </entry>`).join('\n')}
</feed>`;
}

const mods = () => [
  { id: 'm1', title: 'Álgebra', channelUrl: 'https://www.youtube.com/@Prof', channelName: 'Prof', lessons: [{ id: 'a', videoId: vid(1), title: 'Aula 1' }] },
  { id: 'm2', title: 'Funções', channelUrl: 'youtube.com/@prof', lessons: [] },
  { id: 'm3', title: 'Velho', channelUrl: 'https://www.youtube.com/@outro', archived: true, lessons: [] },
  { id: 'm4', title: 'Sem canal', lessons: [] }
];

test('channelKey, channelIdFromUrl e extractChannelId', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.channelKey('@Prof'), 'https://www.youtube.com/@prof');
  assert.equal(YTK.channelKey('https://www.youtube.com/@Prof/videos'), 'https://www.youtube.com/@prof');
  assert.equal(YTK.channelKey(''), '');
  assert.equal(YTK.channelIdFromUrl('https://www.youtube.com/channel/' + CH), CH);
  assert.equal(YTK.channelIdFromUrl('https://www.youtube.com/@prof'), '');
  assert.equal(YTK.extractChannelId(`<html><link rel="canonical" href="https://www.youtube.com/channel/${CH}"></html>`), CH);
  assert.equal(YTK.extractChannelId(`<meta itemprop="identifier" content="${CH}">`), CH);
  assert.equal(YTK.extractChannelId(`var ytInitialData = {"metadata":{"channelMetadataRenderer":{"title":"x","externalId":"${CH}"}}}`), CH);
  // id solto no HTML (um canal recomendado) não serve
  const OTHER = 'UCzyxwvutsrqponmlkjihgfe';
  assert.equal(YTK.extractChannelId(`{"browseId":"${OTHER}","channelId":"${OTHER}","externalId":"${OTHER}"}`), '');
  // fontes que discordam: não arrisca
  assert.equal(YTK.extractChannelId(`<link rel="canonical" href="https://www.youtube.com/channel/${CH}"><meta itemprop="identifier" content="${OTHER}">`), '');
  assert.equal(YTK.extractChannelId(`<link rel="canonical" href="https://www.youtube.com/channel/${CH}"><meta property="og:url" content="https://www.youtube.com/channel/${CH}">`), CH);
  assert.equal(YTK.extractChannelId('<html>nada</html>'), '');
  assert.equal(YTK.extractChannelId(null), '');
});

test('parseChannelFeed lê vídeos, títulos com entidades e Shorts', () => {
  const { YTK } = loadShared();
  const xml = feed([
    { id: vid(2), title: 'Frações &amp; porcentagem &#8211; &quot;fácil&quot;', pub: NOW - DAY },
    { id: vid(3), title: 'Um short', pub: NOW - 2 * DAY, short: true }
  ]);
  const r = plain(YTK.parseChannelFeed(xml));
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { videoId: vid(2), title: 'Frações & porcentagem – "fácil"', published: NOW - DAY, short: false });
  assert.equal(r[1].short, true);
  assert.deepEqual(plain(YTK.parseChannelFeed('<feed><entry><yt:videoId>curto</yt:videoId></entry></feed>')), []);
  // feed válido sem vídeos é lista vazia; resposta que não é feed (ou cortada) é falha
  assert.deepEqual(plain(YTK.parseChannelFeed(feed([]))), []);
  assert.equal(YTK.parseChannelFeed(''), null);
  assert.equal(YTK.parseChannelFeed('<!doctype html><html>erro</html>'), null);
  assert.equal(YTK.parseChannelFeed(xml.slice(0, xml.length - 20)), null);
});

test('newsChannels junta módulos do mesmo canal e ignora arquivados e sem canal', () => {
  const { YTK } = loadShared();
  const r = plain(YTK.newsChannels(mods()));
  assert.deepEqual(Object.keys(r), ['https://www.youtube.com/@prof']);
  assert.deepEqual(r['https://www.youtube.com/@prof'].moduleIds, ['m1', 'm2']);
  assert.equal(r['https://www.youtube.com/@prof'].name, 'Prof');
});

test('cleanNews aceita dados vazios ou estranhos', () => {
  const { YTK } = loadShared();
  assert.deepEqual(plain(YTK.cleanNews(undefined)), { channels: {}, items: [], dismissed: [] });
  const r = plain(YTK.cleanNews({ channels: { a: { id: 'x', checkedAt: '5' }, b: null }, items: [{ videoId: 'ruim' }, null], dismissed: ['ruim', vid(9)] }));
  assert.deepEqual(r.channels, { a: { id: '', checkedAt: 5, known: null, fails: 0 } });
  assert.deepEqual(r.items, []);
  assert.deepEqual(r.dismissed, [vid(9)]);
});

test('newsDue: nunca lidos primeiro, espera 6 h e espera mais depois de falhas', () => {
  const { YTK } = loadShared();
  const chans = { a: {}, b: {}, c: {}, d: {} };
  const st = { channels: {
    a: { checkedAt: NOW - 7 * 3600000, known: [] },
    b: { checkedAt: NOW - 3600000, known: [] },
    c: { checkedAt: NOW - 7 * 3600000, known: [], fails: 1 }
  } };
  assert.deepEqual(plain(YTK.newsDue(chans, st, NOW)), ['d', 'a']);
  assert.deepEqual(plain(YTK.newsDue(chans, st, NOW + 6 * 3600000)), ['d', 'a', 'c', 'b']);
  assert.deepEqual(plain(YTK.newsDue(chans, st, NOW, 1)), ['d']);
});

test('newsMerge: primeira leitura só conhece; depois avisa o que é novo', () => {
  const { YTK } = loadShared();
  const key = 'https://www.youtube.com/@prof';
  const first = [{ videoId: vid(5), title: 'Antigo', published: NOW - DAY }];
  let r = YTK.newsMerge(null, key, CH, first, mods(), NOW);
  assert.equal(r.added, 0);
  assert.deepEqual(plain(r.state.channels[key]), { id: CH, checkedAt: NOW, known: [vid(5)], fails: 0 });

  const entries = [
    { videoId: vid(6), title: 'Novo', published: NOW - 3600000 },
    { videoId: vid(7), title: 'Short', published: NOW, short: true },
    { videoId: vid(1), title: 'Já é aula', published: NOW },
    { videoId: vid(8), title: 'Velho demais', published: NOW - 40 * DAY },
    { videoId: vid(5), title: 'Antigo', published: NOW - DAY }
  ];
  r = YTK.newsMerge(r.state, key, CH, entries, mods(), NOW + 1000);
  assert.equal(r.added, 1);
  assert.deepEqual(plain(r.state.items), [{ videoId: vid(6), title: 'Novo', published: NOW - 3600000, channel: key, foundAt: NOW + 1000 }]);
  assert.ok(r.state.channels[key].known.includes(vid(6)));
  // de novo: não repete
  r = YTK.newsMerge(r.state, key, CH, entries, mods(), NOW + 2000);
  assert.equal(r.added, 0);
  assert.equal(r.state.items.length, 1);
});

test('newsMerge: falha conta e mantém o que sabia', () => {
  const { YTK } = loadShared();
  const key = 'k';
  let r = YTK.newsMerge({ channels: { k: { id: CH, checkedAt: 1, known: [vid(1)] } } }, key, '', null, [], NOW);
  assert.deepEqual(plain(r.state.channels.k), { id: CH, checkedAt: NOW, known: [vid(1)], fails: 1 });
  r = YTK.newsMerge(r.state, key, CH, [], [], NOW + 1);
  assert.equal(r.state.channels.k.fails, 0);
});

test('newsVisible e newsDismiss', () => {
  const { YTK } = loadShared();
  const key = 'https://www.youtube.com/@prof';
  const st = { items: [
    { videoId: vid(6), title: 'Novo', published: NOW - DAY, channel: key },
    { videoId: vid(7), title: 'Mais novo', published: NOW - 3600000, channel: key },
    { videoId: vid(1), title: 'Já virou aula', published: NOW, channel: key },
    { videoId: vid(8), title: 'Canal arquivado', published: NOW, channel: 'https://www.youtube.com/@outro' },
    { videoId: vid(9), title: 'Expirou', published: NOW - 31 * DAY, channel: key }
  ] };
  const v = plain(YTK.newsVisible(st, mods(), NOW));
  assert.deepEqual(v.map((x) => x.videoId), [vid(7), vid(6)]);
  assert.deepEqual(v[0].moduleIds, ['m1', 'm2']);
  assert.equal(v[0].channelName, 'Prof');
  const d = YTK.newsDismiss(st, [vid(7)]);
  assert.deepEqual(plain(YTK.newsVisible(d, mods(), NOW)).map((x) => x.videoId), [vid(6)]);
  assert.deepEqual(plain(d.dismissed), [vid(7)]);
  // dispensado não volta pelo feed
  const again = YTK.newsMerge({ ...plain(d), channels: { [key]: { known: [] } } }, key, CH, [{ videoId: vid(7), title: 'x', published: NOW }], mods(), NOW);
  assert.equal(again.added, 0);
});

test('newsAgoText', () => {
  const { YTK } = loadShared();
  const now = new Date(2026, 11, 14, 10).getTime();
  assert.equal(YTK.newsAgoText(new Date(2026, 11, 14, 1).getTime(), now), 'hoje');
  assert.equal(YTK.newsAgoText(new Date(2026, 11, 13, 23).getTime(), now), 'ontem');
  assert.equal(YTK.newsAgoText(new Date(2026, 11, 10, 9).getTime(), now), 'há 4 dias');
});

test('addVideoLesson põe a aula no fim, marcada, sem repetir', () => {
  const { YTK } = loadShared();
  const list = [{ id: 'm1', title: 'A', lessons: [{ id: 'a', videoId: vid(1), section: 'Parte 2' }] }, { id: 'm2', lessons: [] }];
  const r = YTK.addVideoLesson(list, 'm1', { videoId: vid(2), title: 'Nova' }, NOW);
  assert.equal(r.module.lessons.length, 2);
  assert.equal(r.module.lessons[1].title, 'Nova');
  assert.equal(r.module.lessons[1].section, 'Parte 2');
  assert.equal(r.module.lessons[1].added, NOW);
  assert.equal(list[0].lessons.length, 1); // não altera a lista recebida
  assert.equal(YTK.addVideoLesson(r.modules, 'm1', { videoId: vid(2) }, NOW).module.lessons.length, 2);
  assert.equal(YTK.addVideoLesson(list, 'nada', { videoId: vid(2) }, NOW).module, null);
});

test('atualizar um pacote mantém as aulas que você adicionou', () => {
  const { YTK } = loadShared();
  const pack = { id: 'p1', title: 'Pacote', lessons: [{ id: 'x', videoId: vid(1) }] };
  let { modules } = YTK.mergeModules([], [pack], NOW);
  modules = YTK.addVideoLesson(modules, 'p1', { videoId: vid(2), title: 'Minha' }, NOW).modules;
  const updated = { ...pack, lessons: [{ id: 'x', videoId: vid(1) }, { id: 'y', videoId: vid(3) }] };
  const r = YTK.mergeModules(modules, [updated], NOW + 1);
  assert.deepEqual(plain(r.modules[0].lessons.map((l) => l.videoId)), [vid(1), vid(3), vid(2)]);
  // se o pacote passar a ter o mesmo vídeo, não duplica
  const r2 = YTK.mergeModules(r.modules, [{ ...pack, lessons: [{ id: 'z', videoId: vid(2) }] }], NOW + 2);
  assert.deepEqual(plain(r2.modules[0].lessons.map((l) => l.videoId)), [vid(2)]);
});

test('getNews e updateNews gravam na chave news', async () => {
  const { YTK, store } = loadShared();
  assert.deepEqual(plain(await YTK.getNews()), { channels: {}, items: [], dismissed: [] });
  await YTK.updateNews((st) => YTK.newsDismiss(st, [vid(4)]));
  assert.deepEqual(plain(store.news.dismissed), [vid(4)]);
  assert.equal(YTK.DEFAULT_SETTINGS.channelNews, true);
});

test('revisão: feed inválido não vira primeira leitura vazia', () => {
  const { YTK } = loadShared();
  const key = 'https://www.youtube.com/@prof';
  // resposta HTML na primeira leitura conta como falha, e a leitura seguinte é a primeira de verdade
  let r = YTK.newsMerge(null, key, CH, YTK.parseChannelFeed('<html>consentimento</html>'), mods(), NOW);
  assert.equal(r.state.channels[key].known, null);
  assert.equal(r.state.channels[key].fails, 1);
  r = YTK.newsMerge(r.state, key, CH, [{ videoId: vid(6), title: 'De ontem', published: NOW - DAY }], mods(), NOW + 1);
  assert.equal(r.added, 0);
});

test('revisão: depois de 3 falhas esquece o id achado na página', () => {
  const { YTK } = loadShared();
  let st = { channels: { k: { id: CH, checkedAt: 0, known: [], fails: 1 } } };
  st = YTK.newsMerge(st, 'k', CH, null, [], NOW).state;
  assert.equal(st.channels.k.id, CH);
  st = YTK.newsMerge(st, 'k', CH, null, [], NOW).state;
  assert.equal(st.channels.k.id, '');
  assert.equal(st.channels.k.fails, 3);
});

test('revisão: o mesmo canal por outro link aproveita os vídeos conhecidos', () => {
  const { YTK } = loadShared();
  const a = 'https://www.youtube.com/@a';
  const b = 'https://www.youtube.com/@b';
  const st = { channels: { [a]: { id: CH, checkedAt: NOW - DAY, known: [vid(1)] } }, items: [] };
  const ms = [{ id: 'm1', title: 'M', channelUrl: '@b', lessons: [] }];
  // trocou @a por @b: o vídeo publicado na troca ainda é avisado
  const r = YTK.newsMerge(st, b, CH, [{ videoId: vid(2), title: 'Na troca', published: NOW }, { videoId: vid(1), title: 'Velho', published: NOW - DAY }], ms, NOW);
  assert.equal(r.added, 1);
  assert.deepEqual(plain(r.state.channels[b].known).sort(), [vid(1), vid(2)].sort());
});

test('revisão: aviso de um link aparece para todos os módulos do mesmo canal', () => {
  const { YTK } = loadShared();
  const a = 'https://www.youtube.com/@a';
  const c = 'https://www.youtube.com/channel/' + CH.toLowerCase();
  const ms = [
    { id: 'm1', title: 'Por @', channelUrl: '@a', channelName: 'Canal', lessons: [] },
    { id: 'm2', title: 'Por id', channelUrl: 'https://www.youtube.com/channel/' + CH, lessons: [] }
  ];
  const st = { channels: { [a]: { id: CH, known: [] }, [c]: { id: CH, known: [] } }, items: [{ videoId: vid(5), title: 'Novo', published: NOW, channel: a }] };
  const v = plain(YTK.newsVisible(st, ms, NOW));
  assert.equal(v.length, 1);
  assert.deepEqual(v[0].moduleIds, ['m1', 'm2']);
  assert.equal(v[0].channelName, 'Canal');
  // o módulo de @a arquivado: o aviso continua, pelo outro link do mesmo canal
  const v2 = plain(YTK.newsVisible(st, [{ ...ms[0], archived: true }, ms[1]], NOW));
  assert.deepEqual(v2[0].moduleIds, ['m2']);
});

test('revisão: avisos de canal arquivado não tomam o lugar dos visíveis', () => {
  const { YTK } = loadShared();
  const old = 'https://www.youtube.com/@outro';
  const key = 'https://www.youtube.com/@prof';
  const items = [];
  for (let i = 0; i < 30; i++) items.push({ videoId: ('arq' + i).padEnd(11, 'y'), title: 'x', published: NOW - 3600000, channel: old });
  // um aviso que já virou aula também sai
  items.push({ videoId: vid(1), title: 'Já é aula', published: NOW, channel: key });
  const st = { channels: { [old]: { id: '', known: [] }, [key]: { id: CH, known: [] } }, items };
  const r = YTK.newsMerge(st, key, CH, [{ videoId: vid(6), title: 'Ativo', published: NOW - DAY }], mods(), NOW);
  assert.equal(r.state.items.length, 30);
  assert.equal(r.state.items.some((x) => x.videoId === vid(1)), false);
  assert.deepEqual(plain(YTK.newsVisible(r.state, mods(), NOW)).map((x) => x.videoId), [vid(6)]);
});

test('revisão: newsApply junta várias leituras sobre o estado atual', () => {
  const { YTK } = loadShared();
  const key = 'https://www.youtube.com/@prof';
  // outra aba dispensou o vídeo e leu outro canal enquanto esta lia
  const cur = { channels: { [key]: { id: CH, known: [] }, x: { id: '', checkedAt: NOW, known: [vid(9)] } }, items: [], dismissed: [vid(6)] };
  const r = YTK.newsApply(cur, [{ key, id: CH, entries: [{ videoId: vid(6), title: 'a', published: NOW }, { videoId: vid(7), title: 'b', published: NOW }] }], mods(), NOW);
  assert.deepEqual(plain(r.state.items).map((x) => x.videoId), [vid(7)]);
  assert.deepEqual(plain(r.state.channels.x.known), [vid(9)]);
  assert.equal(r.added, 1);
});

test('revisão: dois dispensar ao mesmo tempo gravam os dois', async () => {
  const { YTK, store } = loadShared();
  await Promise.all([YTK.updateNews((st) => YTK.newsDismiss(st, [vid(1)])), YTK.updateNews((st) => YTK.newsDismiss(st, [vid(2)]))]);
  assert.deepEqual(plain(store.news.dismissed).sort(), [vid(1), vid(2)]);
});

test('revisão: marca de aula sua passa para a aula do pacote com o mesmo vídeo', () => {
  const { YTK } = loadShared();
  const pack = { id: 'p1', title: 'Pacote', lessons: [{ id: 'x', videoId: vid(1) }] };
  let { modules } = YTK.mergeModules([], [pack], NOW);
  modules = YTK.addVideoLesson(modules, 'p1', { videoId: vid(2), title: 'Minha' }, NOW).modules;
  // versão 2 do pacote incorpora o vídeo; versão 3 tira
  let r = YTK.mergeModules(modules, [{ ...pack, lessons: [{ id: 'x', videoId: vid(1) }, { id: 'y', videoId: vid(2) }] }], NOW + 1);
  assert.equal(r.modules[0].lessons.length, 2);
  assert.equal(r.modules[0].lessons[1].added, NOW);
  r = YTK.mergeModules(r.modules, [pack], NOW + 2);
  assert.deepEqual(plain(r.modules[0].lessons.map((l) => l.videoId)), [vid(1), vid(2)]);
});

test('revisão 2: link que passa a levar a outro canal começa do zero', () => {
  const { YTK } = loadShared();
  const key = 'https://www.youtube.com/@prof';
  const NEW = 'UCnovonovonovonovonovono';
  let st = { channels: { [key]: { id: CH, checkedAt: 0, known: [vid(1)], fails: 2 } }, items: [{ videoId: vid(2), title: 'Do antigo', published: NOW, channel: key }] };
  st = YTK.newsMerge(st, key, CH, null, mods(), NOW).state; // 3ª falha: esquece o id, guarda o último
  assert.equal(st.channels[key].id, '');
  assert.equal(st.channels[key].lastId, CH);
  const r = YTK.newsMerge(st, key, NEW, [{ videoId: vid(3), title: 'Antigo do novo dono', published: NOW - DAY }], mods(), NOW + 1);
  assert.equal(r.added, 0); // primeira leitura do novo canal: só conhece
  assert.equal(r.state.items.some((x) => x.videoId === vid(2)), false);
  assert.equal(r.state.channels[key].id, NEW);
  assert.equal('lastId' in r.state.channels[key], false);
  // mesmo id de antes: segue normal
  const same = YTK.newsMerge(st, key, CH, [{ videoId: vid(4), title: 'Novo', published: NOW }], mods(), NOW + 1);
  assert.equal(same.added, 1);
});

test('revisão 2: o corte do lote vem depois de resolver os apelidos', () => {
  const { YTK } = loadShared();
  const prof = 'https://www.youtube.com/@prof';
  const old = 'https://www.youtube.com/@old';
  const neu = 'https://www.youtube.com/@new';
  const OTHER = 'UCoutrooutrooutrooutroou';
  const items = [];
  for (let i = 0; i < 29; i++) items.push({ videoId: ('p' + i).padEnd(11, 'z'), title: 'x', published: NOW - 3600000, channel: prof });
  items.push({ videoId: vid(8), title: 'De ontem', published: NOW - DAY, channel: old });
  const st = { channels: { [prof]: { id: CH, known: [] }, [old]: { id: OTHER, known: [] }, [neu]: { id: '', checkedAt: 0, known: null, fails: 1 } }, items };
  const ms = [...mods(), { id: 'm9', title: 'Novo nome', channelUrl: '@new', lessons: [] }];
  const r = YTK.newsApply(st, [
    { key: prof, id: CH, entries: [{ videoId: vid(6), title: 'Dois dias', published: NOW - 2 * DAY }] },
    { key: neu, id: OTHER, entries: [{ videoId: vid(8), title: 'De ontem', published: NOW - DAY }] }
  ], ms, NOW);
  assert.equal(r.state.items.length, 30);
  assert.equal(YTK.newsVisible(r.state, ms, NOW).some((x) => x.videoId === vid(8)), true);
});

test('revisão 2: extractChannelId recusa fontes conflitantes do mesmo tipo e lê o objeto de metadados', () => {
  const { YTK } = loadShared();
  const B = 'UCbbbbbbbbbbbbbbbbbbbbbb';
  assert.equal(YTK.extractChannelId(`<meta itemprop="identifier" content="${CH}"><meta itemprop="channelId" content="${B}">`), '');
  const meta = (id) => `{"metadata":{"channelMetadataRenderer":{"description":"chaves {} e \\"aspas\\"","avatar":{"thumbnails":[{"url":"x"}]},"externalId":"${id}","owner":{"externalId":"${B}"}}}}`;
  assert.equal(YTK.extractChannelId(meta(CH)), CH);
  assert.equal(YTK.extractChannelId(`<link rel="canonical" href="https://www.youtube.com/channel/${CH}">` + meta(B)), '');
  assert.equal(YTK.extractChannelId(`<link rel="canonical" href="https://www.youtube.com/channel/${CH}">` + meta(CH)), CH);
});

test('revisão 2: links do mesmo canal juntam o que conhecem e ficam em dia juntos', () => {
  const { YTK } = loadShared();
  const a = 'https://www.youtube.com/@a';
  const b = 'https://www.youtube.com/@b';
  const c = 'https://www.youtube.com/@c';
  const st = { channels: { [a]: { id: CH, checkedAt: 1, known: [vid(1)] }, [b]: { id: CH, checkedAt: 1, known: [vid(1), vid(2)] } }, items: [] };
  const ms = [{ id: 'm1', title: 'M', channelUrl: '@c', lessons: [] }];
  const r = YTK.newsMerge(st, c, CH, [{ videoId: vid(2), title: 'Já visto', published: NOW }], ms, NOW);
  assert.equal(r.added, 0);
  assert.equal(r.state.channels[a].checkedAt, NOW);
  assert.equal(r.state.channels[b].checkedAt, NOW);
  assert.deepEqual(plain(YTK.newsDue({ [a]: {}, [b]: {}, [c]: {} }, r.state, NOW + 1000)), []);
});

test('revisão 2: entrada de feed sem fechamento é falha', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.parseChannelFeed('<feed><entry><title>teste</title></feed>'), null);
  assert.deepEqual(plain(YTK.parseChannelFeed('<feed><title>vazio</title></feed>')), []);
});

test('revisão 2: duas abas dispensando ao mesmo tempo gravam as duas (com trava)', async () => {
  const store = {};
  const navigator = { locks: fakeLocks() };
  const tab1 = loadShared({ store, navigator, delay: 5 }).YTK;
  const tab2 = loadShared({ store, navigator, delay: 5 }).YTK;
  await Promise.all([tab1.updateNews((st) => tab1.newsDismiss(st, [vid(1)])), tab2.updateNews((st) => tab2.newsDismiss(st, [vid(2)]))]);
  assert.deepEqual(plain(store.news.dismissed).sort(), [vid(1), vid(2)]);
  // sem a trava, a janela entre ler e gravar perde uma das duas (é o que a trava evita)
  const loose = {};
  const t1 = loadShared({ store: loose, delay: 5 }).YTK;
  const t2 = loadShared({ store: loose, delay: 5 }).YTK;
  await Promise.all([t1.updateNews((st) => t1.newsDismiss(st, [vid(1)])), t2.updateNews((st) => t2.newsDismiss(st, [vid(2)]))]);
  assert.equal(loose.news.dismissed.length, 1);
});

test('revisão 3: id novo que falhou na primeira leitura não vira o último id', () => {
  const { YTK } = loadShared();
  const key = 'https://www.youtube.com/@prof';
  const NEW = 'UCnovonovonovonovonovono';
  let st = { channels: { [key]: { id: CH, checkedAt: 0, known: [vid(1)], fails: 2 } }, items: [{ videoId: vid(2), title: 'Do antigo', published: NOW, channel: key }] };
  st = YTK.newsMerge(st, key, CH, null, mods(), NOW).state;   // 3ª falha
  st = YTK.newsMerge(st, key, NEW, null, mods(), NOW).state;  // a página já mostra o novo canal, mas o feed falha
  assert.equal(st.channels[key].lastId, CH);
  const r = YTK.newsMerge(st, key, NEW, [{ videoId: vid(3), title: 'Do novo', published: NOW - DAY }], mods(), NOW + 1);
  assert.equal(r.added, 0);
  assert.equal(r.state.items.some((x) => x.videoId === vid(2)), false);
  assert.deepEqual(plain(r.state.channels[key].known), [vid(3)]);
});

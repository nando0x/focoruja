// Restaurar com segurança: conferir o arquivo, guardar o estado atual, gravar, e só então remover o que sobrou.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const DAY = 86400000;
const NOW = new Date(2026, 11, 14, 12).getTime();
const mine = () => ({
  settings: { hideShorts: false },
  modules: [{ id: 'meu', title: 'Meu', lessons: [{ videoId: 'aaaaaaaaaaa', title: 'A' }] }],
  'p:aaaaaaaaaaa': { t: 9, d: 10, done: true },
  'n:aaaaaaaaaaa': { title: 'A', items: [{ id: 'n1', t: 1, text: 'oi', at: 5 }] },
  backupInfo: { since: 1, lastAt: 2 }
});
const file = (data, extra = {}) => JSON.stringify({ app: 'youtube-estudos', version: 1, exportedAt: new Date(NOW - DAY).toISOString(), data, ...extra });
const other = { modules: [{ id: 'x', title: 'X', lessons: [] }], 'p:bbbbbbbbbbb': { t: 1, done: true }, reviews: {} };
const semLocais = (o) => { const { backupInfo, undo, dataGen, ...rest } = o; return rest; };

test('parseBackup: aceita um backup do makeBackup e resume o que há nele', async () => {
  const { YTK, store } = loadShared({ store: mine() });
  store.stats = { days: { '2026-12-01': 600, '2026-12-02': 60 } };
  const { text } = await YTK.makeBackup(NOW);
  const r = plain(YTK.parseBackup(text));
  assert.deepEqual(r.summary, { modules: 1, lessons: 1, done: 1, notes: 1, seconds: 660 });
  assert.equal(r.exportedAt, NOW);
  assert.deepEqual(r.data, plain(semLocais(store)));
});

test('parseBackup: backup antigo (sem versão, módulo sem aulas, anotação sem items) continua valendo', () => {
  const { YTK } = loadShared();
  const r = YTK.parseBackup('\uFEFF' + JSON.stringify({ app: 'youtube-estudos', data: { modules: [{ id: 'a', title: 'A' }], 'n:aaaaaaaaaaa': { title: '' }, backupInfo: { lastAt: 1 }, chaveNova: 1 } }));
  assert.equal(r.exportedAt, 0);
  assert.deepEqual(Object.keys(r.data).sort(), ['chaveNova', 'modules', 'n:aaaaaaaaaaa']);
});

test('parseBackup: recusa arquivo cortado, de outro programa, de módulos, de versão nova, vazio ou danificado', () => {
  const { YTK } = loadShared();
  const good = file(other);
  const cases = [
    [good.slice(0, -20), /incompleto/],
    ['[]', /não é um backup/],
    [JSON.stringify({ app: 'outro', data: {} }), /não é um backup/],
    [JSON.stringify({ app: 'youtube-estudos', modules: [] }), /arquivo de módulos/],
    [file(other, { version: 2 }), /versão mais nova/],
    [JSON.stringify({ app: 'youtube-estudos', data: [] }), /sem os dados/],
    [file({}), /não tem módulos/],
    [file({ settings: { hideShorts: true }, modules: [] }), /não tem módulos/],
    [file({ ...other, modules: {} }), /danificado \(módulos\)/],
    [file({ ...other, modules: [{ title: 'sem id' }] }), /danificado \(módulos\)/],
    [file({ ...other, modules: [{ id: 'a', lessons: [null] }] }), /danificado \(módulos\)/],
    [file({ ...other, 'p:x': 3 }), /danificado \(progresso\)/],
    [file({ ...other, 'n:x': { items: 'a' } }), /danificado \(anotações\)/],
    [file({ ...other, stats: [] }), /danificado \(tempo/],
    [file({ ...other, settings: 'x' }), /danificado \(ajustes\)/]
  ];
  for (const [text, re] of cases) assert.throws(() => YTK.parseBackup(text), re);
});

test('replaceData troca tudo, preserva backupInfo e dá para desfazer (e desistir de desfazer)', async () => {
  const { YTK, store } = loadShared({ store: mine() });
  const before = plain(semLocais(store));
  await YTK.replaceData(YTK.parseBackup(file(other)).data, 'restore', NOW);
  assert.deepEqual(plain(semLocais(store)), other);
  assert.deepEqual(store.backupInfo, { since: 1, lastAt: 2 });
  assert.match(YTK.undoText(await YTK.getUndo(NOW), NOW).button, /Desfazer restauração/);
  assert.equal(await YTK.undoReplace(NOW + 1), true);
  assert.deepEqual(plain(semLocais(store)), before);
  assert.equal(await YTK.undoReplace(NOW + 2), true, 'desistiu de desfazer');
  assert.deepEqual(plain(semLocais(store)), other);
});

// Falha na gravação número `n`: o que quer que aconteça, os dados de antes continuam recuperáveis.
for (const n of [1]) {
  test(`replaceData: falha na gravação ${n} não apaga nada`, async () => {
    const store = mine();
    const before = plain(semLocais(store));
    const { YTK } = loadShared({ store, failSet: n });
    await assert.rejects(YTK.replaceData(other, 'restore', NOW));
    assert.deepEqual(plain(semLocais(store)), before);
  });
}

test('replaceData: falha ao remover as sobras deixa os dados novos gravados e a cópia guardada', async () => {
  const store = mine();
  const before = plain(semLocais(store));
  const { YTK } = loadShared({ store, failRemove: true });
  await assert.rejects(YTK.replaceData(other, 'restore', NOW));
  assert.deepEqual(plain(store.modules), other.modules);
  assert.deepEqual(plain(store.undo.data), before);
});

test('restaurar o arquivo errado e depois outro: desfazer volta ao estado de antes do primeiro', async () => {
  const { YTK, store } = loadShared({ store: mine() });
  const before = plain(semLocais(store));
  await YTK.replaceData(other, 'restore', NOW);
  await YTK.replaceData({ modules: [{ id: 'y', title: 'Y' }] }, 'restore', NOW + 1000);
  await YTK.undoReplace(NOW + 2000);
  assert.deepEqual(plain(semLocais(store)), before);
});

test('estudou entre uma restauração e outra: a cópia é a do estado mais recente', async () => {
  const { YTK, store } = loadShared({ store: mine() });
  await YTK.replaceData(other, 'restore', NOW);
  await YTK.addNote('ccccccccccc', { t: 1, text: 'nova' }, NOW);
  await YTK.replaceData({ modules: [{ id: 'y', title: 'Y' }] }, 'restore', NOW + 1000);
  await YTK.undoReplace(NOW + 2000);
  assert.equal(store['n:ccccccccccc'].items[0].text, 'nova');
});

test('wipeData mantém ajustes e registro dos pacotes, e dá para recuperar', async () => {
  const { YTK, store } = loadShared({ store: { ...mine(), packState: { pk: 'h' }, packChoice: { tracks: ['Programação'], at: 1 } } });
  const before = plain(semLocais(store));
  await YTK.wipeData(NOW);
  assert.deepEqual(Object.keys(store).sort(), ['backupInfo', 'dataGen', 'packChoice', 'packState', 'settings', 'undo']);
  await YTK.undoReplace(NOW + 1);
  assert.deepEqual(plain(semLocais(store)), before);
});

test('a cópia de desfazer vence em 7 dias e nunca entra no backup', async () => {
  const { YTK, store } = loadShared({ store: mine() });
  await YTK.replaceData(other, 'restore', NOW);
  assert.equal('undo' in JSON.parse((await YTK.makeBackup(NOW)).text).data, false);
  assert.ok(await YTK.getUndo(NOW + 7 * DAY - 1));
  assert.equal(await YTK.getUndo(NOW + 7 * DAY), null);
  assert.equal('undo' in store, false);
  assert.equal(await YTK.undoReplace(NOW + 7 * DAY), false);
});

test('nome antigo e nome novo: os dois tipos de arquivo valem', () => {
  const { YTK } = loadShared();
  const data = { modules: [{ id: 'a', title: 'A', lessons: [] }] };
  for (const app of ['youtube-estudos', 'focoruja']) {
    assert.equal(YTK.parseBackup(JSON.stringify({ app, version: 1, data })).data.modules.length, 1, app);
    assert.equal(YTK.parseModules({ app, modules: data.modules }).length, 1, app);
  }
  assert.throws(() => YTK.parseBackup(JSON.stringify({ app: 'outra', version: 1, data })), /não é um backup do Focoruja/);
});

test('backup manual no meio de uma restauração: só os dados de antes ou só os de depois', async () => {
  const { YTK, store } = loadShared({ store: mine(), delay: 5 });
  const valid = [Object.keys(semLocais(store)), Object.keys(other)].map((k) => k.sort().join());
  const jobs = [YTK.replaceData(YTK.parseBackup(file(other)).data, 'restore', NOW)];
  for (let i = 0; i < 10; i++) { // um pedido a cada 2 ms cobre a troca inteira
    jobs.push(YTK.makeBackup(NOW).then(({ text }) => assert.ok(valid.includes(Object.keys(JSON.parse(text).data).sort().join()), text)));
    await new Promise((r) => setTimeout(r, 2));
  }
  await Promise.all(jobs);
});

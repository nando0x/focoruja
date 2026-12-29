// Página do YouTube e páginas da extensão são origens diferentes, com navigator.locks separados. A trava
// das gravações passa pelo service worker: nenhuma apaga o que a outra acabou de gravar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared, fakeLocks } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const mod = (id) => ({ id, title: id, lessons: [] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Porta falsa: as mensagens e o fechamento chegam depois, como no navegador.
function pipe(serve, name) {
  const side = () => ({ name, msg: [], off: [] });
  const [a, b] = [side(), side()];
  let open = true;
  const make = (me, other) => ({
    name,
    postMessage: (m) => { if (!open) throw new Error('porta fechada'); setTimeout(() => open && other.msg.forEach((f) => f(m)), 1); },
    disconnect: () => { if (!open) return; open = false; setTimeout(() => other.off.forEach((f) => f()), 1); },
    onMessage: { addListener: (f) => me.msg.push(f) },
    onDisconnect: { addListener: (f) => me.off.push(f) }
  });
  const page = make(a, b);
  setTimeout(() => serve(make(b, a)), 1);
  return page;
}

function world({ store = {}, delay = 3, broken = false } = {}) {
  const ext = fakeLocks();
  const worker = loadShared({ store, delay, navigator: { locks: ext } }).YTK;
  const options = loadShared({ store, delay, navigator: { locks: ext } }).YTK;
  const connect = ({ name }) => pipe(broken ? () => {} : worker.serveLock, name);
  const web = fakeLocks();
  const page = () => loadShared({ store, delay, navigator: { locks: web }, connect }).YTK;
  return { store, worker, options, page };
}

test('página do YouTube e página da extensão gravando módulos ao mesmo tempo: ficam todos', async () => {
  const w = world({ store: { modules: [mod('base')] } });
  const [p1, p2] = [w.page(), w.page()];
  await Promise.all([
    p1.updateModules((l) => [...l, mod('da-pagina')]),
    w.options.updateModules((l) => [...l, mod('das-opcoes')]),
    p2.updateModules((l) => [...l, mod('da-outra-aba')]),
    w.worker.updateModules((l) => [...l, mod('do-worker')])
  ]);
  assert.deepEqual(w.store.modules.map((m) => m.id).sort(), ['base', 'da-outra-aba', 'da-pagina', 'das-opcoes', 'do-worker']);
});

test('anotação salva durante uma restauração não fica pela metade: entra na cópia ou nos dados novos', async () => {
  const w = world({ store: { modules: [mod('base')], 'n:aaaaaaaaaaa': { title: '', items: [{ id: 'n1', t: 1, text: 'antiga', at: 1 }] } } });
  const page = w.page();
  await Promise.all([
    w.options.replaceData({ modules: [mod('novo')] }, 'restore'),
    page.addNote('aaaaaaaaaaa', { t: 2, text: 'no meio' }),
    page.updateModules((l) => [...l, mod('no-meio')])
  ]);
  const texts = (n) => ((n && n.items) || []).map((x) => x.text);
  const all = [...texts(w.store['n:aaaaaaaaaaa']), ...texts(w.store.undo.data['n:aaaaaaaaaaa'])];
  assert.ok(all.includes('antiga') && all.includes('no meio'), JSON.stringify(all));
  const ids = [...w.store.modules, ...w.store.undo.data.modules].map((m) => m.id);
  for (const id of ['base', 'novo', 'no-meio']) assert.ok(ids.includes(id), id);
});

test('a restauração feita na própria página (várias travas de uma vez) termina', async () => {
  const w = world({ store: { modules: [mod('base')] } });
  await w.page().replaceData({ modules: [mod('novo')] }, 'restore');
  assert.deepEqual(w.store.modules.map((m) => m.id), ['novo']);
  assert.ok(w.store.dataGen > 0);
  await w.options.updateModules((l) => [...l, mod('depois')]); // nada ficou preso
  assert.equal(w.store.modules.length, 2);
});

test('sem service worker que atenda, a página grava mesmo assim', async () => {
  const w = world({ store: { modules: [] }, broken: true });
  await w.page().updateModules((l) => [...l, mod('a')]);
  assert.deepEqual(w.store.modules.map((m) => m.id), ['a']);
});

test('página fechada com a vez na mão: a porta cai e os outros seguem', async () => {
  const w = world({ store: { modules: [] } });
  const port = pipe(w.worker.serveLock, 'ytk-lock:ytk-modules');
  await new Promise((r) => port.onMessage.addListener((m) => m === 'go' && r()));
  let done = false;
  const other = w.options.updateModules((l) => [...l, mod('a')]).then(() => (done = true));
  await sleep(30);
  assert.equal(done, false, 'espera a vez');
  port.disconnect();
  await other;
  assert.equal(w.store.modules.length, 1);
});

test('uma porta com nome estranho é ignorada', () => {
  const { YTK } = loadShared();
  const port = { name: 'ytk-lock:outra', postMessage() { throw new Error('respondeu'); }, onDisconnect: { addListener() {} } };
  YTK.serveLock(port);
  YTK.serveLock({ ...port, name: 'x' });
});

test('dataGen: muda a cada troca completa e não sai no backup', async () => {
  const { YTK, store } = loadShared({ store: { modules: [mod('a')], 'p:aaaaaaaaaaa': { t: 5 } } });
  assert.deepEqual(plain(await YTK.readProgress('aaaaaaaaaaa')), { progress: { t: 5 }, gen: 0 });
  await YTK.replaceData({ modules: [] }, 'restore', 1000);
  await YTK.replaceData({ modules: [] }, 'restore', 1000);
  assert.equal((await YTK.readProgress('aaaaaaaaaaa')).gen, 1001);
  assert.equal('dataGen' in YTK.buildBackup(store).data, false);
});

test('desfazer: o motivo escrito depois de restaurar conta como mudança e volta', async () => {
  const { YTK, store } = loadShared({ store: { modules: [mod('a')] } });
  await YTK.replaceData({ modules: [mod('b')] }, 'restore');
  await YTK.updateMotiva((m) => ({ ...m, why: { b: 'Quero trocar de emprego' }, focus: ['b'] }));
  await YTK.wipeData();
  await YTK.undoReplace();
  assert.equal(store.motiva.why.b, 'Quero trocar de emprego');
  assert.equal(store.modules[0].id, 'b');
});

test('conquista registrada sozinha não conta como mudança; o motivo conta', () => {
  const { YTK } = loadShared();
  const base = { modules: [mod('a')] };
  assert.equal(YTK.autoBackupHash({ ...base, motiva: { wins: { x: { at: 1, on: '' } }, done: ['a'] } }), YTK.autoBackupHash(base));
  assert.notEqual(YTK.autoBackupHash({ ...base, motiva: { why: { a: 'porque sim' } } }), YTK.autoBackupHash(base));
});

test('backup só com progresso parcial pode ser restaurado', () => {
  const { YTK } = loadShared();
  const file = JSON.stringify(YTK.buildBackup({ 'p:aaaaaaaaaaa': { t: 40, d: 100 } }));
  assert.equal(YTK.parseBackup(file).data['p:aaaaaaaaaaa'].t, 40);
});

test('anotação antiga sem items é lida como lista vazia', async () => {
  const { YTK } = loadShared({ store: { 'n:aaaaaaaaaaa': { title: 'Aula' } } });
  assert.deepEqual(plain((await YTK.getAll()).notes.aaaaaaaaaaa), { title: 'Aula', items: [] });
  assert.deepEqual(plain(await YTK.getNotes('aaaaaaaaaaa')), { title: 'Aula', items: [] });
});

test('importar módulos: arquivo com aula inválida é recusado inteiro', () => {
  const { YTK } = loadShared();
  const ok = { id: 'a', title: 'A', lessons: [{ videoId: 'aaaaaaaaaaa' }] };
  const file = (...modules) => ({ app: 'youtube-estudos', modules });
  assert.equal(YTK.parseModules(file(ok)).length, 1);
  assert.equal(YTK.parseModules({ app: 'youtube-estudos', data: { modules: [ok] } }).length, 1);
  for (const lessons of [[null], [{}], [{ videoId: 'curto' }], undefined]) assert.throws(() => YTK.parseModules(file(ok, { ...ok, lessons })), /aula|incompleto/);
  for (const p of [null, {}, { modules: [ok] }, file()]) assert.throws(() => YTK.parseModules(p), /não tem módulos/);
});

test('desfazer clicado em duas telas ao mesmo tempo vale uma vez só', async () => {
  const w = world({ store: { modules: [mod('a')] } });
  await w.options.replaceData({ modules: [mod('b')] }, 'restore');
  const { at } = w.store.undo;
  const r = await Promise.all([w.options.undoReplace(Date.now(), at), w.page().undoReplace(Date.now(), at)]);
  assert.deepEqual(r.sort(), [false, true]);
  assert.deepEqual([w.store.modules[0].id, w.store.undo.data.modules[0].id], ['a', 'b']);
});

test('a vez que nunca chega vira erro, sem gravar por cima', async () => {
  const clock = { now: Date.now() };
  const { YTK, store } = loadShared({
    store: { modules: [mod('a')] },
    timers: { setTimeout: (f, ms) => setTimeout(f, ms > 100 ? 20 : ms), Date: class extends Date { static now() { return clock.now; } } },
    connect: ({ name }) => pipe((port) => port.postMessage('wait'), name)
  });
  await assert.rejects(YTK.updateModules((l) => [...l, mod('b')]), /outra aba está gravando/);
  assert.equal(store.modules.length, 1);
});

test('página que parou no meio e voltou com a vez vencida não grava', async () => {
  const clock = { now: Date.now() };
  const { YTK, store } = loadShared({
    store: { modules: [mod('a')] },
    timers: { Date: class extends Date { static now() { return clock.now; } } },
    connect: ({ name }) => pipe((port) => port.postMessage('go'), name)
  });
  await assert.rejects(YTK.updateModules((l) => { clock.now += 60000; return [...l, mod('b')]; }), /demorou demais/);
  assert.equal(store.modules.length, 1);
});

test('repetir a gravação da mesma anotação não duplica', async () => {
  const { YTK, store } = loadShared();
  for (let i = 0; i < 2; i++) await YTK.addNote('aaaaaaaaaaa', { id: 'x1', t: 3, text: 'uma frase' });
  assert.equal(store['n:aaaaaaaaaaa'].items.length, 1);
});

test('backup sem nada de verdade é recusado; vídeo que não é texto também', () => {
  const { YTK } = loadShared();
  for (const data of [{ 'p:aaaaaaaaaaa': {} }, { 'n:aaaaaaaaaaa': { title: 'x', items: [] } }]) {
    assert.throws(() => YTK.parseBackup(JSON.stringify({ app: 'youtube-estudos', version: 1, data })), /não tem módulos/);
  }
  for (const videoId of [12345678901, ['aaaaaaaaaaa']]) assert.throws(() => YTK.parseModules({ app: 'youtube-estudos', modules: [{ id: 'a', title: 'A', lessons: [{ videoId }] }] }), /aula/);
});

test('desfazer que falha na gravação não gasta a cópia: dá para tentar de novo', async () => {
  const { YTK, store } = loadShared({ store: { modules: [mod('a')] }, failSet: 2 });
  await YTK.wipeData();
  await assert.rejects(YTK.undoReplace(), /disco cheio/);
  assert.equal(store.undo.data.modules[0].id, 'a');
  assert.equal(await YTK.undoReplace(), true);
  assert.equal(store.modules[0].id, 'a');
});

test('service worker que atende e cai antes de dar a vez: não grava', async () => {
  const { YTK, store } = loadShared({
    store: { modules: [mod('a')] },
    connect: ({ name }) => pipe((port) => { port.postMessage('wait'); setTimeout(() => port.disconnect(), 10); }, name)
  });
  await assert.rejects(YTK.updateModules((l) => [...l, mod('b')]), /parou no meio/);
  assert.equal(store.modules.length, 1);
});

test('backup só com anotação vazia é recusado', () => {
  const { YTK } = loadShared();
  assert.throws(() => YTK.parseBackup(JSON.stringify({ app: 'youtube-estudos', data: { 'n:aaaaaaaaaaa': { items: [{}] } } })), /não tem módulos/);
});

test('retomada depois de restaurar: nem um pouco à frente do ponto, sem brigar com o que já tocou', () => {
  const { YTK } = loadShared();
  const r = { target: 95, exact: true };
  assert.equal(YTK.offResume(110, r, 0), true, '15 s à frente concluiria a aula');
  assert.equal(YTK.offResume(96, r, 0), false);
  assert.equal(YTK.offResume(99, { ...r, at: 1000 }, 5000), false, 'tocou 4 s');
  assert.equal(YTK.offResume(103, { ...r, at: 1000 }, 5000, 2), false, 'em 2x');
  assert.equal(YTK.offResume(110, { ...r, at: 1000 }, 5000), true, 'o player voltou ao ponto antigo');
  assert.equal(YTK.offResume(110, { target: 95 }, 0), false, 'retomada comum só puxa para a frente');
  assert.equal(YTK.offResume(10, { target: 95 }, 0), true);
});

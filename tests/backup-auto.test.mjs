// Backup automático: quando gravar, em que arquivo, e o service worker com chrome.downloads simulado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const DAY = 86400000;
const NOW = new Date(2026, 11, 14, 12).getTime(); // segunda-feira
const note = (n) => ({ title: '', items: Array.from({ length: n }, (_, i) => ({ id: 'i' + i, t: i, text: 'nota ' + i, at: i })) });
const data = (n = 6) => ({ modules: [{ id: 'meu', title: 'Meu', lessons: [] }], 'n:aaaaaaaaaaa': note(n) });
const save = (all, plan, now) => { all.backupInfo = { ...(all.backupInfo || {}), lastAt: now, auto: plain(plan.auto) }; };

test('grava um arquivo por dia da semana, que é um backup restaurável', () => {
  const { YTK } = loadShared();
  const all = data();
  const files = [];
  for (let d = 0; d < 9; d++) {
    all['p:bbbbbbbbbbb'] = { t: d };
    const plan = YTK.autoBackupPlan(all, { id: 'ab12', now: NOW + d * DAY });
    assert.equal(plan.action, 'save');
    assert.deepEqual(plain(YTK.parseBackup(plan.text).data['p:bbbbbbbbbbb']), { t: d });
    assert.equal('backupInfo' in JSON.parse(plan.text).data, false);
    files.push(plan.file);
    save(all, plan, NOW + d * DAY);
  }
  assert.equal(files[0], 'Focoruja/automatico-ab12-1-segunda.json');
  assert.equal(new Set(files).size, 7);
  assert.equal(files[7], files[0]);
  assert.ok(files.every((f) => /^[\w /-]+\.json$/.test(f)), 'nomes sem acento');
});

test('nunca grava cópia vazia; módulo de pacote também é guardado', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.autoBackupPlan({}, { now: NOW }).action, 'empty');
  assert.equal(YTK.autoBackupPlan({ modules: [{ id: 'pk' }], packState: { pk: 'h' } }, { now: NOW }).action, 'save');
});

test('sem mudança sua não grava; novidades dos canais, foco e tela não contam', () => {
  const { YTK } = loadShared();
  const all = data();
  save(all, YTK.autoBackupPlan(all, { now: NOW }), NOW);
  Object.assign(all, { news: { a: 1 }, focus: { b: 1 }, view: { c: 1 }, sprint: {}, packState: {}, undo: {} });
  const same = YTK.autoBackupPlan(all, { now: NOW + DAY });
  assert.equal(same.action, 'same');
  assert.equal(same.auto.checkedAt, NOW + DAY);
  assert.equal(same.auto.at, NOW);
  all.reviews = { i0: { stage: 1 } };
  assert.equal(YTK.autoBackupPlan(all, { now: NOW + DAY }).action, 'save');
});

test('uma vez por dia; depois de uma falha, espera 1 h; parado quando depende de você', () => {
  const { YTK } = loadShared();
  const due = (auto, now = NOW, on = true) => YTK.autoBackupDue({ auto }, on, now);
  assert.equal(YTK.autoBackupDue(undefined, true, NOW), true);
  assert.equal(due(undefined, NOW, false), false);
  assert.equal(due({ day: YTK.todayKey(new Date(NOW)) }), false);
  assert.equal(due({ day: YTK.todayKey(new Date(NOW)) }, NOW + DAY), true);
  assert.equal(due({ error: 'fail', failAt: NOW - 60000 }), false);
  assert.equal(due({ error: 'fail', failAt: NOW - 3600000 }), true);
  assert.equal(due({ error: 'ask' }, NOW + 9 * DAY), false);
  assert.equal(due({ error: 'confirm' }, NOW + 9 * DAY), false);
});

test('dados que caíram pela metade vão para um arquivo à parte por 14 dias, sem tocar nas cópias boas', () => {
  const { YTK } = loadShared();
  const all = data(20);
  save(all, YTK.autoBackupPlan(all, { now: NOW, id: 'ab12' }), NOW);
  all['n:aaaaaaaaaaa'] = note(3);
  for (const d of [1, 5, 13]) {
    all['p:bbbbbbbbbbb'] = { t: d };
    const plan = YTK.autoBackupPlan(all, { now: NOW + d * DAY });
    assert.equal(plan.file, 'Focoruja/automatico-ab12-dados-reduzidos.json');
    assert.equal(plan.auto.size.notes, 20);
    save(all, plan, NOW + d * DAY);
  }
  all['p:bbbbbbbbbbb'] = { t: 99 };
  const later = YTK.autoBackupPlan(all, { now: NOW + 15 * DAY });
  assert.match(later.file, /-2-terca\.json$/);
  assert.equal(later.auto.size.notes, 3);
  // recuperou os dados antes disso: volta para os dias da semana
  save(all, later, NOW + 15 * DAY);
  all['n:aaaaaaaaaaa'] = note(30);
  assert.match(YTK.autoBackupPlan(all, { now: NOW + 16 * DAY }).file, /-3-quarta\.json$/);
});

test('Brave: espera um clique na primeira vez; depois de gravar uma, segue sozinho', () => {
  const { YTK } = loadShared();
  const all = data();
  assert.equal(YTK.autoBackupPlan(all, { brave: true, now: NOW }).action, 'confirm');
  const plan = YTK.autoBackupPlan(all, { brave: true, force: true, now: NOW });
  assert.equal(plan.action, 'save');
  save(all, plan, NOW);
  all['n:aaaaaaaaaaa'] = note(7);
  assert.equal(YTK.autoBackupPlan(all, { brave: true, now: NOW + DAY }).action, 'save');
});

test('situação em uma linha', () => {
  const { YTK } = loadShared();
  const on = { autoBackup: true };
  const line = (info, s = on) => YTK.backupLine(info, s, NOW + 3600000);
  assert.match(line({ lastAt: NOW, auto: { at: NOW } }).text, /^Backup automático hoje às 12:00$/);
  assert.match(line({ lastAt: NOW - DAY }).text, /^Último backup ontem às 12:00$/);
  assert.equal(line({}).text, 'Nenhum backup ainda');
  assert.equal(line({}, { autoBackup: false }).warn, true);
  const ask = line({ lastAt: NOW - 20 * DAY, auto: { error: 'ask' } });
  assert.equal(ask.problem, 'ask');
  assert.equal(ask.warn, true);
  assert.match(ask.text, /há 20 dias \(24\/11\/2026\) · o automático está parado/);
  assert.equal(line({ auto: { error: 'ask' } }, { autoBackup: false }).problem, '');
  for (const p of ['ask', 'confirm', 'perm', 'fail']) assert.ok(YTK.autoBackupHelp(p));
});

test('lembrete manual: não aparece se nada mudou desde a cópia, e volta se o automático falhar', () => {
  const { YTK } = loadShared();
  const st = (auto) => YTK.backupStatus({ lastAt: NOW - 20 * DAY, auto }, data(), NOW).due;
  assert.equal(st(undefined), true);
  assert.equal(st({ checkedAt: NOW - DAY }), false);
  assert.equal(st({ checkedAt: NOW - DAY, error: 'fail' }), true);
  assert.equal(st({ checkedAt: NOW - 8 * DAY }), true);
});

test('onde estão as cópias: a pasta de quando a extensão se chamava YouTube Estudos não confunde', () => {
  const { YTK } = loadShared();
  const place = (since, file) => YTK.autoBackupPlace({ since, auto: { file } });
  const before = Date.UTC(2026, 10, 1);
  const after = Date.UTC(2027, 0, 10);
  assert.equal(YTK.autoBackupPlace(undefined), '');
  assert.equal(YTK.autoBackupPlace({ since: before }), '');
  assert.match(place(before, 'YouTube Estudos/automatico-ab12-1-segunda.json'), /Downloads\/YouTube Estudos\. As próximas vão para Downloads\/Focoruja/);
  assert.match(place(before, 'Focoruja/automatico-ab12-2-terca.json'), /antes da versão 2\.0 continuam em Downloads\/YouTube Estudos/);
  assert.equal(place(after, 'Focoruja/automatico-ab12-2-terca.json'), '');
});

test('quem vem da versão antiga: a próxima cópia vai para a pasta nova, com as mesmas letras', () => {
  const { YTK } = loadShared();
  const all = data();
  save(all, YTK.autoBackupPlan(all, { now: NOW, id: 'ab12' }), NOW);
  all.backupInfo.auto.file = 'YouTube Estudos/automatico-ab12-1-segunda.json';
  all['p:bbbbbbbbbbb'] = { t: 1 };
  assert.equal(YTK.autoBackupPlan(all, { now: NOW + DAY }).file, 'Focoruja/automatico-ab12-2-terca.json');
});

// ---------- service worker ----------
function makeBg({ local = data(), behavior = 'ok', brave = false, api = true } = {}) {
  const log = { files: {}, ui: [], erased: [], downloads: 0, page: [] };
  const listeners = { changed: [], message: [] };
  const items = new Map();
  const add = (list) => ({ addListener: (f) => list && list.push(f) });
  const storage = {
    get: async (keys) => {
      const out = {};
      for (const k of keys == null ? Object.keys(local) : [].concat(keys)) if (k in local) out[k] = structuredClone(local[k]);
      return out;
    },
    set: async (o) => { Object.assign(local, structuredClone(o)); },
    remove: async (keys) => { for (const k of [].concat(keys)) delete local[k]; }
  };
  const downloads = {
    setUiOptions: async ({ enabled }) => { log.ui.push(enabled); },
    download: async ({ url, filename, conflictAction, saveAs }) => {
      log.downloads++;
      assert.equal(conflictAction, 'overwrite');
      assert.equal(saveAs, false);
      if (behavior === 'throw') throw new Error('Invalid filename');
      const id = log.downloads;
      const body = Buffer.from(url.split('base64,')[1], 'base64');
      if (behavior === 'ok') log.files[filename] = body.toString('utf8');
      items.set(id, {
        ok: { state: 'complete', filename: 'C:\\x\\' + filename, fileSize: body.length },
        cut: { state: 'complete', filename: 'C:\\x\\' + filename, fileSize: 3 },
        ask: { state: 'in_progress', filename: '' },
        cancel: { state: 'interrupted', error: 'USER_CANCELED', filename: '' },
        full: { state: 'interrupted', error: 'FILE_NO_SPACE', filename: 'x' }
      }[behavior]);
      return id;
    },
    search: async ({ id, url }) => (url ? log.page.filter((d) => d.url === url) : [items.get(id)]),
    erase: async ({ id }) => { log.erased.push(id); }
  };
  const chrome = {
    runtime: { getURL: (p) => p, onInstalled: add(), onStartup: add(), onMessage: add(listeners.message), onConnect: add() },
    alarms: { onAlarm: add() },
    storage: { local: storage, session: storage, onChanged: add(listeners.changed) },
    ...(api ? { downloads } : {})
  };
  const ctx = vm.createContext({
    chrome, console: { ...console, warn() {} }, URL, Date, Math, JSON, structuredClone, TextEncoder, btoa, Uint8Array,
    setTimeout: (f) => setImmediate(f), clearTimeout() {}, navigator: brave ? { userAgentData: { brands: [{ brand: 'Brave' }] } } : {}
  });
  ctx.self = ctx;
  ctx.importScripts = (p) => vm.runInContext(readFileSync(new URL('../src/' + p, import.meta.url), 'utf8') + '\n;globalThis.YTK = YTK;', ctx);
  vm.runInContext(readFileSync(new URL('../src/background.js', import.meta.url), 'utf8'), ctx);
  log.ui.length = 0; // o "ligar" de quando o service worker sobe
  return { local, log, listeners, bg: ctx.__ytkBackground, YTK: ctx.YTK };
}

test('service worker: grava, esconde a barra só durante a gravação e atualiza a data', async () => {
  const env = makeBg({ local: { ...data(), backupInfo: { since: 5, snoozeUntil: 9 } } });
  env.local['n:aaaaaaaaaaa'].items[0].text = 'acentuação — 日本語 \ud83d\ude00';
  assert.equal((await env.bg.autoBackup()).result, 'ok');
  const [[file, text]] = Object.entries(env.log.files);
  assert.match(file, /^Focoruja\/automatico-\w{4}-\d-\w+\.json$/);
  assert.equal(env.YTK.parseBackup(text).data['n:aaaaaaaaaaa'].items[0].text, 'acentuação — 日本語 \ud83d\ude00');
  assert.deepEqual(env.log.ui, [false, true]);
  assert.deepEqual(env.log.erased, [1]);
  const info = env.local.backupInfo;
  assert.equal(info.lastAt, info.auto.at);
  assert.equal(info.since, 5);
  assert.equal(info.snoozeUntil, 0);
  // de novo no mesmo dia: nada
  env.local['p:bbbbbbbbbbb'] = { t: 1 };
  assert.equal((await env.bg.autoBackup()).result, 'skip');
  assert.equal(env.log.downloads, 1);
});

test('service worker: a primeira mudança do dia dispara; mudança que não é sua, não', async () => {
  const env = makeBg();
  const fire = async (changes) => { env.listeners.changed[0](changes, 'local'); await new Promise((r) => setTimeout(r, 20)); };
  await fire({ news: {}, backupInfo: {}, undo: {} });
  assert.equal(env.log.downloads, 0);
  await fire({ 'p:bbbbbbbbbbb': {} });
  assert.equal(env.log.downloads, 1);
});

for (const [behavior, result] of [['ask', 'ask'], ['cancel', 'ask'], ['full', 'fail'], ['cut', 'fail'], ['throw', 'fail']]) {
  test(`service worker: ${behavior} vira '${result}', a barra volta e a data não muda`, async () => {
    const env = makeBg({ behavior, local: { ...data(), backupInfo: { since: 1, lastAt: 2 } } });
    assert.equal((await env.bg.autoBackup()).result, result);
    assert.equal(env.local.backupInfo.lastAt, 2);
    assert.equal(env.local.backupInfo.auto.error, result);
    assert.equal(env.log.ui.at(-1), true);
    assert.equal((await env.bg.autoBackup()).result, 'skip', 'não insiste');
  });
}

test('service worker: sem a permissão, o lembrete manual continua', async () => {
  const env = makeBg({ api: false });
  assert.equal((await env.bg.autoBackup()).result, 'perm');
  assert.equal(env.YTK.backupLine(env.local.backupInfo, {}).problem, 'perm');
});

test('service worker: diz à página do YouTube o que houve com o arquivo do backup manual', async () => {
  const env = makeBg();
  const url = 'blob:https://www.youtube.com/1';
  const ask = (u = url, size = 10) => new Promise((r) => assert.equal(env.listeners.message[0]({ type: env.YTK.DOWNLOAD_STATE_MSG, url: u, size }, {}, (x) => r(x.state)), true));
  assert.equal(await ask(), 'none');
  for (const [item, want] of [
    [{ state: 'in_progress' }, 'wait'],
    [{ state: 'complete', fileSize: 10 }, 'ok'],
    [{ state: 'complete', fileSize: 3 }, 'fail'],
    [{ state: 'interrupted', error: 'USER_CANCELED' }, 'canceled'],
    [{ state: 'interrupted', error: 'FILE_NO_SPACE' }, 'fail']
  ]) {
    env.log.page = [{ url, ...item }];
    assert.equal(await ask(), want);
  }
  env.log.page = [{ url: 'https://exemplo.com/a', state: 'complete', fileSize: 10 }];
  assert.equal(await ask('https://exemplo.com/a'), 'none', 'só arquivos criados pela extensão');
  const none = makeBg({ api: false });
  assert.equal(await none.YTK.downloadState(url, 10), 'none');
});

test('service worker: no Brave espera o clique, e o clique grava', async () => {
  const env = makeBg({ brave: true });
  assert.equal((await env.bg.autoBackup()).result, 'confirm');
  assert.equal(env.log.downloads, 0);
  const reply = await new Promise((r) => assert.equal(env.listeners.message[0]({ type: 'ytk-auto-backup' }, {}, r), true));
  assert.equal(reply.result, 'ok');
  assert.equal(env.local.backupInfo.auto.error, '');
});

test('service worker: desligado não grava; ligar de novo grava na hora', async () => {
  const env = makeBg({ local: { ...data(), settings: { autoBackup: false } } });
  assert.equal((await env.bg.autoBackup()).result, 'skip');
  env.local.settings = { autoBackup: true };
  env.listeners.changed[0]({ settings: { oldValue: { autoBackup: false }, newValue: { autoBackup: true } } }, 'local');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(env.log.downloads, 1);
});

test('os arquivos que as versões já instaladas vigiam continuam na pasta', () => {
  // Até a 1.21.0 o service worker lê estes a cada 30 s; se um faltar, a extensão instalada não se recarrega mais.
  for (const f of ['popup.js', 'options.js', 'pages.css', 'src/settings-ui.js', 'popup.html', 'options.html', 'modulos/index.json', 'src/shared.js', 'src/early.js', 'src/content.js', 'src/content.css', 'src/background.js']) {
    assert.ok(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), f);
  }
});

test('backup manual e automático terminando juntos: um não apaga o registro do outro, e a data não volta', async () => {
  const { YTK, store } = loadShared({ delay: 5, store: { backupInfo: { since: 1, lastAt: 2 } } });
  await Promise.all([YTK.markBackupDone(NOW), YTK.saveAutoBackup({ at: NOW - 1000, file: 'x' }, true), YTK.snoozeBackup(NOW)]);
  assert.equal(store.backupInfo.lastAt, NOW);
  assert.equal(store.backupInfo.auto.file, 'x');
  await YTK.markBackupDone(NOW - DAY);
  assert.equal(store.backupInfo.lastAt, NOW);
  await YTK.saveAutoBackup((a) => ({ ...a, seen: true }));
  assert.deepEqual([store.backupInfo.auto.file, store.backupInfo.auto.seen], ['x', true]);
});

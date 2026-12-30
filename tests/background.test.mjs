// Roda src/background.js num contexto isolado com chrome.* e fetch simulados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url);

// Por padrão, a pasta modulos/ tem os pacotes de exemplo dos testes. A extensão de verdade vem sem nenhum (ver o último teste).
const EXEMPLOS = 'tests/harness/pacotes/';
function makeEnv({ installType = 'development', files = {}, packs = true } = {}) {
  const local = {};
  const session = {};
  const calls = { reload: 0, alarms: [] };
  const listeners = { installed: [], startup: [], alarm: [], changed: [], message: [] };
  const area = (obj) => ({
    get: async (keys) => {
      const list = keys == null ? Object.keys(obj) : [].concat(keys);
      const out = {};
      for (const k of list) if (k in obj) out[k] = structuredClone(obj[k]);
      return out;
    },
    set: async (o) => { Object.assign(obj, structuredClone(o)); },
    remove: async (keys) => { for (const k of [].concat(keys)) delete obj[k]; }
  });
  const read = (path) => (path in files ? files[path] : readFileSync(new URL(packs ? path.replace(/^modulos\//, EXEMPLOS) : path, ROOT), 'utf8'));
  const chrome = {
    runtime: {
      getURL: (p) => 'chrome-extension://id/' + p,
      reload: () => { calls.reload++; },
      onInstalled: { addListener: (f) => listeners.installed.push(f) },
      onStartup: { addListener: (f) => listeners.startup.push(f) },
      onMessage: { addListener: (f) => listeners.message.push(f) },
      onConnect: { addListener: () => {} }
    },
    management: { getSelf: async () => ({ installType }) },
    alarms: {
      create: async (name, o) => calls.alarms.push([name, o]),
      clear: async () => {},
      onAlarm: { addListener: (f) => listeners.alarm.push(f) }
    },
    storage: { local: area(local), session: area(session), onChanged: { addListener: (f) => listeners.changed.push(f) } }
  };
  const fetch = async (url) => {
    const path = url.replace('chrome-extension://id/', '');
    try {
      const text = read(path);
      return { ok: true, status: 200, text: async () => text };
    } catch {
      return { ok: false, status: 404, text: async () => '' };
    }
  };
  const ctx = vm.createContext({ chrome, fetch, console: { ...console, info() {}, warn() {} }, URL, Date, Math, JSON, structuredClone });
  ctx.self = ctx;
  ctx.importScripts = (p) => vm.runInContext(readFileSync(new URL('src/' + p, ROOT), 'utf8') + '\n;globalThis.YTK = YTK;', ctx);
  vm.runInContext(readFileSync(new URL('src/background.js', ROOT), 'utf8'), ctx);
  return { ctx, local, session, calls, files, listeners, bg: ctx.__ytkBackground };
}

const packModules = () => JSON.parse(readFileSync(new URL(EXEMPLOS + 'index.json', ROOT), 'utf8')).packs
  .flatMap((f) => JSON.parse(readFileSync(new URL(EXEMPLOS + f, ROOT), 'utf8')).modules);
const ownModule = { id: 'meu', title: 'Meu módulo', lessons: [] };
const plain = (x) => JSON.parse(JSON.stringify(x));

test('quem já usava com módulos próprios: nenhuma trilha pronta entra sozinha', async () => {
  const env = makeEnv();
  env.local.modules = [ownModule];
  await env.bg.setup();
  assert.deepEqual(plain(env.local.modules), [ownModule]);
  assert.equal(env.local.packChoice, undefined);
  assert.equal(env.calls.alarms.length, 1);
  assert.ok(env.session.devBase);
});

test('quem já recebeu pacotes: nada some, atualização chega e trilha nova não entra', async () => {
  const env = makeEnv();
  const got = packModules().filter((m) => m.track === 'Programação');
  const first = makeEnv();
  await first.bg.markInstall();
  await first.bg.choosePacks(['Programação']);
  // como uma versão antiga deixava: módulos e versões aplicadas, sem escolha nenhuma
  env.local.modules = [ownModule, ...plain(first.local.modules)];
  env.local.packState = Object.fromEntries(got.map((m) => [m.id, first.local.packState[m.id]]));
  const antes = plain(env.local.modules);
  await env.bg.setup();
  assert.deepEqual(plain(env.local.modules), antes);
  const pack = JSON.parse(readFileSync(new URL(EXEMPLOS + 'exemplo.json', ROOT), 'utf8'));
  const old = pack.modules.find((m) => m.id === got[0].id);
  old.title = 'Versão nova';
  const l = { videoId: 'aaaaaaaaaaa', title: 'Aula' };
  pack.modules.push({ id: 'novo-mesma', title: 'Novo', track: 'Programação', lessons: [l] }, { id: 'novo-outro', title: 'Outro', track: 'Trilha nova', lessons: [l] });
  env.files['modulos/exemplo.json'] = JSON.stringify(pack);
  await env.bg.syncPacks();
  assert.deepEqual(plain(env.local.modules.map((m) => m.id)), antes.map((m) => m.id));
  assert.equal(env.local.modules.find((m) => m.id === old.id).title, 'Versão nova');
  assert.deepEqual(Object.keys(env.local.packState), got.map((m) => m.id), 'trilha não pedida não mexe nos seus dados');
  // adicionar uma trilha é escolha: entra, e o que já havia continua
  await env.bg.choosePacks(['Trilha nova']);
  assert.deepEqual(plain(env.local.modules.map((m) => m.id)), [...antes.map((m) => m.id), 'novo-outro']);
  assert.deepEqual(plain(env.local.packChoice.tracks), ['Trilha nova']);
});

test('instalação nova: nada entra antes da escolha nas boas-vindas', async () => {
  const env = makeEnv();
  await env.listeners.installed[0]({ reason: 'install' });
  await env.bg.setup();
  assert.equal(env.local.modules, undefined);
  assert.equal(env.local.packState, undefined);
  assert.equal(env.local.packChoice.pending, true);
  assert.equal(env.calls.alarms.length > 0, true, 'o resto da preparação acontece');
});

test('só entram as trilhas escolhidas, e a atualização automática não traz as outras', async () => {
  const env = makeEnv();
  await env.bg.markInstall();
  const list = plain(await env.bg.packList());
  assert.equal(list.length, 7);
  assert.equal(list.every((t) => t.missing === t.modules.length), true);
  await env.bg.choosePacks(['Programação']);
  const ids = env.local.modules.map((m) => m.id).sort();
  assert.deepEqual(ids, packModules().filter((m) => m.track === 'Programação').map((m) => m.id).sort());
  await env.bg.syncPacks();
  await env.bg.setup();
  assert.deepEqual(env.local.modules.map((m) => m.id).sort(), ids);
  // versão nova dos pacotes: módulo novo entra só se for da trilha escolhida
  const f = 'modulos/exemplo.json';
  const pack = JSON.parse(readFileSync(new URL(EXEMPLOS + 'exemplo.json', ROOT), 'utf8'));
  const l = { videoId: 'aaaaaaaaaaa', title: 'Aula' };
  pack.modules.push({ id: 'novo-prog', title: 'Novo', track: 'Programação', lessons: [l] }, { id: 'novo-outro', title: 'Outro', track: 'Dinheiro e economia', lessons: [l] });
  env.files[f] = JSON.stringify(pack);
  await env.bg.syncPacks();
  assert.equal(env.local.modules.some((m) => m.id === 'novo-prog'), true);
  assert.equal(env.local.modules.some((m) => m.id === 'novo-outro'), false);
  // dá para adicionar outra trilha depois, sem perder a primeira
  await env.bg.choosePacks(['Dinheiro e economia']);
  assert.equal(env.local.modules.some((m) => m.id === 'novo-outro'), true);
  assert.deepEqual(plain(env.local.packChoice.tracks), ['Programação', 'Dinheiro e economia']);
});

test('começar sem trilhas: nada entra depois sozinho', async () => {
  const env = makeEnv();
  await env.bg.markInstall();
  await env.bg.choosePacks([]);
  await env.bg.setup();
  assert.deepEqual(plain(env.local.modules), []);
  assert.deepEqual(plain(env.local.packChoice.tracks), []);
});

test('corrida entre a instalação e a escolha: vale a escolha, em qualquer ordem', async () => {
  for (const order of [['install', 'choose', 'sync'], ['choose', 'install', 'sync'], ['sync', 'choose', 'install']]) {
    const env = makeEnv();
    const run = { install: () => env.listeners.installed[0]({ reason: 'install' }), choose: () => env.bg.choosePacks(['Programação']), sync: () => env.bg.syncPacks() };
    await Promise.all(order.map((k) => run[k]()));
    await env.bg.syncPacks();
    assert.equal(env.local.modules.every((m) => m.track === 'Programação'), true, order.join(' > '));
    assert.equal(env.local.modules.length, 5, order.join(' > '));
    assert.deepEqual(plain(env.local.packChoice.tracks), ['Programação'], order.join(' > '));
  }
});

test('módulo próprio criado antes da escolha não traz os pacotes', async () => {
  const env = makeEnv();
  await env.bg.markInstall();
  env.local.modules = [ownModule];
  await env.bg.syncPacks();
  assert.equal(env.local.modules.length, 1);
});

test('atualização da extensão (não instalação) não marca escolha pendente', async () => {
  const env = makeEnv();
  await env.listeners.installed[0]({ reason: 'update' });
  assert.equal(env.local.packChoice, undefined);
});

test('página pede as trilhas e recebe a resposta depois', async () => {
  const env = makeEnv();
  const ask = (msg) => new Promise((ok) => assert.equal(env.listeners.message[0](msg, {}, ok), true));
  const r = await ask({ type: 'ytk-packs' });
  assert.equal(r.ok, true);
  assert.equal(r.tracks.length, 7);
  const added = await ask({ type: 'ytk-packs-add', tracks: ['Programação'] });
  assert.deepEqual(plain(added), { ok: true, added: 5 });
});

test('autoPacks desligado não mexe nos módulos', async () => {
  const env = makeEnv();
  env.local.settings = { autoPacks: false };
  await env.bg.setup();
  assert.equal(env.local.modules, undefined);
});

test('instalação da loja (não dev) não vigia arquivos', async () => {
  const env = makeEnv({ installType: 'normal' });
  await env.bg.setup();
  assert.equal(env.calls.alarms.length, 0);
});

test('arquivo mudou: espera firmar e recarrega uma vez', async () => {
  const env = makeEnv();
  await env.bg.setup();
  await env.bg.devTick();
  assert.equal(env.calls.reload, 0, 'nada mudou');
  env.files['src/content.css'] = readFileSync(new URL('src/content.css', ROOT), 'utf8') + '\n/* mudou */';
  await env.bg.devTick();
  assert.equal(env.calls.reload, 0, 'primeira vez que vê a mudança: espera');
  await env.bg.devTick();
  assert.equal(env.calls.reload, 1, 'mudança firmou: recarrega');
});

test('devAutoReload desligado não recarrega', async () => {
  const env = makeEnv();
  await env.bg.setup();
  env.local.settings = { devAutoReload: false };
  env.files['popup.js'] = 'mudou';
  await env.bg.devTick();
  await env.bg.devTick();
  assert.equal(env.calls.reload, 0);
});

test('módulo excluído não volta numa nova inicialização', async () => {
  const env = makeEnv();
  env.local.modules = [ownModule];
  await env.bg.choosePacks(['Programação']);
  const removed = env.local.modules.find((m) => m.id !== 'meu').id;
  env.local.modules = env.local.modules.filter((m) => m.id !== removed);
  await env.bg.setup();
  assert.ok(!env.local.modules.some((m) => m.id === removed));
});

test('ao abrir o navegador com o service worker antigo guardado, recarrega; com o atual, segue', async () => {
  const env = makeEnv();
  env.local.modules = [{ id: 'meu', title: 'Meu módulo', lessons: [{ videoId: 'aaaaaaaaaaa' }] }];
  env.local.packChoice = { tracks: ['Programação'], at: 1 };
  await env.bg.startup();
  assert.equal(env.calls.reload, 0);
  assert.ok(env.local.modules.length > 1, 'e faz o de sempre');
  env.files['src/shared.js'] = readFileSync(new URL('src/shared.js', ROOT), 'utf8').replace('function hashString(str) {', 'function hashString(str) { // mudou');
  await env.bg.startup();
  assert.equal(env.calls.reload, 1);
  const loja = makeEnv({ installType: 'normal', files: { 'src/shared.js': 'outro' } });
  await loja.bg.startup();
  assert.equal(loja.calls.reload, 0, 'instalação da loja não se recarrega');
});

test('trilhas que vêm na extensão: aparecem para escolher e nada entra sem pedir', async () => {
  const novo = makeEnv({ packs: false });
  await novo.listeners.installed[0]({ reason: 'install' });
  await novo.bg.setup();
  assert.equal(novo.local.modules, undefined);
  const list = plain(await novo.bg.packList());
  assert.deepEqual(list.map((t) => t.name), ['Programação do zero', 'Desenvolvimento web', 'Git e GitHub', 'Matemática básica', 'Estatística para dados']);
  assert.ok(list.every((t) => t.lessons >= 8 && t.lessons <= 14 && t.missing === 1));
  await novo.bg.choosePacks(['Matemática básica']);
  await novo.bg.syncPacks();
  assert.deepEqual(plain(novo.local.modules.map((m) => m.track)), ['Matemática básica']);
  await novo.bg.choosePacks(['Git e GitHub']);
  assert.deepEqual(plain(novo.local.modules.map((m) => m.track)).sort(), ['Git e GitHub', 'Matemática básica']);

  const antigo = makeEnv({ packs: false });
  antigo.local.modules = [ownModule];
  await antigo.bg.setup();
  assert.deepEqual(plain(antigo.local.modules), [ownModule]);
});

test('responde à página com a identidade da aba', () => {
  const env = makeEnv();
  assert.equal(env.listeners.message.length, 1);
  const ask = (msg, sender) => {
    let got;
    env.listeners.message[0](msg, sender, (r) => { got = r; });
    return got && JSON.parse(JSON.stringify(got));
  };
  assert.deepEqual(ask({ type: 'ytk-tab-id' }, { tab: { id: 42 } }), { id: 'tab:42' });
  assert.deepEqual(ask({ type: 'ytk-tab-id' }, { tab: { id: 0 } }), { id: 'tab:0' });
  // sem aba (popup, opções) ou id estranho: resposta vazia, a página usa o próprio id
  assert.deepEqual(ask({ type: 'ytk-tab-id' }, {}), { id: '' });
  assert.deepEqual(ask({ type: 'ytk-tab-id' }, { tab: { id: -1 } }), { id: '' });
  // outras mensagens não são respondidas
  assert.equal(ask({ type: 'outra' }, { tab: { id: 42 } }), undefined);
  assert.equal(ask(null, { tab: { id: 42 } }), undefined);
});
test('sem pacotes na pasta, quem já tinha módulos prontos não perde nada', async () => {
  const vazio = () => makeEnv({ packs: false, files: { 'modulos/index.json': '{"packs":[]}' } });
  const novo = vazio();
  await novo.listeners.installed[0]({ reason: 'install' });
  await novo.bg.setup();
  assert.equal(novo.local.modules, undefined);
  assert.deepEqual(plain(await novo.bg.packList()), []);

  // quem usava a versão com pacotes: módulos, progresso e controle dos pacotes ficam como estavam
  const antigo = makeEnv();
  antigo.local.modules = [ownModule];
  await antigo.bg.choosePacks(['Programação']);
  const antes = plain(antigo.local);
  const depois = vazio();
  Object.assign(depois.local, structuredClone(antes), { 'p:aaaaaaaaaaa': { t: 10, d: 20, done: true } });
  await depois.listeners.installed[0]({ reason: 'update' });
  await depois.bg.setup();
  await depois.bg.syncPacks();
  assert.deepEqual(plain(depois.local.modules), antes.modules);
  assert.deepEqual(plain(depois.local.packState), antes.packState);
  assert.equal(depois.local['p:aaaaaaaaaaa'].done, true);
});

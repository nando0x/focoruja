// Teste de ponta a ponta da recarga automática, num Chromium separado com perfil temporário
// (nunca o navegador ou a conta do usuário). Uso: npm run e2e
// Precisa de um Chromium que aceite --load-extension (o do Playwright serve). CHROME_PATH muda o caminho.
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, appendFileSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url);
const PORT = Number(process.env.E2E_PORT || 9333);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const dirs = existsSync(base) ? readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const d of dirs) {
    const p = join(base, d, 'chrome-win64', 'chrome.exe');
    if (existsSync(p)) return p;
  }
  throw new Error('Chromium não encontrado; defina CHROME_PATH');
}

async function targets() {
  return (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };
  const ready = new Promise((r) => (ws.onopen = r));
  return {
    ready,
    close: () => ws.close(),
    async eval(expression) {
      await ready;
      const msgId = ++id;
      ws.send(JSON.stringify({ id: msgId, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
      const m = await new Promise((r) => pending.set(msgId, r));
      if (m.result && m.result.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails));
      return m.result && m.result.result ? m.result.result.value : undefined;
    }
  };
}

async function waitFor(fn, ms, label) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await sleep(1000);
  }
  throw new Error('tempo esgotado: ' + label);
}

const work = mkdtempSync(join(tmpdir(), 'ytk-e2e-'));
const ext = join(work, 'ext');
const profile = join(work, 'profile');
for (const f of ['manifest.json', 'popup.html', 'popup.js', 'options.html', 'options.js', 'pages.css', 'src', 'icons', 'modulos']) {
  cpSync(new URL(f, ROOT), join(ext, f), { recursive: true });
}
cpSync(new URL('tests/harness/pacotes', ROOT), join(ext, 'modulos'), { recursive: true }); // a extensão vem sem módulos

// Carrega como "sem compactação" via DevTools (Extensions.loadUnpacked), igual ao botão do
// brave://extensions. Com --load-extension o Chromium desativa a extensão quando ela se recarrega.
const chrome = spawn(findChrome(), [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--enable-unsafe-extension-debugging',
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'
], { stdio: 'ignore' });

async function loadUnpacked(path) {
  const ver = await waitFor(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(), 20000, 'Chromium abrir');
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const reply = new Promise((r) => (ws.onmessage = (e) => r(JSON.parse(e.data))));
  ws.send(JSON.stringify({ id: 1, method: 'Extensions.loadUnpacked', params: { path } }));
  const m = await reply;
  ws.close();
  if (!m.result) throw new Error('loadUnpacked: ' + JSON.stringify(m.error));
  return m.result.id;
}

let failed = false;
const check = (cond, msg) => {
  console.log((cond ? 'ok   ' : 'ERRO ') + msg);
  if (!cond) failed = true;
};

// Liga o modo do desenvolvedor pela página chrome://extensions (o mesmo que o interruptor faz),
// como no brave://extensions do usuário. Sem ele o Chromium desativa a extensão sem compactação
// quando ela se recarrega (DISABLE_UNSUPPORTED_DEVELOPER_EXTENSION).
async function enableDeveloperMode() {
  const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?chrome://extensions`, { method: 'PUT' })).json();
  const c = cdp(t.webSocketDebuggerUrl);
  await sleep(1500);
  const on = await c.eval(`new Promise(r => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, () =>
    chrome.developerPrivate.getProfileConfiguration(p => r(p.inDeveloperMode))))`);
  c.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`);
  return on;
}

try {
  await waitFor(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok, 20000, 'Chromium abrir');
  check(await enableDeveloperMode(), 'modo do desenvolvedor ligado no perfil de teste');
  await loadUnpacked(ext);
  const sw = await waitFor(async () => (await targets()).find((t) => t.type === 'service_worker' && t.url.endsWith('/src/background.js')), 45000, 'service worker');
  const extId = new URL(sw.url).host;
  let swc = cdp(sw.webSocketDebuggerUrl);
  const pending = await waitFor(() => swc.eval(`chrome.storage.local.get(null).then(r => r.packChoice && r.packChoice.pending && !r.modules)`), 15000, 'instalação marcada');
  check(pending, 'instalação nova: nenhum módulo entra antes da escolha');
  const expected = JSON.parse(readFileSync(new URL('tests/harness/pacotes/index.json', ROOT))).packs
    .reduce((a, f) => a + JSON.parse(readFileSync(new URL('tests/harness/pacotes/' + f, ROOT))).modules.length, 0);
  const alarm = await waitFor(() => swc.eval(`chrome.alarms.getAll().then(a => a.map(x => x.name + ':' + x.periodInMinutes).join(','))`), 15000, 'alarme')
    .catch(() => '');
  check(/ytk-dev-watch/.test(alarm), 'alarme de vigiar arquivos criado: ' + alarm);
  await swc.eval('self.__e2eVelho = 1');

  // Abre o YouTube (perfil temporário, sem login) e marca a página.
  const page = await (await fetch(`http://127.0.0.1:${PORT}/json/new?https://www.youtube.com/`, { method: 'PUT' })).json();
  const pc = cdp(page.webSocketDebuggerUrl);
  // boas-vindas de verdade: a página pede as trilhas ao service worker, e a escolha volta para ele
  const offered = await waitFor(() => pc.eval(`document.querySelectorAll('.ytk-ola-track input').length`), 30000, 'boas-vindas no YouTube');
  const press = (label) => pc.eval(`(() => { const b = [...document.querySelectorAll('.ytk-ola button')].find((x) => x.textContent === ${JSON.stringify(label)}); if (b) b.click(); return !!b; })()`);
  await pc.eval(`document.querySelectorAll('.ytk-ola-track input').forEach((i) => i.click()); true`);
  for (const label of ['Continuar', 'Continuar', 'Ver minha primeira aula']) {
    await press(label);
    await sleep(500);
  }
  const count = await waitFor(() => swc.eval(`chrome.storage.local.get('modules').then(r => (r.modules || []).length)`), 15000, 'pacotes');
  check(count === expected, `as ${offered} trilhas escolhidas entraram pelo service worker (${count}/${expected})`);
  swc.close();
  const panel = await waitFor(() => pc.eval(`document.querySelectorAll('.ytk-track').length`), 30000, 'painel no YouTube');
  check(panel >= 5, `painel com trilhas no youtube.com (${panel} trilhas)`);
  await pc.eval(`window.__antes = 1`);

  // Muda um arquivo da extensão, como faria um merge na main.
  appendFileSync(join(ext, 'src', 'content.css'), '\n.ytk-e2e-marca { --e2e: 1; }\n');
  const t0 = Date.now();
  // Não se conectar ao service worker enquanto espera: o DevTools preso nele segura a recarga.
  const reloaded = await waitFor(async () => {
    const t = (await targets()).find((x) => x.id === page.id);
    if (!t) return false;
    const c = cdp(t.webSocketDebuggerUrl);
    try {
      return await c.eval(`window.__antes === undefined && document.querySelectorAll('.ytk-track').length > 0`);
    } finally {
      c.close();
    }
  }, 120000, "aba recarregar");
  check(reloaded, `aba do YouTube recarregou sozinha com o painel de volta (${Math.round((Date.now() - t0) / 1000)} s)`);

  const swNew = await waitFor(async () => (await targets()).find((x) => x.type === 'service_worker' && x.url.includes(extId)), 30000, 'service worker novo');
  const c2 = cdp(swNew.webSocketDebuggerUrl);
  check(await c2.eval('self.__e2eVelho === undefined'), 'a extensão foi recarregada (service worker novo)');
  check(/e2e-marca/.test(await c2.eval(`fetch(chrome.runtime.getURL('src/content.css')).then(r => r.text())`)), 'a extensão está com o arquivo novo');
  c2.close();
  pc.close();

  // Identidade da aba (Só 10 minutos): o service worker responde com o id da aba de quem pergunta,
  // e o id continua o mesmo depois de recarregar a página. Uma página da extensão numa aba serve de exemplo.
  const opt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?chrome-extension://${extId}/options.html`, { method: 'PUT' })).json();
  const oc = cdp(opt.webSocketDebuggerUrl);
  const askTab = () => waitFor(() => oc.eval(`chrome.runtime.sendMessage({ type: 'ytk-tab-id' }).then((r) => r && r.id)`), 15000, 'identidade da aba');
  const id1 = await askTab();
  await oc.eval('setTimeout(() => location.reload(), 0); true');
  await sleep(2000);
  const id2 = await askTab();
  check(/^tab:\d+$/.test(id1) && id1 === id2, `service worker responde a identidade da aba, igual depois de recarregar (${id1} / ${id2})`);
  oc.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${opt.id}`);
} catch (err) {
  console.log('ERRO ' + err.message);
  failed = true;
  // Diagnóstico: estado da extensão e da aba no momento da falha.
  try {
    const list = await targets();
    console.log('alvos:', JSON.stringify(list.map((t) => [t.type, t.url.slice(0, 60)])));
    const swT = list.find((t) => t.type === 'service_worker' && t.url.endsWith('/src/background.js'));
    if (swT) {
      const id = new URL(swT.url).host;
      const o = await (await fetch(`http://127.0.0.1:${PORT}/json/new?chrome-extension://${id}/options.html`, { method: 'PUT' })).json();
      await sleep(2000);
      const oc = cdp(o.webSocketDebuggerUrl);
      console.log('extensão:', JSON.stringify(await oc.eval(`Promise.all([chrome.storage.session.get(null), chrome.alarms.getAll(), fetch('/src/content.css').then(r => r.text()).then(t => /e2e-marca/.test(t))])`)));
      oc.close();
    }
    const yt = list.find((t) => t.type === 'page' && t.url.includes('youtube.com'));
    if (yt) {
      const c = cdp(yt.webSocketDebuggerUrl);
      console.log('aba:', JSON.stringify(await c.eval(`[document.visibilityState, document.hasFocus(), window.__antes, !!document.querySelector('.ytk-update-bar'), document.activeElement && document.activeElement.tagName]`)));
      c.close();
    }
  } catch (e) {
    console.log('diagnóstico falhou: ' + e.message);
  }
} finally {
  chrome.kill();
  await sleep(1500);
  try { rmSync(work, { recursive: true, force: true }); } catch {}
}
process.exit(failed ? 1 : 0);

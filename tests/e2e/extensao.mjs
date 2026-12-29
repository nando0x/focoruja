// Auxiliar dos testes com a extensão de verdade: Chromium do Playwright, perfil e pasta de downloads temporários
// (nunca o navegador, a conta ou a pasta Downloads do usuário).
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cdp, findChrome, sleep } from './lib.mjs';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PARTS = ['manifest.json', 'popup.html', 'popup.js', 'options.html', 'options.js', 'pages.css', 'src', 'icons', 'modulos'];

export async function waitFor(fn, ms, label) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await sleep(500);
  }
  throw new Error('tempo esgotado: ' + label);
}

// Cópia de trabalho para dentro de `dir` (como um merge na pasta que o navegador carrega).
export function copyCurrent(dir) {
  for (const f of PARTS) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
}

// Uma versão de antes da permissão "downloads" e com módulos prontos. O histórico público começa na 2.0.0: sem outro
// repositório em REPO_ANTIGO, é a atual com número antigo, sem as permissões, sem o backup automático e com os
// módulos de exemplo da página de teste.
export function copyOld(dir, ref = 'v1.21.0') {
  try {
    const tar = execFileSync('git', ['-C', process.env.REPO_ANTIGO || ROOT, 'archive', ref, ...PARTS], { maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'] });
    execFileSync('tar', ['-xf', '-'], { cwd: dir, input: tar });
    return ref;
  } catch {
    copyCurrent(dir);
    const file = join(dir, 'manifest.json');
    const man = JSON.parse(readFileSync(file, 'utf8'));
    man.permissions = man.permissions.filter((p) => !p.startsWith('downloads'));
    man.version = '1.0.0';
    writeFileSync(file, JSON.stringify(man, null, 2));
    const worker = join(dir, 'src', 'background.js');
    const code = readFileSync(worker, 'utf8');
    const start = 'function autoBackup(force = false) {'; // exposta em __ytkBackground: é por ela que a extensão nota o código trocado
    if (!code.includes(start)) throw new Error('autoBackup mudou de nome: ajuste copyOld');
    writeFileSync(worker, code.replace(start, start + " return Promise.resolve({ result: 'skip' });"));
    cpSync(join(ROOT, 'tests', 'harness', 'pacotes'), join(dir, 'modulos'), { recursive: true });
    return 'versão atual sem a permissão e sem o backup automático';
  }
}

export function makeRig() {
  const work = mkdtempSync(join(tmpdir(), 'ytk-ext-'));
  const [ext, profile, dl] = ['ext', 'profile', 'downloads'].map((d) => join(work, d));
  for (const d of [ext, dl, join(profile, 'Default')]) mkdirSync(d, { recursive: true });
  const prefsFile = join(profile, 'Default', 'Preferences');
  const port = 20000 + Math.floor(Math.random() * 20000);
  const http = async (path, opts) => (await fetch(`http://127.0.0.1:${port}${path}`, opts)).json();
  let chrome = null;

  const rig = {
    ext, dl, http,
    get pid() { return chrome.pid; },
    setPrompt(ask) {
      const p = existsSync(prefsFile) ? JSON.parse(readFileSync(prefsFile, 'utf8')) : {};
      p.download = { ...p.download, default_directory: dl, prompt_for_download: ask, directory_upgrade: true };
      p.savefile = { ...p.savefile, default_directory: dl };
      writeFileSync(prefsFile, JSON.stringify(p));
    },
    async start({ args = ['--headless=new'] } = {}) {
      chrome = spawn(findChrome(), [...args, `--remote-debugging-port=${port}`, '--enable-unsafe-extension-debugging',
        `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
      await waitFor(() => http('/json/version'), 20000, 'Chromium abrir');
      // trava de segurança: nada é gravado se a pasta de downloads não for a temporária
      const dir = await rig.inPage('chrome://settings', `new Promise((r) => chrome.settingsPrivate.getPref('download.default_directory', (p) => r(p.value)))`);
      if (dir !== dl) throw new Error('a pasta de downloads do teste não é a temporária: ' + dir);
    },
    async stop() {
      if (!chrome) return;
      const done = new Promise((r) => chrome.once('exit', r));
      // fecha pelo navegador, para o perfil ser gravado como quando a pessoa fecha a janela
      try {
        const c = cdp((await http('/json/version')).webSocketDebuggerUrl);
        await Promise.race([c.send('Browser.close'), sleep(3000)]);
        c.close();
      } catch {}
      await Promise.race([done, sleep(5000)]);
      chrome.kill();
      chrome = null;
      await sleep(1000);
    },
    async cleanup() {
      await rig.stop();
      for (let i = 0; i < 10 && existsSync(work); i++) {
        await sleep(500);
        try { rmSync(work, { recursive: true, force: true }); } catch {}
      }
    },
    // como a extensão está gravada no perfil: location 4 = carregada sem compactação, como no brave://extensions
    saved(id) {
      for (const f of ['Secure Preferences', 'Preferences']) {
        const file = join(profile, 'Default', f);
        const s = existsSync(file) && ((JSON.parse(readFileSync(file, 'utf8')).extensions || {}).settings || {})[id];
        if (s) return { location: s.location, permissions: (s.granted_permissions || {}).api };
      }
      return null;
    },
    async open(url) {
      const t = await http('/json/new?' + url, { method: 'PUT' });
      const c = cdp(t.webSocketDebuggerUrl);
      return { id: t.id, eval: (x) => c.eval(x), send: c.send, close: async () => { c.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {}); } };
    },
    async inPage(url, expr, wait = 1200) {
      const p = await rig.open(url);
      try {
        await sleep(wait);
        return await p.eval(expr);
      } finally {
        await p.close();
      }
    },
    // Modo do desenvolvedor + "Carregar sem compactação", como em brave://extensions.
    async load() {
      await waitFor(() => rig.inPage('chrome://extensions', `new Promise((r) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, () => r(1)))`), 15000, 'modo do desenvolvedor');
      const c = cdp((await http('/json/version')).webSocketDebuggerUrl);
      const m = await c.send('Extensions.loadUnpacked', { path: ext });
      c.close();
      if (!m.result) throw new Error('loadUnpacked: ' + JSON.stringify(m.error));
      return m.result.id;
    },
    info: (id) => rig.inPage('chrome://extensions', `new Promise((r) => chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true, includeTerminated: true }, (l) => {
      const x = l.find((e) => e.id === '${id}');
      r(x ? { state: x.state, version: x.version, permissions: (x.permissions.simplePermissions || []).map((p) => p.message), reasons: Object.entries(x.disableReasons).filter(([, v]) => v).map(([k]) => k), errors: [...x.manifestErrors, ...x.runtimeErrors].map((e) => e.message) } : null); }))`),
    files: () => readdirSync(dl, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath || f.path, f.name).slice(dl.length + 1).replace(/\\/g, '/')).sort()
  };
  rig.setPrompt(false);
  return rig;
}

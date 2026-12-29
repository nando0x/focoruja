// Auxiliares dos testes de ponta a ponta na página de teste (tests/harness): sobe o servidor e um
// Chromium headless com perfil temporário (nunca o navegador ou a conta do usuário) e fala com ele por CDP.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const dirs = existsSync(base) ? readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const d of dirs) {
    const p = join(base, d, 'chrome-win64', 'chrome.exe');
    if (existsSync(p)) return p;
  }
  throw new Error('Chromium não encontrado; defina CHROME_PATH');
}

export function cdp(wsUrl) {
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
  const send = async (method, params = {}) => {
    await ready;
    const msgId = ++id;
    ws.send(JSON.stringify({ id: msgId, method, params }));
    return new Promise((r) => pending.set(msgId, r));
  };
  return {
    close: () => ws.close(),
    send,
    async eval(expression) {
      const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails));
      return m.result && m.result.result ? m.result.result.value : undefined;
    }
  };
}

// Roda fn(t) com a página de teste aberta e encerra tudo no fim. Sai com código 1 se algo falhar.
// Portas aleatórias por padrão: rodar um teste logo depois do outro não esbarra na porta que ainda está fechando.
export async function runHarness(fn, opts = {}) {
  const httpPort = opts.httpPort || 20000 + Math.floor(Math.random() * 20000);
  const cdpPort = opts.cdpPort || httpPort + 1;
  const base = `http://127.0.0.1:${httpPort}`;
  const work = mkdtempSync(join(tmpdir(), 'ytk-e2e-'));
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const server = spawn('python', [join(root, 'tests', 'harness', 'serve.py'), String(httpPort)], { stdio: 'ignore' });
  const chrome = spawn(findChrome(), [
    '--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${join(work, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,900', 'about:blank'
  ], { stdio: 'ignore' });

  let failures = 0;
  const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'ERRO'} ${label}${ok ? '' : `: veio ${JSON.stringify(got)}, esperado ${JSON.stringify(want)}`}`);
  };

  try {
    let page = null;
    for (let i = 0; i < 30 && !page; i++) {
      await sleep(500);
      try {
        const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
        page = list.find((t) => t.type === 'page');
      } catch {}
    }
    if (!page) throw new Error('Chromium não respondeu');
    let up = false;
    for (let i = 0; i < 30 && !up; i++) {
      try { up = (await fetch(base + '/tests/harness/seed.js')).ok; } catch { await sleep(300); }
    }
    if (!up) throw new Error('servidor da página de teste não subiu');
    const c = cdp(page.webSocketDebuggerUrl);
    await c.send('Page.enable');
    const t = {
      c,
      check,
      eval: (expr) => c.eval(expr),
      // abre a página e espera o HTML e os scripts carregarem (as fotos dos canais vêm da internet e podem
      // atrasar o evento load); tenta de novo se o Chromium ignorar a navegação. Depois dá `wait` ms ao content.js
      go: async (path, wait = 3500) => {
        const home = /^\/(\?|$)/.test(path);
        let info = '';
        for (let attempt = 0; attempt < 3; attempt++) {
          const start = Date.now(); // a espera conta a partir desta tentativa
          const nav = await c.send('Page.navigate', { url: base + path });
          info = (nav.result && nav.result.errorText) || '';
          const until = Date.now() + 8000;
          while (Date.now() < until) {
            await sleep(200);
            let st = null;
            try {
              st = await c.eval(`[location.href, document.readyState]`);
            } catch {}
            if (st && st[0].startsWith(base) && st[1] !== 'loading') {
              // máquina lenta: na página inicial, `wait` só vale depois que o painel apareceu
              for (let k = 0; home && k < 50 && !(await c.eval(`!!document.querySelector('.ytk-home > *')`)); k++) await sleep(200);
              await sleep(Math.max(0, wait - (Date.now() - start)));
              return;
            }
            if (st) info = ((nav.result && nav.result.errorText) || '') + ' ' + st.join(' ');
          }
          console.log(`(nova tentativa de abrir ${path}: ${info.slice(-160)})`);
        }
        throw new Error('a página não carregou: ' + path + ' ' + info.slice(-160));
      },
      // tecla "de verdade" (evento confiável), com modificadores: 1 Alt, 2 Ctrl, 4 Meta, 8 Shift
      key: async (key, code, { modifiers = 0, text = '', keyCode = 0 } = {}) => {
        const common = { key, code, modifiers, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
        await c.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...common });
        await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...common });
      },
      send: (method, params) => c.send(method, params),
      // clique de mouse de verdade no centro do elemento (dá foco ao botão, como o usuário)
      mouse: async (selector) => {
        const box = await c.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
          el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        if (!box) throw new Error('não achei ' + selector);
        const [x, y] = box;
        await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      },
      // muda a largura da janela (null volta ao normal)
      viewport: (width, height = 900) => (width
        ? c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
        : c.send('Emulation.clearDeviceMetricsOverride')),
      shot: async (file, clip) => {
        const r = await c.send('Page.captureScreenshot', clip ? { clip: { ...clip, scale: 1 } } : {});
        writeFileSync(file, Buffer.from(r.result.data, 'base64'));
      },
      moduleLessons: (mid) => c.eval(`JSON.parse(localStorage.getItem('ytk-mock:modules')).find((m) => m.id === '${mid}').lessons.map((l) => l.videoId)`),
      toasts: () => c.eval(`[...document.querySelectorAll('.ytk-toast')].map((x) => x.textContent).join(' | ')`)
    };
    await fn(t);
    c.close();
  } catch (err) {
    failures++;
    console.log('ERRO ' + err.message);
  } finally {
    chrome.kill();
    server.kill();
    // o Chromium demora um pouco para soltar os arquivos do perfil temporário
    for (let i = 0; i < 10 && existsSync(work); i++) {
      await sleep(500);
      try { rmSync(work, { recursive: true, force: true }); } catch {}
    }
  }
  console.log(failures ? `${failures} falha(s)` : 'tudo certo');
  process.exit(failures ? 1 : 0);
}

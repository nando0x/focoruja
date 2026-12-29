// Carrega src/shared.js num contexto isolado, com um chrome.storage falso em memória.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Opções (para simular duas abas): `store` compartilhado, `navigator` com uma trava falsa e
// `delay` em ms em cada leitura/gravação do storage (abre a janela entre ler e gravar).
// `connect`: a página do YouTube (outra origem) falando com o service worker pela porta das travas.
// `timers`: troca relógio e temporizadores.
// `failSet: n` faz a gravação número n falhar e `failRemove: true` faz as remoções falharem.
export function loadShared({ store = {}, navigator, delay = 0, failSet = 0, failRemove = false, connect, timers = {} } = {}) {
  let sets = 0;
  const wait = () => (delay ? new Promise((r) => setTimeout(r, delay)) : null);
  const chrome = {
    storage: {
      local: {
        get: async (keys) => {
          await wait();
          if (keys == null) return { ...store };
          const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
          const out = {};
          for (const k of list) if (k in store) out[k] = structuredClone(store[k]);
          return out;
        },
        set: async (obj) => { await wait(); if (++sets === failSet) throw new Error('disco cheio'); Object.assign(store, structuredClone(obj)); },
        remove: async (keys) => { await wait(); if (failRemove) throw new Error('falhou'); for (const k of [].concat(keys)) delete store[k]; },
        clear: async () => { for (const k of Object.keys(store)) delete store[k]; }
      },
      onChanged: { addListener() {} }
    }
  };
  if (connect) chrome.runtime = { connect };
  const ctx = vm.createContext({ chrome, console, URL, Date, Math, JSON, structuredClone, setTimeout, clearTimeout, ...(navigator ? { navigator } : {}), ...(connect ? { location: { protocol: 'https:' } } : {}), ...timers });
  vm.runInContext(readFileSync(new URL('../src/shared.js', import.meta.url), 'utf8') + '\n;globalThis.YTK = YTK;', ctx);
  return { YTK: ctx.YTK, store };
}

// Trava como a navigator.locks do navegador (exclusiva por nome), para dividir entre contextos.
export function fakeLocks() {
  const tails = new Map();
  return {
    request(name, fn) {
      const prev = tails.get(name) || Promise.resolve();
      const run = prev.then(() => fn());
      tails.set(name, run.catch(() => {}));
      return run;
    }
  };
}

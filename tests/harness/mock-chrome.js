// chrome.storage.local falso, guardado no localStorage da página de teste (prefixo ytk-mock:).
(() => {
  const P = 'ytk-mock:';
  const listeners = [];
  const read = () => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(P)) out[k.slice(P.length)] = JSON.parse(localStorage.getItem(k));
    }
    return out;
  };
  const emit = (changes) => listeners.forEach((fn) => fn(changes, 'local'));
  const local = {
    async get(keys) {
      const all = read();
      if (keys == null) return all;
      const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
      const out = {};
      for (const k of list) if (k in all) out[k] = all[k];
      return out;
    },
    async set(obj) {
      const all = read();
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { oldValue: all[k], newValue: v };
        localStorage.setItem(P + k, JSON.stringify(v));
      }
      emit(changes);
    },
    async remove(keys) {
      const all = read();
      const changes = {};
      for (const k of [].concat(keys)) {
        changes[k] = { oldValue: all[k] };
        localStorage.removeItem(P + k);
      }
      emit(changes);
    },
    async clear() {
      Object.keys(read()).forEach((k) => localStorage.removeItem(P + k));
    }
  };
  // runtime.sendMessage imita o service worker só na pergunta da identidade da aba ('ytk-tab-id'):
  // o id fica no sessionStorage, que sobrevive ao F5 na mesma aba, como o sender.tab.id de verdade.
  // localStorage 'ytk-mock-no-tab-id' = '1' simula o service worker sem responder.
  const tabNumber = () => {
    let n = sessionStorage.getItem('ytk-mock-tab');
    if (!n) sessionStorage.setItem('ytk-mock-tab', (n = String(1 + Math.floor(Math.random() * 100000))));
    return Number(n);
  };
  // ?pacotes=0 liga "sem trilhas" (vale até ?pacotes=1, mesmo trocando de página)
  const packsParam = new URLSearchParams(location.search).get('pacotes');
  if (packsParam === '0') localStorage.setItem('ytk-mock-empty-packs', '1');
  if (packsParam === '1') localStorage.removeItem('ytk-mock-empty-packs');
  const runtime = {
    id: 'mock',
    async sendMessage(msg) {
      if (localStorage.getItem('ytk-mock-no-tab-id') === '1') throw new Error('Could not establish connection. Receiving end does not exist.');
      if (msg && msg.type === 'ytk-tab-id') return { id: 'tab:' + tabNumber() };
      // trilhas prontas: imita o choosePacks de src/background.js com as mesmas funções de shared.js
      // (localStorage 'ytk-mock-no-packs' = '1' simula o service worker fora do ar; 'ytk-mock-empty-packs' = '1',
      // a pasta modulos/ sem nenhuma trilha, como a extensão vem)
      if (msg && (msg.type === 'ytk-packs' || msg.type === 'ytk-packs-add')) {
        if (localStorage.getItem('ytk-mock-no-packs') === '1') return { ok: false, error: 'fora do ar' };
        const index = localStorage.getItem('ytk-mock-empty-packs') === '1' ? { packs: [] } : await (await fetch('/tests/harness/pacotes/index.json')).json();
        const packs = await Promise.all(index.packs.map(async (f) => (await fetch('/tests/harness/pacotes/' + f)).json()));
        const packModules = packs.flatMap((p) => p.modules);
        const all = read();
        if (msg.type === 'ytk-packs') return { ok: true, tracks: YTK.packCatalog(packModules, all.modules) };
        const mode = YTK.packMode(all);
        const r = YTK.addPackTracks(all.modules || [], packModules, all.packState || {}, msg.tracks);
        const data = { modules: r.modules, packState: r.state };
        if (mode !== 'all') data.packChoice = { tracks: [...new Set([...(mode === 'wait' ? [] : mode), ...msg.tracks])], at: Date.now() };
        await local.set(data);
        return { ok: true, added: r.added };
      }
      return undefined;
    }
  };
  window.chrome = { storage: { local, onChanged: { addListener: (fn) => listeners.push(fn) } }, runtime };
  window.__mockReset = () => Object.keys(read()).forEach((k) => localStorage.removeItem(P + k));
})();

// Complemento do mock-chrome.js para testar popup.html e options.html fora da extensão: abas, janelas e service worker.
// window.__tabs = [{ id, ..., state }] são as abas abertas (state = resposta de src/aba.js, ausente = não é YouTube);
// window.__calls guarda o que a página pediu. localStorage 'ytk-mock-auto' = resposta do backup automático.
(() => {
  window.__tabs = JSON.parse(localStorage.getItem('ytk-mock-tabs') || '[]');
  window.__calls = [];
  const call = (...c) => { window.__calls.push(c); };
  window.close = () => call('close');
  chrome.tabs = {
    query: async () => window.__tabs.map(({ state, ...t }) => t),
    sendMessage: async (id) => {
      const t = window.__tabs.find((x) => x.id === id);
      if (!t || !t.state) throw new Error('Could not establish connection. Receiving end does not exist.');
      return t.state;
    },
    update: async (id, p) => call('update', id, p),
    create: async (p) => call('create', p)
  };
  chrome.windows = { getCurrent: async () => ({ id: 1 }), update: async (id, p) => call('window', id, p) };
  const send = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = async (msg) => {
    if (msg.type === 'ytk-ping') return { ok: true };
    if (msg.type === 'ytk-auto-backup') return { result: localStorage.getItem('ytk-mock-auto') || 'ok' };
    return send(msg);
  };
  chrome.runtime.getManifest = () => ({ version: '0' });
  chrome.runtime.openOptionsPage = () => call('options');
})();

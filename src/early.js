// Roda no início do carregamento: aplica as classes que escondem Shorts,
// comentários etc. antes da página aparecer, e redireciona /shorts/ID.
(() => {
  const root = document.documentElement;

  const CLASS_BY_SETTING = {
    homePanel: 'ytk-home-panel',
    hideShorts: 'ytk-hide-shorts',
    hideComments: 'ytk-hide-comments',
    hideRelated: 'ytk-hide-related',
    hideEndscreen: 'ytk-hide-endscreen',
    studyMode: 'ytk-study'
  };

  let settings = { ...YTK.DEFAULT_SETTINGS };

  function applyClasses() {
    for (const [key, cls] of Object.entries(CLASS_BY_SETTING)) {
      root.classList.toggle(cls, !!settings[key]);
    }
  }

  function redirectShorts() {
    if (!settings.redirectShorts) return;
    const m = location.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/);
    if (m) location.replace('/watch?v=' + m[1]);
  }

  // Aplica os padrões já, para não piscar o conteúdo, e depois o que estiver salvo.
  applyClasses();
  YTK.getSettings().then((s) => {
    settings = s;
    applyClasses();
    redirectShorts();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.settings) return;
    settings = { ...YTK.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    applyClasses();
  });

  // O YouTube troca de página sem recarregar; checa a cada navegação.
  document.addEventListener('yt-navigate-start', redirectShorts);
  document.addEventListener('yt-navigate-finish', redirectShorts);
  let last = location.href;
  setInterval(() => {
    if (location.href !== last) {
      last = location.href;
      redirectShorts();
    }
  }, 400);
})();

// Conversa entre a aba do YouTube e o ícone da extensão (popup).
// 1) O ícone pergunta o que está aberto aqui, para reaproveitar a aba em vez de abrir outra.
// 2) A aula aberta pelo ícone traz o módulo na URL (#ytk-m=<id>): uma aula pode estar em mais de um módulo.
(() => {
  const m = location.hash.match(/^#ytk-m=([^&]+)/);
  if (m) {
    try {
      sessionStorage.setItem('ytk-ctx', decodeURIComponent(m[1]));
    } catch {}
    history.replaceState(history.state, '', location.pathname + location.search);
  }

  const events = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage;
  if (!events) return;
  events.addListener((msg, sender, reply) => {
    if (!msg || msg.type !== YTK.TAB_STATE_MSG) return false;
    const video = document.querySelector('#movie_player video');
    reply({
      home: location.pathname === '/',
      videoId: location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') || '' : '',
      playing: !!video && !video.paused && !video.ended
    });
    return false;
  });
})();

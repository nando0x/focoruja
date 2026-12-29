// Leitura de dados do próprio YouTube (canal, playlist, títulos): global YTKYT.
var YTKYT = (() => {
  // =========================================================
  // Leitura de dados do próprio YouTube (mesma origem, sem API)
  // =========================================================
  async function fetchText(url, signal) {
    const res = await fetch(url, { credentials: 'same-origin', signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  }

  function decodeEntities(str) {
    return String(str || '')
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }

  function metaTag(html, prop) {
    const re = new RegExp('<meta[^>]+(?:property|name)="' + prop + '"[^>]+content="([^"]*)"');
    const m = html.match(re);
    return m ? decodeEntities(m[1]) : '';
  }

  // Pega o objeto ytInitialData do HTML de uma página do YouTube.
  function extractInitialData(html) {
    return extractObject(html, /ytInitialData\W{0,3}\s*=\s*\{/);
  }

  function extractObject(html, pattern) {
    const at = html.search(pattern);
    if (at < 0) return null;
    const start = html.indexOf('{', at);
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = start; j < html.length; j++) {
      const c = html[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, j + 1));
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }

  function textOf(t) {
    if (!t) return '';
    if (typeof t === 'string') return t;
    if (t.simpleText) return t.simpleText;
    if (Array.isArray(t.runs)) return t.runs.map((r) => r.text).join('');
    if (t.content) return t.content;
    return '';
  }

  function parseLength(str) {
    if (!str) return 0;
    return String(str)
      .split(':')
      .map(Number)
      .reduce((acc, n) => acc * 60 + (n || 0), 0);
  }

  // Duração no formato novo: o selo "12:34" em cima da miniatura (pode haver outros selos, como "AO VIVO").
  function lockupTime(image) {
    let found = '';
    (function walk(o) {
      if (found || !o || typeof o !== 'object') return;
      const text = o.thumbnailBadgeViewModel && o.thumbnailBadgeViewModel.text;
      if (typeof text === 'string' && /^\d+(:\d\d){1,2}$/.test(text)) found = text;
      else for (const k in o) walk(o[k]);
    })(image);
    return found;
  }

  // Procura vídeos em qualquer formato que o YouTube use nos dados da página.
  function collectVideos(root) {
    const out = [];
    const seen = new Set();
    const push = (videoId, title, length) => {
      if (!videoId || seen.has(videoId)) return;
      seen.add(videoId);
      out.push({ videoId, title: title || '', length: length || 0 });
    };
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) {
        for (const x of o) walk(x);
        return;
      }
      const r = o.playlistVideoRenderer || o.videoRenderer || o.gridVideoRenderer || o.playlistPanelVideoRenderer;
      if (r && r.videoId) {
        push(r.videoId, textOf(r.title), r.lengthSeconds ? +r.lengthSeconds : parseLength(textOf(r.lengthText)));
        return;
      }
      const l = o.lockupViewModel;
      if (l && l.contentId && String(l.contentType || '').includes('VIDEO')) {
        push(l.contentId, textOf(l.metadata && l.metadata.lockupMetadataViewModel && l.metadata.lockupMetadataViewModel.title),
          parseLength(lockupTime(l.contentImage)));
        return;
      }
      for (const k in o) walk(o[k]);
    })(root);
    return out;
  }

  async function fetchOEmbed(videoId) {
    const target = 'https://www.youtube.com/watch?v=' + videoId;
    const res = await fetch('/oembed?format=json&url=' + encodeURIComponent(target));
    if (!res.ok) throw new Error('oEmbed ' + res.status);
    return res.json();
  }

  async function fetchChannelInfo(url) {
    const html = await fetchText(url);
    const data = extractInitialData(html);
    const meta = data && data.metadata && data.metadata.channelMetadataRenderer;
    const thumbs = meta && meta.avatar && meta.avatar.thumbnails;
    const name = (meta && meta.title) || metaTag(html, 'og:title');
    const img = (thumbs && thumbs.length && thumbs[thumbs.length - 1].url) || metaTag(html, 'og:image');
    if (!name && !img) throw new Error('Canal não encontrado');
    return { url, name: decodeEntities(name), avatar: img };
  }

  async function fetchChannelVideos(url) {
    const html = await fetchText(url.replace(/\/$/, '') + '/videos');
    const data = extractInitialData(html);
    return data ? collectVideos(data) : [];
  }

  async function fetchPlaylist(listId, onProgress) {
    const html = await fetchText('/playlist?list=' + encodeURIComponent(listId), AbortSignal.timeout(20000));
    const data = extractInitialData(html);
    const meta = data && data.metadata && data.metadata.playlistMetadataRenderer;
    const title = meta?.title || textOf(data?.header?.playlistHeaderRenderer?.title) || metaTag(html, 'og:title');
    let page = YTK.playlistPage(data);
    const videos = collectVideos(page.items);
    const result = { title, videos, channelName: textOf(page.owner).replace(/^(por|by) /, ''), // o cabeçalho antigo diz "por Canal"
      channelUrl: page.channelUrl, incomplete: page.incomplete };
    if (!page.token) return result;

    // Mesmo contexto WEB e continuação usados pela própria página, sempre na origem atual.
    const version = html.match(/"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/)?.[1];
    const context = extractObject(html, /"INNERTUBE_CONTEXT"\s*:\s*\{/) ||
      { client: { clientName: 'WEB', clientVersion: version || '2.20250101.00.00' } };
    const seen = new Set(videos.map((v) => v.videoId));
    const tokens = new Set();
    // Até 50 páginas (normalmente 5 mil vídeos). Uma falha nunca descarta as anteriores.
    while (page.token) {
      if (tokens.size >= 49 || tokens.has(page.token)) {
        result.incomplete = true;
        break;
      }
      tokens.add(page.token);
      onProgress?.(videos.length);
      try {
        const response = await fetch('/youtubei/v1/browse?prettyPrint=false', {
          method: 'POST', credentials: 'same-origin', redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ context, continuation: page.token }),
          signal: AbortSignal.timeout(20000)
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        page = YTK.playlistPage(await response.json());
        const more = collectVideos(page.items);
        if (!more.length) throw new Error('Página sem vídeos');
        for (const v of more) {
          if (!seen.has(v.videoId)) videos.push(v);
          seen.add(v.videoId);
        }
        result.incomplete = page.incomplete;
      } catch {
        result.incomplete = true;
        break;
      }
    }
    return result;
  }

  return { fetchText, decodeEntities, metaTag, extractInitialData, textOf, parseLength, collectVideos, fetchOEmbed, fetchChannelInfo, fetchChannelVideos, fetchPlaylist };
})();

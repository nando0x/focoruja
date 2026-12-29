// Botão "+ Estudos" nos vídeos e playlists do YouTube.
var YTKQuickAdd = (() => {
  const S = YTK;
  const { h, setKids, icon } = YTKUI;
  const cards = 'ytd-video-renderer,ytd-rich-item-renderer,ytd-grid-video-renderer,ytd-compact-video-renderer,ytd-playlist-video-renderer,yt-lockup-view-model';
  const roots = new Set();
  const dirty = new Set();
  const byVideo = new Map();
  let enabled = false, modules, frame, dialog, notice, timer, playlist, listId;

  function videoOf(card) {
    if (card.querySelector('a[href*="/shorts/"], ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2')) return;
    const link = card.querySelector('a[href^="/watch?"], a[href^="/live/"], a[href^="https://www.youtube.com/watch?"], a[href^="https://www.youtube.com/live/"]');
    if (!link) return;
    const videoId = S.parseVideoId(new URL(link.getAttribute('href'), 'https://www.youtube.com').href);
    if (!videoId) return;
    const heading = card.querySelector('#video-title, #video-title-link, .yt-lockup-metadata-view-model__title, h3');
    const title = heading?.getAttribute('title') || heading?.textContent.trim() || link.title || link.getAttribute('aria-label') || link.textContent.trim();
    return { videoId, title };
  }

  function bind(card) {
    const old = card.querySelector(':scope > .ytk-qa');
    // Um rich-item costuma envolver outro renderer. Só o cartão externo recebe o botão.
    const video = !card.parentElement?.closest(cards) && videoOf(card);
    if (!video) {
      old?.remove();
      return;
    }
    const saved = byVideo.get(video.videoId);
    const label = saved ? 'Nos estudos · ' + saved.title : '+ Estudos';
    if (old?.dataset.video === video.videoId && old.title === label) return;
    const button = old || h('button', { type: 'button', 'aria-haspopup': 'dialog' });
    button.className = 'ytk ytk-btn ytk-btn-sm ytk-qa' + (saved ? ' ytk-qa-saved' : ' ytk-btn-accent');
    button.dataset.video = video.videoId;
    button.title = label;
    setKids(button, saved ? icon('check') : null, h('span', null, label));
    if (!old) card.append(button);
  }

  // Captura antes do clique do cartão. Funciona também se o YouTube clonar um cartão inteiro.
  function onCard(e) {
    const button = e.target.closest?.('.ytk-qa');
    if (!button) return;
    e.stopPropagation();
    if (e.type !== 'click') return;
    e.preventDefault();
    const video = videoOf(button.parentElement);
    if (video) openMenu(button, video);
  }

  function hideNotice() {
    clearTimeout(timer);
    notice?.remove();
    notice = null;
  }

  function notify(text, action, onAction) {
    hideNotice();
    if (!enabled) return;
    const dismiss = () => {
      clearTimeout(timer);
      timer = setTimeout(hideNotice, action ? 10000 : 4500);
    };
    notice = h('div', {
      class: 'ytk ytk-qa-notice', role: 'status',
      onmouseenter: () => clearTimeout(timer), onmouseleave: dismiss,
      onfocusin: () => clearTimeout(timer), onfocusout: dismiss
    }, h('span', null, text), action && h('button', {
      class: 'ytk-btn ytk-btn-sm', type: 'button', onclick: async () => {
        hideNotice();
        try { await onAction(); } catch { notify('Não foi possível desfazer. Confira o módulo.'); }
      }
    }, action));
    document.body.append(notice);
    dismiss();
  }

  async function add(video, id, name) {
    dialog?.close();
    try {
      const result = await S.quickAddLesson(video, id, name);
      if (!result) return notify('Esse módulo não está mais disponível.');
      if (result.duplicate) return notify('Este vídeo já está em “' + result.title + '”.');
      notify('Aula adicionada a “' + result.title + '”.', 'Desfazer', async () => {
        await S.updateModules((list) => S.undoQuickAdd(list, result));
        notify('Adição desfeita.');
      });
    } catch {
      notify('Não foi possível salvar a aula. Tente novamente.');
    }
  }

  function openMenu(button, video) {
    dialog?.close();
    let downOutside = false; // selecionar um texto e soltar o mouse no fundo não fecha a janela
    const box = dialog = h('dialog', {
      class: 'ytk ytk-qa-menu', 'aria-label': 'Adicionar aula',
      onclose: () => {
        box.remove();
        if (dialog === box) dialog = null;
      },
      onpointerdown: (e) => { downOutside = e.target === box; },
      onclick: (e) => { if (e.target === box && downOutside) box.close(); },
      onkeydown: (e) => e.stopPropagation()
    });
    const close = h('button', { class: 'ytk-btn ytk-btn-ghost ytk-icon-btn', type: 'button', 'aria-label': 'Fechar', onclick: () => box.close() }, icon('close'));
    const header = (title) => h('div', { class: 'ytk-qa-head' }, h('strong', null, YTKCORUJA.mark(22), title), close);
    const search = h('input', {
      class: 'ytk-input', type: 'search', placeholder: 'Buscar módulo ou trilha', 'aria-label': 'Buscar módulo ou trilha',
      oninput: render, onkeydown: (e) => {
        if (e.key === 'Enter' && !e.isComposing) list.querySelector('button')?.click();
        if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); }
      }
    });
    const list = h('div', { class: 'ytk-qa-list', onkeydown: (e) => {
      if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const choices = [...list.querySelectorAll('button')];
      const next = choices.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
      (next < 0 ? search : choices[next])?.focus();
    } });
    let last;
    function render() {
      const groups = S.quickAddGroups(modules, last, search.value);
      setKids(list, groups.length ? groups.map((g) => h('section', null,
        h('h3', null, g.name || 'Sem trilha'),
        g.modules.map((m) => h('button', {
          type: 'button', class: 'ytk-qa-choice', 'data-module': m.id,
          onclick: () => add(video, m.id)
        }, m.title, m.lessons?.some((l) => l.videoId === video.videoId) ? icon('check') : null))
      )) : h('p', { class: 'ytk-muted' }, 'Nenhum módulo com esse nome.'));
      list.scrollTop = 0;
    }
    const empty = !modules.some((m) => !m.archived);
    function create() {
      const name = h('input', { class: 'ytk-input', required: true, 'aria-label': 'Nome do módulo', value: video.title, placeholder: 'Nome do módulo' });
      setKids(box, h('form', { onsubmit: (e) => {
        e.preventDefault();
        if (name.value.trim()) add(video, null, name.value.trim());
        else name.focus();
      } }, header(empty ? 'Seu primeiro módulo' : 'Novo módulo'),
      empty ? h('p', { class: 'ytk-muted' }, 'Este vídeo vira a primeira aula. Dê um nome ao assunto que você quer estudar.') : null,
      name, h('button', { class: 'ytk-btn ytk-btn-accent', type: 'submit' }, 'Criar com este vídeo')));
      name.select();
    }
    setKids(box, h('div', null, header('Adicionar aula'), search, list,
      h('button', { type: 'button', class: 'ytk-btn ytk-btn-accent ytk-qa-new', onclick: create }, 'Novo módulo com este vídeo')));
    render();
    document.body.append(box);
    box.showModal();
    const rect = button.getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(rect.left, innerWidth - box.offsetWidth - 8)) + 'px';
    box.style.top = Math.max(8, Math.min(rect.bottom + 6, innerHeight - box.offsetHeight - 8)) + 'px';
    if (empty) return create(); // sem módulos não há o que buscar: vai direto ao nome do primeiro
    search.focus();
    chrome.storage.local.get('quickAddLast').then(({ quickAddLast }) => {
      if (!box.open || !quickAddLast || document.activeElement !== search) return;
      last = quickAddLast;
      render();
    });
  }

  async function importPlaylist(bar, id, button, status) {
    button.disabled = true;
    status.textContent = 'Lendo playlist…';
    let result;
    try {
      result = await YTKYT.fetchPlaylist(id, (n) => { status.textContent = n + ' vídeos lidos…'; });
    } catch {
      status.textContent = 'Não foi possível ler a playlist. Confira a conexão e tente novamente.';
      button.disabled = false;
      return;
    }
    if (playlist !== bar) return;
    if (!result.videos.length) {
      status.textContent = 'Nenhum vídeo disponível. A playlist pode estar vazia ou ser privada.';
      button.disabled = false;
      return;
    }
    const mod = S.quickModule(result.title || 'Playlist do YouTube', result);
    if (mod.channelUrl) {
      // foto do canal é só enfeite: sem ela o módulo entra do mesmo jeito
      const info = await Promise.race([
        YTKYT.fetchChannelInfo(mod.channelUrl).catch(() => null), new Promise((r) => setTimeout(r, 4000))]);
      if (info?.avatar) mod.channelAvatar = info.avatar;
      if (playlist !== bar) return;
    }
    try {
      await S.updateModules((list) => [mod, ...list], mod.id);
    } catch {
      status.textContent = 'Não foi possível salvar o módulo. Tente novamente.';
      button.disabled = false;
      return;
    }
    const count = mod.lessons.length;
    const message = (result.incomplete ? 'Importação incompleta. ' : 'Módulo criado. ') +
      (count === 1 ? '1 aula salva.' : count + ' aulas salvas.');
    if (result.incomplete) status.classList.add('ytk-qa-warning');
    status.textContent = message;
    button.replaceWith(h('a', {
      class: 'ytk-btn ytk-btn-sm ytk-btn-accent', href: '/',
      onclick: () => sessionStorage.setItem('ytk-open-module', mod.id)
    }, 'Abrir módulo'));
  }

  function mountPlaylist() {
    if (!listId || playlist?.isConnected) return;
    // O YouTube deixa cabeçalhos antigos escondidos na página: só serve um lugar visível.
    const spot = (location.pathname === '/watch'
      ? ['ytd-watch-metadata #title', 'ytd-playlist-panel-renderer #header']
      : ['ytd-playlist-header-renderer .metadata-action-bar', 'ytd-playlist-header-renderer',
        'ytd-playlist-sidebar-primary-info-renderer',
        'ytd-browse[page-subtype="playlist"] .ytPageHeaderViewModelHeadlineInfo', 'ytd-browse[page-subtype="playlist"] yt-page-header-renderer',
        'ytd-browse[page-subtype="playlist"] #header']);
    const host = spot.flatMap((sel) => [...document.querySelectorAll(sel)]).find((el) => el.offsetWidth && el.offsetHeight);
    if (!host) return;
    if (!playlist) {
      const status = h('span', { role: 'status' });
      const button = h('button', { type: 'button', class: 'ytk-btn ytk-btn-sm ytk-btn-accent',
        onclick: () => importPlaylist(playlist, listId, button, status)
      }, icon('school'), 'Transformar em módulo');
      playlist = h('div', { class: 'ytk ytk-qa-playlist', 'data-path': location.pathname }, button, status);
    }
    host.append(playlist);
  }

  // Só percorre os ramos adicionados e os cartões alterados, uma vez por quadro.
  function flush() {
    frame = 0;
    for (const root of roots) {
      if (!root.isConnected || roots.has(root.parentElement)) continue;
      if (root.matches(cards)) dirty.add(root);
      root.querySelectorAll(cards).forEach((card) => dirty.add(card));
    }
    roots.clear();
    for (const card of dirty) if (card.isConnected) bind(card);
    dirty.clear();
    mountPlaylist();
  }

  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      const target = change.target;
      if (target.closest('.ytk')) continue;
      let card = target.closest(cards);
      while (card) {
        dirty.add(card);
        card = card.parentElement?.closest(cards);
      }
      for (const node of change.addedNodes) {
        if (node.nodeType === 1 && !node.matches('.ytk') && (node.childElementCount || node.matches(cards))) roots.add(node);
      }
    }
    if (!frame && (roots.size || dirty.size || (listId && !playlist?.isConnected))) frame = requestAnimationFrame(flush);
  });

  function sync(on, list) {
    if (!on) {
      if (!enabled) return;
      enabled = false;
      document.removeEventListener('pointerdown', onCard, true);
      document.removeEventListener('click', onCard, true);
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      roots.clear();
      dirty.clear();
      byVideo.clear();
      modules = null;
      dialog?.close();
      hideNotice();
      playlist?.remove();
      playlist = null;
      document.querySelectorAll('.ytk-qa').forEach((el) => el.remove());
      return;
    }
    if (enabled && modules === list) return;
    modules = list;
    byVideo.clear();
    for (const m of modules) {
      for (const l of m.lessons || []) if (!byVideo.has(l.videoId)) byVideo.set(l.videoId, m);
    }
    if (!enabled) {
      enabled = true;
      document.addEventListener('pointerdown', onCard, true);
      document.addEventListener('click', onCard, true);
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
    }
    roots.add(document.body);
    if (!frame) frame = requestAnimationFrame(flush);
  }

  function route(on, list) {
    dialog?.close();
    const id = ['/watch', '/playlist'].includes(location.pathname) && new URLSearchParams(location.search).get('list');
    const next = id && /^[\w-]+$/.test(id) ? id : null;
    if (listId !== next || (playlist && playlist.dataset.path !== location.pathname)) {
      playlist?.remove();
      playlist = null;
      listId = next;
    }
    sync(on, list);
    if (on) mountPlaylist();
  }

  return { sync, route };
})();

// Editor visual de módulos. O rascunho só sai da janela ao salvar.
var YTKEditor = (() => {
  const S = YTK;
  const { h, setKids, icon, thumbEl, avatar, mapLimit } = YTKUI;

  function button(label, action, cls = '', glyph) {
    return h('button', {
      type: 'button', class: 'ytk-btn ' + cls, onclick: action,
      ...(glyph ? { title: label, 'aria-label': label } : {})
    }, glyph ? icon(glyph) : label);
  }

  function field(label, el) {
    return h('div', { class: 'ytk-ed-field' }, h('label', { class: 'ytk-label', for: el.id }, label), el);
  }

  function input(id, value, placeholder) {
    return h('input', { class: 'ytk-input', id: 'ytk-ed-' + id, type: 'text', value, placeholder });
  }

  // showModal deixa a página inerte. Também evita que Tab vá para a barra do navegador.
  function trap(e, first, last) {
    if (e.key !== 'Tab') return;
    if (e.shiftKey && e.target === first || !e.shiftKey && e.target === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }

  function open({ mod, opts = {}, modules, updateModules, onSaved }) {
    if (document.querySelector('.ytk-editor')) return;
    const origin = document.activeElement;
    const base = mod && structuredClone(mod);
    let lessons = (base?.lessons || []).map((l) => ({ ...l }));
    const removed = [];
    let textMode = false, loading = false, saving = false, timer, dragged;
    let channelInfo = base && { url: base.channelUrl, name: base.channelName, avatar: base.channelAvatar };

    const links = h('textarea', {
      class: 'ytk-input', id: 'ytk-ed-links', rows: 1, spellcheck: 'false',
      placeholder: 'https://youtu.be/…  ou  @canal'
    });
    const add = button('Adicionar', () => importLinks(), 'ytk-btn-primary');
    const name = input('name', base?.title || '', 'Ex.: Fundamentos de Python');
    const track = input('track', base ? S.trackOf(base) : opts.track || '', 'Escolha ou crie uma trilha');
    track.setAttribute('list', 'ytk-ed-tracks');
    const tracks = h('datalist', { id: 'ytk-ed-tracks' }, S.listTracks(modules).map((value) => h('option', { value })));
    const channel = input('channel', base?.channelUrl || '', 'youtube.com/@canal');
    const preview = h('div', { class: 'ytk-ed-preview' });
    const description = h('textarea', { class: 'ytk-textarea', id: 'ytk-ed-description', rows: 2, value: base?.description || '' });
    const more = h('details', { class: 'ytk-ed-more' },
      h('summary', null, 'Mais opções'),
      field('Descrição', description), field('Canal do YouTube', channel),
      h('div', { class: 'ytk-inline' }, preview, button('Buscar vídeos recentes', () => {
        if (!S.normalizeChannelUrl(channel.value)) return error('Informe o canal no formato @canal.', channel);
        if (links.value.trim()) return error('Adicione ou corrija os links primeiro.', links);
        links.value = channel.value.trim();
        importLinks();
      }, 'ytk-btn-sm'))
    );
    const details = h('div', { class: 'ytk-ed-details' },
      h('div', { class: 'ytk-ed-pair' }, field('Nome do módulo', name), field('Trilha', track), tracks), more);
    const manual = button('Definir nome e trilha', () => { reveal(); name.focus(); }, 'ytk-btn-sm ytk-btn-ghost');
    const paste = h('div', { class: 'ytk-ed-paste' },
      h('label', { class: 'ytk-label', for: links.id }, 'Cole links de vídeos, playlist ou canal'),
      h('div', { class: 'ytk-inline' }, links, add));
    const count = h('h3');
    const list = h('ol', { class: 'ytk-ed-list', 'aria-label': 'Aulas' });
    const createSection = button('Nova seção', () => sectionDialog(), 'ytk-btn-sm');
    const toggle = button('Editar como texto', switchMode, 'ytk-btn-sm ytk-btn-ghost');
    const text = h('textarea', { class: 'ytk-textarea ytk-mono', id: 'ytk-ed-text', rows: 12, spellcheck: 'false' });
    const advanced = h('div', { hidden: true },
      field('Aulas em texto', text),
      h('p', { class: 'ytk-hint' }, 'Um vídeo ou playlist por linha. Use “Título | link” ou “- [Título](link) (Tradução)”. ',
        '“## Parte 1” inicia uma seção e “##” volta a aulas sem seção.'));
    const status = h('span', { class: 'ytk-status', role: 'status', 'aria-live': 'polite' });
    const undo = button('Desfazer', undoRemove, 'ytk-btn-sm');
    const save = button('Salvar módulo', saveModule, 'ytk-btn-accent');
    const cancel = button('Cancelar', requestClose, 'ytk-btn-ghost');
    const closeBtn = button('Fechar', requestClose, 'ytk-btn-ghost ytk-ed-icon', 'close');
    const body = h('div', { class: 'ytk-ed-body' },
      paste, details, h('div', { class: 'ytk-ed-tools' }, count, manual, createSection, toggle), advanced, list);
    const dialog = h('dialog', { class: 'ytk ytk-overlay ytk-editor', 'aria-labelledby': 'ytk-ed-heading' },
      h('div', { class: 'ytk-modal' },
        h('div', { class: 'ytk-ed-head' }, h('h2', { id: 'ytk-ed-heading' }, base ? 'Editar módulo' : 'Novo módulo'), closeBtn),
        body,
        h('div', { class: 'ytk-modal-foot' }, status, undo, cancel, save)
      ));
    const snapshot = () => JSON.stringify([name.value, track.value, channel.value, description.value, links.value, lessons]);
    const original = snapshot();

    function reveal() {
      details.hidden = false;
      manual.hidden = true;
    }

    function message(msg = '', warn = false) {
      status.textContent = msg;
      status.classList.toggle('is-warning', warn);
    }

    function error(msg, el) {
      message(msg, true);
      el?.focus();
      return false;
    }

    function close() {
      clearTimeout(timer);
      dialog.close();
      dialog.remove();
      if (origin?.isConnected) origin.focus({ preventScroll: true });
    }

    function requestClose() {
      if (saving || dialog.querySelector('dialog[open]')) return;
      if (original === snapshot() && (!textMode || text.value === S.lessonsToText({ lessons }, true))) return close();
      const keep = button('Continuar editando', () => box.close(), 'ytk-btn-primary');
      const discard = button('Descartar', close, 'ytk-btn-danger');
      const box = subDialog('Descartar alterações?', keep, discard,
        h('p', null, 'As mudanças que você fez neste módulo serão perdidas.'));
      keep.focus();
    }

    function subDialog(title, back, accept, ...children) {
      const box = h('dialog', { class: 'ytk-ed-box', 'aria-label': title,
        onclose: () => box.remove(), onkeydown: (e) => trap(e, box.querySelector('input, button'), accept)
      }, h('h3', null, title), children, h('div', { class: 'ytk-modal-foot' }, back, accept));
      dialog.append(box);
      box.showModal();
      return box;
    }

    function sectionDialog(previous) {
      const section = input('section', previous || '', 'Ex.: Introdução');
      const start = h('select', { class: 'ytk-input', id: 'ytk-ed-start' },
        lessons.map((l, i) => h('option', { value: i }, (i + 1) + '. ' + l.title)));
      const apply = button(previous ? 'Renomear' : 'Criar seção', () => {
        const next = section.value.trim();
        if (!next) return section.reportValidity();
        if (previous) {
          for (const l of lessons) if (l.section === previous) l.section = next;
        } else {
          // Divide o bloco a partir da aula escolhida, até a próxima seção.
          const from = start.selectedIndex;
          const old = lessons[from].section || '';
          for (let i = from; i < lessons.length && (lessons[i].section || '') === old; i++) lessons[i].section = next;
        }
        box.close();
        render();
        // renomear: o foco volta para a primeira aula da seção, não para o começo da lista
        const at = previous ? lessons.findIndex((l) => l.section === next) : start.selectedIndex;
        list.children[at]?.querySelector('select').focus();
      }, 'ytk-btn-accent');
      section.required = true;
      section.pattern = '.*\\S.*';
      section.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); apply.click(); } };
      const box = subDialog(previous ? 'Renomear seção' : 'Nova seção',
        button('Voltar', () => box.close(), 'ytk-btn-ghost'), apply,
        field('Nome da seção', section), previous ? null : field('A partir da aula', start));
      section.select();
    }

    function move(row, to) {
      const from = Array.prototype.indexOf.call(list.children, row);
      if (from < 0 || to < 0 || to >= lessons.length || from === to) return;
      const focus = row.contains(document.activeElement) ? document.activeElement : row.querySelector('input');
      lessons.splice(to, 0, lessons.splice(from, 1)[0]);
      list.insertBefore(row, list.children[to + (from < to ? 1 : 0)] || null);
      updatePositions();
      (focus.disabled ? row.querySelector('input') : focus).focus({ preventScroll: true });
      row.scrollIntoView({ block: 'nearest' });
      message('Aula movida para a posição ' + (to + 1) + '.');
    }

    function remove(l, row) {
      const index = lessons.indexOf(l);
      removed.push({ index, l });
      lessons.splice(index, 1);
      row.remove();
      updatePositions();
      undo.focus({ preventScroll: true });
      message('Aula removida.');
    }

    function undoRemove() {
      const { index, l } = removed.pop();
      lessons.splice(index, 0, l);
      render();
      list.children[index].querySelector('input').focus();
      message('Aula restaurada.');
    }

    function rowFor(l, sections) {
      const title = h('input', { class: 'ytk-input ytk-ed-title', value: l.title || '', placeholder: 'Título da aula',
        oninput: (e) => { l.title = e.target.value; } });
      const section = h('select', { class: 'ytk-ed-select', title: 'Mover para outra seção',
        onchange: () => {
          l.section = section.value;
          const from = lessons.indexOf(l);
          lessons.splice(from, 1);
          const last = lessons.findLastIndex((other) => (other.section || '') === l.section);
          const to = last < 0 ? from : last + 1;
          lessons.splice(to, 0, l);
          render();
          list.children[to].querySelector('select').focus();
        }
      }, sections.map((s) => h('option', { value: s, selected: s === (l.section || '') }, s || 'Sem seção')));
      const grip = h('span', { class: 'ytk-ed-grip', draggable: 'true', title: 'Arraste ou use Alt + ↑ / ↓',
        ondragstart: (e) => {
          dragged = row;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', l.videoId);
          e.dataTransfer.setDragImage(row, 20, 20);
        },
        ondragend: () => { dragged = null; row.classList.remove('is-target'); }
      }, icon('drag'));
      const action = (label, fn, glyph, cls = '') => button(label, fn, 'ytk-btn-ghost ytk-ed-icon ' + cls, glyph);
      const row = h('li', { class: 'ytk-ed-row', 'data-video': l.videoId,
        onkeydown: (e) => {
          if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
          e.preventDefault();
          move(row, lessons.indexOf(l) + (e.key === 'ArrowUp' ? -1 : 1));
        },
        ondragover: (e) => {
          if (!dragged) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          row.classList.add('is-target');
        },
        ondragleave: (e) => { if (!row.contains(e.relatedTarget)) row.classList.remove('is-target'); },
        ondrop: (e) => {
          if (!dragged) return;
          e.preventDefault();
          row.classList.remove('is-target');
          move(dragged, lessons.indexOf(l));
          dragged = null;
        }
      }, grip, thumbEl(l.videoId, null, l.d ? S.formatTime(l.d) : '–:––'),
      h('div', { class: 'ytk-ed-main' }, title,
        h('div', { class: 'ytk-ed-meta' }, section,
          l.section ? action('Renomear seção', () => sectionDialog(l.section), 'edit') : null,
          l.channel ? h('span', null, l.channel) : null)),
      h('div', { class: 'ytk-ed-actions' },
        action('Subir aula (Alt + ↑)', () => move(row, lessons.indexOf(l) - 1), 'prev', 'ytk-ed-up'),
        action('Descer aula (Alt + ↓)', () => move(row, lessons.indexOf(l) + 1), 'next', 'ytk-ed-down'),
        action('Remover aula', () => remove(l, row), 'trash', 'ytk-btn-danger')));
      return row;
    }

    function updatePositions() {
      count.textContent = textMode ? 'Modo texto' : lessons.length ? lessons.length + (lessons.length === 1 ? ' aula' : ' aulas') : '';
      createSection.hidden = textMode || !lessons.length;
      undo.hidden = textMode || !removed.length;
      Array.from(list.children).forEach((row, i) => {
        row.querySelector('input').setAttribute('aria-label', 'Título da aula ' + (i + 1));
        row.querySelector('select').setAttribute('aria-label', 'Seção da aula ' + (i + 1));
        row.querySelector('.ytk-ed-up').disabled = i === 0;
        row.querySelector('.ytk-ed-down').disabled = i === lessons.length - 1;
      });
    }

    function render() {
      const sections = [...new Set(['', ...lessons.map((l) => l.section || '')])];
      setKids(list, lessons.map((l) => rowFor(l, sections)));
      updatePositions();
    }

    function drawChannel() {
      const info = channelInfo;
      setKids(preview, info?.name && info.url === S.normalizeChannelUrl(channel.value)
        ? [avatar(info.avatar, info.name, 24), h('span', null, info.name)] : null);
    }

    function suggest(title, info) {
      if (base) return;
      if (!name.value && !name.dataset.edited) name.value = title || lessons[0]?.title || '';
      if (!channel.value && !channel.dataset.edited && info?.url) {
        channel.value = info.url;
        channelInfo = info;
        drawChannel();
      }
      if (!track.value && !track.dataset.edited && opts.track == null) {
        const related = modules.find((m) => info?.url && m.channelUrl === info.url && S.trackOf(m));
        track.value = S.trackOf(related) || info?.name || 'Estudos';
      }
    }

    function busy(value) {
      loading = value;
      add.disabled = toggle.disabled = value;
      save.setAttribute('aria-disabled', String(value));
    }

    // Só para links avulsos. Não abre uma página por aula de uma playlist ou canal.
    // As miniaturas e os títulos já ficam disponíveis durante a leitura.
    function fillDurations(videos) {
      mapLimit(videos, 2, async (l) => {
        if (!dialog.open || saving || l.d || !lessons.includes(l)) return;
        const html = await YTKYT.fetchText('/watch?v=' + l.videoId, AbortSignal.timeout(8000));
        const duration = S.editorDuration(html);
        const index = lessons.indexOf(l);
        if (!duration || index < 0 || !dialog.open || saving) return;
        l.d = duration;
        list.children[index].querySelector('.ytk-badge').textContent = S.formatTime(duration);
      });
    }

    // Resolve antes de aplicar. Uma falha ou uma nova digitação mantém a entrada intacta.
    async function read(source, replace) {
      if (loading || saving) return false;
      clearTimeout(timer);
      const raw = source.value;
      const items = replace ? S.parseLessonsText(raw) : S.editorLinks(raw);
      const invalid = items.find((it) => it.type === 'invalid');
      if (invalid) return error('Link não reconhecido: ' + invalid.text.slice(0, 65), source);
      if (!replace && !items.length) return error('Cole um link do YouTube ou @canal.', source);
      if (replace && raw.trim() && !items.some((it) => it.type !== 'section')) {
        return error('Inclua um link de vídeo ou playlist depois da seção.', source);
      }
      busy(true);
      message('Buscando aulas…');
      try {
        const old = new Map([...(base?.lessons || []), ...removed.map((r) => r.l), ...lessons].map((l) => [l.videoId, l]));
        const result = [];
        const singles = [];
        const seen = new Set();
        let section = replace ? '' : lessons.at(-1)?.section || '';
        let title, info, warning = '';
        const put = (item, group) => {
          if (seen.has(item.videoId)) return;
          seen.add(item.videoId);
          result.push(S.editorLesson(item, old.get(item.videoId), group));
        };
        for (const it of items) {
          if (it.type === 'section') section = it.title;
          if (it.type === 'video' && !seen.has(it.videoId)) {
            put(it, section);
            if (!old.has(it.videoId)) singles.push(result.at(-1));
          }
          if (it.type === 'playlist') {
            const pl = await YTKYT.fetchPlaylist(it.listId, (n) => message('Lendo playlist… ' + n + ' vídeos'));
            if (!pl.videos.length) return error('Playlist vazia ou privada. Confira o link e a visibilidade.', source);
            if (pl.incomplete) warning = 'Playlist incompleta. Confira as aulas antes de salvar.';
            title ||= it.title || pl.title;
            if (pl.channelUrl) info ||= { url: S.normalizeChannelUrl(pl.channelUrl), name: pl.channelName };
            for (const video of pl.videos) put(video, it.title || pl.title || section);
          }
          if (it.type === 'channel') {
            const [ch, videos] = await Promise.all([
              YTKYT.fetchChannelInfo(it.url).catch(() => ({ url: it.url })), YTKYT.fetchChannelVideos(it.url)
            ]);
            if (!videos.length) return error('Canal sem vídeos públicos. Confira o endereço.', source);
            title ||= ch.name;
            info ||= ch;
            for (const video of videos) put(video, section);
          }
        }
        const missing = result.filter((l) => !l.title && !old.has(l.videoId));
        const data = await mapLimit(missing, 6, async (l) => {
          try {
            return await YTKYT.fetchOEmbed(l.videoId);
          } catch (err) {
            if (err instanceof TypeError || !navigator.onLine) return { offline: true };
            return null;
          }
        });
        if (data.some((o) => o?.offline)) {
          return error('Sem conexão com a internet. Confira a rede e tente novamente.', source);
        }
        missing.forEach((l, i) => {
          l.title = data[i]?.title || 'Vídeo ' + l.videoId;
          if (l.videoId === opts.videoId) l.d ||= opts.duration || 0;
          l.d ||= Number(data[i]?.duration) || 0;
          if (!data[i]?.title) warning ||= 'Não consegui buscar todos os títulos. Verifique a internet ou edite os títulos aqui.';
        });
        if (!info && data[0]?.author_url) {
          info = { name: data[0].author_name, url: S.normalizeChannelUrl(data[0].author_url) };
        }
        if (!dialog.open || source.value !== raw) return false;
        if (replace) {
          lessons = result;
          removed.length = 0;
        } else {
          const have = new Set(lessons.map((l) => l.videoId));
          const fresh = result.filter((l) => !have.has(l.videoId));
          if (!fresh.length) return error('Essas aulas já estão no módulo.', links);
          lessons.push(...fresh);
          for (let i = removed.length - 1; i >= 0; i--) {
            if (seen.has(removed[i].l.videoId)) removed.splice(i, 1);
          }
          links.value = '';
        }
        suggest(title, info);
        reveal();
        render();
        fillDurations(singles);
        message(warning, !!warning);
        return true;
      } catch (err) {
        if (/HTTP (403|404)/.test(err.message) && items.some((it) => it.type === 'playlist')) {
          return error('Playlist vazia, privada ou indisponível. Confira o link.', source);
        }
        return error('Não foi possível buscar as aulas. Verifique a conexão com a internet e tente novamente.', source);
      } finally {
        busy(false);
        if (dialog.open && source.value && source.value !== raw) {
          message();
          if (!replace) schedule();
        }
      }
    }

    function importLinks() {
      return read(links, false);
    }

    function schedule() {
      clearTimeout(timer);
      if (!loading && links.value.trim()) timer = setTimeout(importLinks, 450);
    }

    async function switchMode() {
      if (loading || saving) return false;
      if (textMode) {
        if (text.value !== S.lessonsToText({ lessons }, true) && !await read(text, true)) return false;
      } else {
        if (links.value.trim() && !await importLinks()) return false;
        text.value = S.lessonsToText({ lessons }, true);
      }
      textMode = !textMode;
      toggle.textContent = textMode ? 'Voltar à lista' : 'Editar como texto';
      paste.hidden = list.hidden = textMode;
      advanced.hidden = !textMode;
      more.open = false;
      more.hidden = textMode;
      reveal();
      updatePositions();
      (textMode ? text : links).focus();
      return true;
    }

    async function saveModule() {
      if (saving || loading || dialog.querySelector('dialog[open]')) return;
      if (textMode) {
        if (!await switchMode() || status.classList.contains('is-warning')) return;
      } else if (links.value.trim()) {
        if (!await importLinks() || status.classList.contains('is-warning')) return;
      }
      if (!dialog.open || dialog.querySelector('dialog[open]')) return;
      if (!base && !lessons.length && !name.value.trim()) {
        return error('Cole um link ou defina um nome para o módulo.', details.hidden ? links : name);
      }
      const url = S.normalizeChannelUrl(channel.value);
      const changed = channel.value.trim() !== (base?.channelUrl || '');
      if (changed && channel.value.trim() && !url) {
        more.open = true;
        return error('Canal não reconhecido. Use youtube.com/@canal.', channel);
      }
      saving = true;
      body.inert = true;
      save.setAttribute('aria-disabled', 'true');
      message('Salvando…');
      let saved;
      try {
        const draft = { ...(base || { id: S.uid(), createdAt: Date.now() }), lessons };
        if (changed) {
          if (url && (channelInfo?.url !== url || !channelInfo.avatar)) {
            channelInfo = await YTKYT.fetchChannelInfo(url).catch(() => channelInfo?.url === url ? channelInfo : { url });
          }
          draft.channelUrl = url;
          draft.channelName = url && channelInfo.name || '';
          draft.channelAvatar = url && channelInfo.avatar || '';
        }
        draft.title = name.value.trim() || draft.channelName || base?.title || 'Novo módulo';
        if (!base || description.value !== (base.description || '')) draft.description = description.value.trim();
        if (track.value.trim()) draft.track = track.value.trim();
        else delete draft.track;
        await updateModules((list) => {
          const i = list.findIndex((m) => m.id === draft.id);
          saved = S.mergeEditorModule(base, draft, list[i]);
          if (i >= 0) list[i] = saved;
          else list.push(saved);
          return list;
        });
      } catch (err) {
        return error('Não foi possível salvar. Tente de novo. (' + err.message + ')');
      } finally {
        saving = false;
        body.inert = false;
        save.removeAttribute('aria-disabled');
      }
      close();
      onSaved(saved);
    }

    for (const el of [name, track, channel]) {
      el.addEventListener('input', () => {
        el.dataset.edited = '1';
        if (el === channel) drawChannel();
      });
    }
    links.oninput = schedule;
    links.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        importLinks();
      }
    };
    dialog.oncancel = (e) => { e.preventDefault(); requestClose(); };
    // fecha no clique fora só se ele também começou fora: selecionar um texto e soltar o mouse no fundo não fecha
    let downOutside = false;
    dialog.onpointerdown = (e) => { downOutside = e.target === dialog; };
    dialog.onclick = (e) => { if (e.target === dialog && downOutside) requestClose(); };
    dialog.onkeydown = (e) => {
      e.stopPropagation();
      if (e.target.closest('dialog') === dialog) trap(e, closeBtn, save);
    };
    details.hidden = !base;
    manual.hidden = !!base;
    drawChannel();
    render();
    document.body.append(dialog);
    dialog.showModal();
    links.focus();
    if (opts.videoId) {
      links.value = 'https://youtu.be/' + opts.videoId;
      importLinks();
    }
  }

  return { open };
})();

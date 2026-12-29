// Anotações na aula e na aba Anotações: linha com editar e excluir, edição no lugar e rascunhos.
// A gravação (com trava entre abas) está em shared.js: addNote, editNote, removeNote, undoRemoveNote.
var YTKNOTES = (() => {
  const S = YTK;
  const { h, icon, toast } = YTKUI;

  // Rascunhos ficam no sessionStorage: são desta aba, sobrevivem ao F5 e somem quando a aba é fechada.
  const DRAFT = 'ytk-draft:';
  const EDITS = 'ytk-note-edits';

  function readJson(key) {
    try {
      return JSON.parse(sessionStorage.getItem(key)) || null;
    } catch {
      return null;
    }
  }
  function writeJson(key, value) {
    try {
      if (value) sessionStorage.setItem(key, JSON.stringify(value));
      else sessionStorage.removeItem(key);
    } catch {}
  }

  // ---------- anotação nova ainda não salva ----------
  function saveDraft(videoId, text, t) {
    writeJson(DRAFT + videoId, text.trim() ? { text, t } : null);
  }

  // ---------- frase do fim de aula a caminho ----------
  // Guardada antes de tentar gravar e apagada só depois de gravada: se a página fechar no meio, a próxima
  // visita ao vídeo grava (o id evita duplicar).
  const SENDING = 'ytk-fim:';
  function keepSending(videoId, note) {
    writeJson(SENDING + note.id, { ...note, videoId });
  }
  function dropSending(id) {
    writeJson(SENDING + id, null);
  }
  async function resend() {
    for (const key of Object.keys(sessionStorage).filter((k) => k.startsWith(SENDING))) {
      const note = readJson(key);
      if (note && note.id && note.text && note.videoId) await S.addNote(note.videoId, note);
      sessionStorage.removeItem(key);
    }
  }

  // Junta um texto ao rascunho de um vídeo que não está mais aberto.
  function addDraft(videoId, text, t) {
    const d = readJson(DRAFT + videoId);
    if (d && d.text) saveDraft(videoId, d.text.trimEnd() + '\n' + text, d.t);
    else saveDraft(videoId, text, t);
  }

  // Liga o campo de anotação do painel da aula aos rascunhos do vídeo aberto. Pode ser chamada várias vezes:
  // só devolve o rascunho quando o vídeo muda. `w` é o painel (textarea, videoId, noteT, timeLabel).
  function bindDraft(w) {
    const ta = w.textarea;
    const persist = () => {
      // entre a troca de vídeo e o bindDraft do vídeo novo, o campo vazio não apaga o rascunho dele
      if (w.draftVid && w.draftVid === w.videoId) saveDraft(w.videoId, ta.value, w.noteT);
    };
    if (!w.draftBound) {
      w.draftBound = true;
      ta.setAttribute('aria-label', 'Nova anotação');
      ta.addEventListener('input', persist);
      ta.addEventListener('blur', persist);
      window.addEventListener('pagehide', persist);
    }
    if (w.draftVid === w.videoId) return;
    w.draftVid = w.videoId;
    const d = readJson(DRAFT + w.videoId);
    if (!d || !d.text || ta.value.trim()) return;
    ta.value = d.text;
    w.noteT = Number.isFinite(d.t) ? d.t : null;
    w.timeLabel.textContent = 'Rascunho' + (w.noteT === null ? ' guardado' : ' em ' + S.formatTime(w.noteT));
  }

  // ---------- edição no lugar ----------
  // edits: { [vídeo|chave]: { videoId, item, text } }; els guarda o elemento, para um redesenho não perder o cursor.
  const edits = new Map(Object.entries(readJson(EDITS) || {}));
  const els = new Map();
  const refreshers = new Map(); // como redesenhar a lista onde a edição está agora
  const editKey = (videoId, item) => videoId + '|' + S.noteKey(videoId, item);
  function storeEdits() {
    writeJson(EDITS, edits.size ? Object.fromEntries(edits) : null);
  }
  function closeEdit(k) {
    edits.delete(k);
    els.delete(k);
    refreshers.delete(k);
    storeEdits();
  }

  function editor(k) {
    const e = edits.get(k);
    const msg = h('p', { class: 'ytk-note-msg', role: 'status', hidden: true });
    const ta = h('textarea', { class: 'ytk-textarea', 'aria-label': 'Editar anotação', value: e.text, rows: Math.min(10, Math.max(2, e.text.split('\n').length + 1)) });
    const say = (text) => {
      msg.textContent = text;
      msg.hidden = !text;
    };
    const cancel = () => {
      const refresh = refreshers.get(k);
      closeEdit(k);
      refresh(k);
    };
    let busy = false;
    const save = async () => {
      if (busy) return;
      const text = ta.value.trim();
      if (!text) return say('A anotação está vazia. Para apagar, cancele e use a lixeira.');
      if (text === e.item.text) return cancel();
      busy = true;
      try {
        const r = await S.editNote(e.videoId, e.item, text);
        if (r.status === 'conflict') {
          e.item = r.current;
          storeEdits();
          say(`Esta anotação mudou em outra aba para “${r.current.text}”. Salve de novo para ficar com a sua versão, ou cancele para ficar com a de lá.`);
          return;
        }
        const refresh = refreshers.get(k);
        closeEdit(k);
        toast(r.status === 'restored' ? 'A anotação tinha sido excluída em outra aba e voltou com o seu texto' : 'Anotação salva');
        refresh(k);
      } catch {
        say('Não foi possível salvar. Recarregue a página: o texto fica guardado.');
      } finally {
        busy = false;
      }
    };
    ta.addEventListener('input', () => {
      e.text = ta.value;
      storeEdits();
    });
    ta.addEventListener('keydown', (ev) => {
      ev.stopPropagation(); // os atalhos do YouTube não podem agir sobre o que está sendo escrito
      if (ev.isComposing) return;
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        save();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        cancel();
      }
    });
    ta.addEventListener('keyup', (ev) => ev.stopPropagation());
    ta.addEventListener('keypress', (ev) => ev.stopPropagation());
    return h('div', { class: 'ytk-note-edit', 'data-note': k },
      ta,
      msg,
      h('div', { class: 'ytk-note-edit-foot' },
        h('span', null, 'Minuto ' + S.formatTime(e.item.t)),
        h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', onclick: cancel }, 'Cancelar'),
        h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: save }, 'Salvar')
      )
    );
  }

  // Anotações do vídeo pela ordem dos minutos, incluindo uma que está sendo editada aqui e foi excluída em outra aba.
  function sorted(videoId, items) {
    const list = (items || []).slice();
    for (const [k, e] of edits) {
      if (e.videoId === videoId && !list.some((it) => editKey(videoId, it) === k)) list.push(e.item);
    }
    return list.sort((a, b) => a.t - b.t);
  }

  // Uma anotação. opts: cls (classe da linha), onTime(item), timeTitle e refresh(chave) para redesenhar a lista.
  function row(videoId, item, opts) {
    const k = editKey(videoId, item);
    if (edits.has(k)) {
      refreshers.set(k, opts.refresh);
      if (!els.has(k)) els.set(k, editor(k));
      return els.get(k);
    }
    const tool = (name, label, onclick) =>
      h('button', { class: 'ytk-btn ytk-btn-ghost ytk-icon-btn ytk-note-tool ytk-note-' + name, type: 'button', title: label, 'aria-label': `${label} de ${S.formatTime(item.t)}`, onclick }, icon(name === 'del' ? 'trash' : 'edit'));
    return h('div', { class: opts.cls, 'data-note': k },
      h('button', { class: 'ytk-time', type: 'button', title: opts.timeTitle, onclick: () => opts.onTime(item) }, S.formatTime(item.t)),
      h('p', null, item.text),
      h('div', { class: 'ytk-note-tools' },
        tool('change', 'Editar anotação', async () => {
          edits.set(k, { videoId, item, text: item.text });
          storeEdits();
          await opts.refresh();
          const el = els.get(k);
          const ta = el && el.querySelector('textarea');
          if (ta) {
            ta.focus({ preventScroll: true });
            ta.setSelectionRange(ta.value.length, ta.value.length);
            el.scrollIntoView({ block: 'nearest' });
          }
        }),
        tool('del', 'Excluir anotação', async (ev) => {
          const byKeyboard = ev.detail === 0;
          try {
            const removed = await S.removeNote(videoId, item);
            opts.refresh();
            if (!removed) return;
            YTKSET.actionToast('Anotação excluída', 'Desfazer', async () => {
              await S.undoRemoveNote(removed);
              opts.refresh(k);
            }, byKeyboard);
          } catch {
            toast('Não foi possível excluir. Recarregue a página e tente de novo.');
          }
        })
      )
    );
  }

  // Troca os filhos de `box` sem perder o foco: o cursor de uma edição aberta (mover o campo de lugar tira o
  // foco) ou o botão de uma anotação que foi redesenhada.
  function swap(box, nodes) {
    const a = document.activeElement;
    const note = a && box.contains(a) && a.closest('[data-note]');
    const isEdit = note && a.tagName === 'TEXTAREA';
    const range = isEdit ? [a.selectionStart, a.selectionEnd] : null;
    box.replaceChildren(...nodes);
    if (!note || document.activeElement === a) return;
    if (isEdit) {
      if (!a.isConnected) return;
      a.focus({ preventScroll: true });
      a.setSelectionRange(...range);
    } else if (a.classList.contains('ytk-note-change')) {
      focusNote(box, note.dataset.note);
    }
  }

  // Depois de salvar, cancelar ou desfazer, o teclado volta para a anotação `k`.
  function focusNote(box, k) {
    if (!k || !box) return;
    const el = [...box.querySelectorAll('[data-note]')].find((x) => x.dataset.note === k);
    const btn = el && el.querySelector('.ytk-note-change');
    if (btn) btn.focus({ preventScroll: true });
  }

  return { bindDraft, saveDraft, addDraft, keepSending, dropSending, resend, sorted, row, swap, focusNote };
})();

// Organizar a biblioteca: o menu ⋯ de cada módulo, o modo Selecionar (vários de uma vez) e o Desfazer de quem foi
// arquivado ou excluído. O painel (src/content.js) desenha os cartões e pergunta aqui o que muda neles.
const YTKLIB = (() => {
  const S = YTK;
  const { h, icon, toast } = YTKUI;
  const mods = (n) => (n === 1 ? '1 módulo' : `${n} módulos`);

  // app: { updateModules, openEditor, render, home: () => elemento do painel, modules: () => lista de agora }
  function create(app) {
    let picked = null; // Set de ids no modo Selecionar; null fora dele
    let menu = null;   // { el, id, close } do menu aberto

    // =======================================================
    // Arquivar, desarquivar e excluir, sempre com Desfazer
    // =======================================================
    async function change(ids, action, { focus = false } = {}) {
      const want = new Set(ids);
      let before = [];
      await app.updateModules((list) => {
        before = list;
        return S.changeModules(list, ids, action);
      });
      const hit = before.filter((m) => want.has(m.id) && (action === 'delete' || !!m.archived !== (action === 'archive')));
      await app.render();
      if (!hit.length) return;
      const one = hit.length === 1;
      const done = { delete: one ? 'excluído' : 'excluídos', archive: one ? 'arquivado' : 'arquivados', restore: one ? 'de volta à lista' : 'de volta à lista' }[action];
      YTKSET.actionToast(one ? `Módulo ${done}` : `${mods(hit.length)} ${done}`, 'Desfazer', async () => {
        try {
          await app.updateModules((list) => S.undoModules(list, before, hit.map((m) => m.id), action));
          toast(one ? 'Módulo de volta como estava' : 'Módulos de volta como estavam');
        } catch {
          toast('Não consegui desfazer. Tente de novo');
        }
        await app.render();
      }, focus);
    }

    const safely = (job) => job.catch(() => toast('Não consegui salvar. Tente de novo'));

    // Pede confirmação dizendo o que fica: excluir o módulo não apaga o que você já estudou.
    function askDelete(ids) {
      const list = app.modules().filter((m) => ids.includes(m.id));
      if (!list.length) return;
      const names = list.slice(0, 5).map((m) => h('li', null, m.title));
      if (list.length > 5) names.push(h('li', { class: 'ytk-muted' }, `e mais ${list.length - 5}`));
      YTKSET.confirmDialog({
        title: list.length === 1 ? 'Excluir este módulo?' : `Excluir ${mods(list.length)}?`,
        body: [
          h('ul', { class: 'ytk-lib-names' }, names),
          h('p', null, 'Sai da biblioteca com a lista de aulas. O progresso, o tempo de estudo e as anotações das aulas continuam guardados.')
        ],
        label: 'Excluir',
        danger: true,
        run: async () => {
          const was = picked;
          stop();
          try {
            await change(list.map((m) => m.id), 'delete', { focus: true });
          } catch {
            if (was) begin(was);
            throw new Error('Não consegui excluir. Tente de novo.');
          }
        }
      });
    }

    // =======================================================
    // Menu ⋯ do cartão
    // =======================================================
    const moreOf = (id) => {
      const home = app.home();
      return home && [...home.querySelectorAll('.ytk-card-more')].find((b) => b.dataset.more === id);
    };

    function moreButton(m) {
      return h('button', {
        class: 'ytk-card-more',
        type: 'button',
        'data-more': m.id,
        'data-fk': 'more:' + m.id,
        title: 'Editar, arquivar ou excluir',
        'aria-label': 'Opções do módulo ' + m.title,
        'aria-haspopup': 'menu',
        'aria-expanded': menu && menu.id === m.id ? 'true' : 'false',
        onclick: (e) => {
          e.stopPropagation(); // o cartão inteiro abre o módulo
          const again = menu && menu.id === m.id;
          closeMenu();
          if (!again) openMenu(e.currentTarget, m.id);
        }
      }, icon('more'));
    }

    function closeMenu(back = false) {
      if (!menu) return;
      const { id, close } = menu;
      menu = null;
      close();
      const btn = moreOf(id);
      if (!btn) return;
      btn.setAttribute('aria-expanded', 'false');
      if (back) btn.focus({ preventScroll: true });
    }

    function openMenu(btn, id) {
      const m = app.modules().find((x) => x.id === id);
      if (!m) return;
      const item = (name, label, fn, cls = '') => h('button', {
        class: 'ytk-menu-item' + cls,
        type: 'button',
        role: 'menuitem',
        tabindex: '-1',
        onclick: () => {
          closeMenu(true); // o foco volta para o ⋯ antes: é para lá que a janela devolve quando fecha
          fn();
        }
      }, icon(name), label);
      const el = h('div', { class: 'ytk ytk-menu', role: 'menu', 'aria-label': 'Opções do módulo ' + m.title },
        item('edit', 'Editar', () => app.openEditor(app.modules().find((x) => x.id === id) || m)),
        item('select', 'Selecionar', () => start(id)),
        item('archive', m.archived ? 'Desarquivar' : 'Arquivar', () => safely(change([id], m.archived ? 'restore' : 'archive'))),
        h('hr'),
        item('trash', 'Excluir', () => askDelete([id]), ' is-danger')
      );
      const items = [...el.querySelectorAll('.ytk-menu-item')];
      el.addEventListener('keydown', (e) => {
        e.stopPropagation(); // nem o painel nem o YouTube usam estas teclas agora
        const at = items.indexOf(document.activeElement);
        const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: items.length - 1 }[e.key];
        if (to !== undefined) items[(to + items.length) % items.length].focus();
        else if (e.key === 'Escape' || e.key === 'Tab') closeMenu(true);
        else return;
        e.preventDefault();
      });
      const outside = (e) => {
        if (!el.contains(e.target) && !(e.target.closest && e.target.closest('.ytk-card-more') === moreOf(id))) closeMenu();
      };
      const away = () => closeMenu();
      document.addEventListener('pointerdown', outside, true);
      window.addEventListener('scroll', away, { passive: true });
      window.addEventListener('resize', away);
      menu = {
        el,
        id,
        close: () => {
          document.removeEventListener('pointerdown', outside, true);
          window.removeEventListener('scroll', away);
          window.removeEventListener('resize', away);
          el.remove();
        }
      };
      document.body.append(el);
      // embaixo do botão, alinhado à direita; sem espaço, em cima
      const r = btn.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const below = r.bottom + 4 + box.height <= window.innerHeight;
      el.style.top = `${Math.max(8, below ? r.bottom + 4 : r.top - 4 - box.height)}px`;
      el.style.left = `${Math.max(8, Math.min(r.right - box.width, document.documentElement.clientWidth - box.width - 8))}px`;
      btn.setAttribute('aria-expanded', 'true');
      items[0].focus({ preventScroll: true });
    }

    // =======================================================
    // Modo Selecionar
    // =======================================================
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.isComposing || menu || document.querySelector('.ytk-overlay, .ytk-editor[open]')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
      stop();
      app.render();
    };

    function begin(ids) {
      picked = new Set(ids);
      document.documentElement.classList.add('ytk-picking'); // o aviso sobe para não cobrir a barra
      document.addEventListener('keydown', onKey);
    }

    async function start(id) {
      begin(id ? [id] : []);
      await app.render();
      const card = id && [...app.home().querySelectorAll('.ytk-lib .ytk-card[data-id]')].find((el) => el.dataset.id === id);
      if (card) card.focus({ preventScroll: true }); // o botão ⋯ que tinha o foco não existe neste modo
    }

    function stop() {
      picked = null;
      document.documentElement.classList.remove('ytk-picking');
      document.removeEventListener('keydown', onKey);
    }

    // Saiu da biblioteca (abriu um módulo, trocou de aba): nada continua selecionado nem aberto.
    function leave() {
      if (picked) stop();
      closeMenu();
    }

    function toggle(ids, on) {
      for (const id of ids) {
        if (on === undefined ? !picked.has(id) : on) picked.add(id);
        else picked.delete(id);
      }
      sync();
    }

    // Acerta o que está na tela sem redesenhar o painel.
    function sync() {
      const home = app.home();
      if (!home || !picked) return;
      for (const card of home.querySelectorAll('.ytk-lib .ytk-card[data-id]')) {
        const on = picked.has(card.dataset.id);
        card.classList.toggle('is-picked', on);
        card.setAttribute('aria-checked', String(on));
      }
      for (const btn of home.querySelectorAll('.ytk-lib [data-pick]')) btn.refresh();
      const bar = home.querySelector('.ytk-pickbar');
      if (bar) bar.refresh();
    }

    // Botão que escolhe (ou tira) um grupo: a trilha, os arquivados ou tudo.
    function groupButton(list, name) {
      const ids = list.map((m) => m.id);
      const btn = h('button', {
        class: 'ytk-btn ytk-btn-ghost ytk-btn-sm',
        type: 'button',
        'data-pick': '',
        onclick: () => toggle(ids, !ids.every((id) => picked.has(id)))
      });
      btn.refresh = () => {
        const n = ids.filter((id) => picked.has(id)).length;
        btn.textContent = n === ids.length ? 'Tirar todos' : n ? `Todos (${n} de ${ids.length})` : 'Selecionar todos';
        btn.setAttribute('aria-label', `${btn.textContent}: ${name}`);
      };
      btn.refresh();
      return btn;
    }

    // No cabeçalho da biblioteca: entra e sai do modo. O mesmo data-fk mantém o foco do teclado no lugar.
    function selectButton(list) {
      if (!picked && list.length < 2) return null;
      return h('button', {
        class: 'ytk-btn ytk-btn-ghost ytk-btn-sm ytk-select-mode',
        type: 'button',
        'data-fk': 'select',
        onclick: () => {
          if (!picked) return start();
          stop();
          return app.render();
        }
      }, picked ? icon('close') : icon('select'), picked ? 'Sair da seleção' : 'Selecionar');
    }

    // Barra que acompanha a rolagem, com o que dá para fazer com os escolhidos.
    function pickBar(list) {
      if (!picked) return null;
      const chosen = () => list.filter((m) => picked.has(m.id));
      const count = h('b', { role: 'status' });
      const label = h('span');
      const act = h('button', {
        class: 'ytk-btn ytk-btn-sm',
        type: 'button',
        onclick: () => {
          const ids = chosen().map((m) => m.id);
          const back = chosen().every((m) => m.archived);
          stop();
          safely(change(ids, back ? 'restore' : 'archive'));
        }
      }, icon('archive'), label);
      const del = h('button', { class: 'ytk-btn ytk-btn-sm ytk-btn-danger', type: 'button', onclick: () => askDelete(chosen().map((m) => m.id)) }, icon('trash'), 'Excluir');
      const bar = h('div', { class: 'ytk-pickbar', role: 'group', 'aria-label': 'Módulos selecionados' }, count, groupButton(list, 'biblioteca inteira'), act, del);
      bar.refresh = () => {
        const now = chosen();
        count.textContent = now.length ? `${mods(now.length)} ${now.length === 1 ? 'selecionado' : 'selecionados'}` : 'Toque nos módulos para escolher';
        label.textContent = now.length && now.every((m) => m.archived) ? 'Desarquivar' : 'Arquivar';
        act.disabled = del.disabled = !now.length;
      };
      bar.refresh();
      return bar;
    }

    // Quem saiu da biblioteca por outra aba sai também da seleção.
    function keep(list) {
      if (!picked) return;
      const ids = new Set(list.map((m) => m.id));
      picked = new Set([...picked].filter((id) => ids.has(id)));
    }

    return {
      picking: () => !!picked,
      isPicked: (id) => !!picked && picked.has(id),
      toggle: (id) => toggle([id]),
      change: (ids, action) => safely(change(ids, action)),
      keep, leave, moreButton, selectButton, groupButton, pickBar
    };
  }

  return { create };
})();

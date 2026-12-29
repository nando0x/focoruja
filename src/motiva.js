// Motivação: foco atual, motivo pessoal, conquistas, busca geral, boas-vindas e fim de aula.
// As contas ficam em shared.js ("motivação"); aqui só a tela. O content.js cria uma instância com
// YTKMOTIVA.create({ openLesson, openModule, openEditor, render, ui, modules, typing }).
var YTKMOTIVA = (() => {
  const S = YTK;
  const { h, setKids, icon, tr, bar, avatar, thumbEl, toast } = YTKUI;

  Object.assign(YTKUI.ICONS, {
    search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
    target: 'M12 2C6.49 2 2 6.49 2 12s4.49 10 10 10 10-4.49 10-10S17.51 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm3-8c0 1.66-1.34 3-3 3s-3-1.34-3-3 1.34-3 3-3 3 1.34 3 3z',
    library: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H8V4h12z'
  });

  const SVG = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }

  // Anel de progresso. Cheio, vira um "concluído" com o visto.
  function ring(pct, { size = 44 } = {}) {
    const full = pct >= 100;
    const svg = svgEl('svg', { viewBox: '0 0 44 44', class: 'ytk-ring' + (full ? ' is-full' : ''), 'aria-hidden': 'true' });
    svg.style.width = svg.style.height = size + 'px';
    svg.append(svgEl('circle', { class: 'ytk-ring-bg', cx: 22, cy: 22, r: 19 }));
    if (pct > 0) {
      const arc = svgEl('circle', { class: 'ytk-ring-arc', cx: 22, cy: 22, r: 19, pathLength: 100, transform: 'rotate(-90 22 22)' });
      arc.style.strokeDasharray = `${Math.min(100, pct)} 100`;
      svg.append(arc);
    }
    if (full) svg.append(svgEl('path', { class: 'ytk-ring-check', d: 'M14 22.5l5.6 5.6L30.5 17', pathLength: 100 }));
    return svg;
  }

  // Elemento que não é botão nem link de verdade, mas abre alguma coisa: entra no Tab e responde ao Enter
  // (e ao espaço, se for botão). O clique e o arrastar continuam iguais.
  function pressable(el, fn, role = 'link') {
    el.tabIndex = 0;
    el.setAttribute('role', role);
    el.addEventListener('keydown', (e) => {
      if (e.target !== el || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key !== 'Enter' && !(role === 'button' && e.key === ' ')) return;
      e.preventDefault();
      e.stopPropagation();
      fn(e);
    });
    return el;
  }

  // Coruja com o tamanho dado pela classe (motiva.css). Com `late` (ms desde o começo da festa), anima uma vez.
  function owl(pose, cls, late = -1) {
    const el = YTKCORUJA.owl(pose);
    el.classList.add(cls);
    if (late >= 0) {
      el.classList.add('is-cheer');
      el.style.setProperty('--late', `-${late}ms`);
    }
    return el;
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function create(app) {
    const ui = app.ui;

    // Festa uma vez só por motivo (key). O painel se redesenha sozinho quando os dados mudam: o desenho novo
    // continua a animação de onde ela estava, em vez de começar outra. Devolve -1 quando já passou.
    const cheers = new Map();
    function cheer(key, ms = 1600) {
      const now = Date.now();
      if (!cheers.has(key)) cheers.set(key, now);
      const late = now - cheers.get(key);
      return late < ms ? late : -1;
    }

    // Grava; se falhar, avisa em vez de sumir com a escolha em silêncio.
    async function saved(run) {
      try {
        await run();
        return true;
      } catch {
        toast('Não consegui guardar agora. Tente de novo.');
        return false;
      }
    }

    // Redesenha e, se a ação veio do teclado, leva o foco a um botão que ainda existe.
    async function redraw(byKeyboard, selector) {
      await app.render();
      if (!byKeyboard) return;
      const el = selector && document.querySelector('.ytk-home ' + selector);
      const next = el || document.querySelector('.ytk-home .ytk-today button');
      if (next) next.focus();
    }

    // =======================================================
    // Motivo: "Por que estou estudando isso?"
    // =======================================================
    function whyLine(m, motiva) {
      const box = h('div', { class: 'ytk-why' });
      const show = (text, focusBtn) => {
        const btn = h('button', {
          class: 'ytk-why-btn' + (text ? ' has-text' : ''),
          type: 'button',
          title: text ? 'Mudar o motivo' : 'Uma frase para reler nos dias sem vontade (opcional)',
          'aria-label': text ? `Seu motivo para ${m.title}: ${text}. Mudar` : `Por que estou estudando ${m.title}?`,
          onclick: () => edit(text)
        }, text ? h('span', null, text) : 'Por que estou estudando isso?', icon('edit'));
        setKids(box, btn);
        if (focusBtn) btn.focus();
      };
      const edit = (text) => {
        const input = h('input', {
          class: 'ytk-input ytk-why-input',
          type: 'text',
          maxlength: S.WHY_MAX,
          value: text,
          placeholder: 'Ex.: quero montar meu próprio sistema',
          'aria-label': 'Por que estou estudando isso?'
        });
        let closed = false;
        const finish = async (save, byKeyboard) => {
          if (closed) return;
          closed = true;
          const next = save ? S.cleanWhy(input.value) : text;
          show(next, byKeyboard);
          if (next !== text && !(await saved(() => S.updateMotiva((mo) => S.setModuleWhy(mo, m.id, next))))) show(text, false);
        };
        input.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.isComposing) return;
          if (e.key !== 'Enter' && e.key !== 'Escape') return;
          e.preventDefault(); // senão o mesmo Enter aciona o botão que recebe o foco e reabre o campo
          finish(e.key === 'Enter', true);
        });
        input.addEventListener('blur', () => finish(true, false));
        setKids(box, h('span', { class: 'ytk-why-label' }, 'Por que estou estudando isso?'), input);
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      };
      show((motiva.why && motiva.why[m.id]) || '');
      return box;
    }

    // Em dia parado, o motivo do módulo da próxima aula aparece no bloco Hoje.
    function whyToday(target, data) {
      if (!target || !data.motiva) return null;
      const text = data.motiva.why[target.m.id];
      if (!text || !S.quietDay((data.stats && data.stats.days) || {})) return null;
      return h('p', { class: 'ytk-next-why' }, 'Você está nessa por um motivo: ', h('q', null, text));
    }

    // =======================================================
    // Foco atual
    // =======================================================
    function openPick(preset) {
      ui.focusPick = { selected: preset.slice(0, S.FOCUS_MAX), q: '' };
    }

    async function saveFocus(ids, byKeyboard) {
      if (!(await saved(() => S.updateMotiva((m) => S.setFocusModules(m, ids))))) return; // a escolha continua aberta
      ui.focusPick = null;
      await redraw(byKeyboard, '.ytk-foco button');
      toast(!ids.length ? 'Nenhum módulo em foco' : ids.length === 1 ? '1 módulo em foco' : `${ids.length} módulos em foco`);
    }

    // Liga ou desliga o foco de um módulo (página do módulo).
    function focusToggle(m, data) {
      if (m.archived) return null;
      const now = S.focusModules(data.motiva, data.modules).map((x) => x.id);
      const on = now.includes(m.id);
      return h('button', {
        class: 'ytk-btn ytk-foco-toggle' + (on ? ' is-on' : ''),
        type: 'button',
        'aria-pressed': on ? 'true' : 'false',
        title: on ? 'Tira do foco (o módulo continua na biblioteca)' : 'Mostra este módulo no topo do painel',
        onclick: async (e) => {
          if (!on && now.length >= S.FOCUS_MAX) {
            toast(`Você já tem ${S.FOCUS_MAX} módulos em foco. Tire um antes de pôr este.`);
            return;
          }
          const byKeyboard = e.detail === 0;
          if (!(await saved(() => S.updateMotiva((mo) => S.setFocusModules(mo, on ? now.filter((x) => x !== m.id) : [...now, m.id]))))) return;
          await redraw(byKeyboard, '.ytk-foco-toggle');
          toast(on ? 'Saiu do foco' : 'Módulo em foco');
        }
      }, icon('target'), on ? 'Em foco' : 'Pôr em foco');
    }

    function focusCard(m, data) {
      const left = S.moduleLeft(m, data.progress);
      const next = S.moduleNext(m, data.progress);
      const time = next ? S.lessonTimeText(next.l, next.p) : '';
      const open = () => app.openModule(m.id);
      const go = () => app.openLesson(m.id, next.l.videoId);
      return h('article', { class: 'ytk-foco-card' + (next ? '' : ' is-done'), 'data-id': m.id },
        h('div', { class: 'ytk-foco-head' },
          h('div', { class: 'ytk-foco-title' },
            h('h3', null, h('button', { type: 'button', title: 'Abrir o módulo', onclick: open }, m.title)),
            h('p', null, `${left.done} de ${plural(left.total, 'aula', 'aulas')}`)
          ),
          !next ? ring(100, { size: 36 }) : left.done ? h('b', { class: 'ytk-foco-pct' }, left.pct + '%') : null
        ),
        bar(left.pct, 'ytk-bar ytk-foco-bar'),
        next
          ? h('div', { class: 'ytk-foco-next' },
              h('div', { class: 'ytk-foco-thumb', onclick: go }, thumbEl(next.l.videoId, next.p, next.p && next.p.d ? null : (next.l.d ? S.formatTime(next.l.d) : null))),
              h('div', { class: 'ytk-foco-lesson' },
                h('span', { class: 'ytk-foco-label' }, ['Próxima aula', time].filter(Boolean).join(' · ')),
                h('span', { class: 'ytk-foco-name' }, next.l.title || 'Aula sem título', tr(next.l))
              )
            )
          : h('p', { class: 'ytk-foco-end' }, left.total ? 'Você concluiu este módulo.' : 'Este módulo ainda não tem aulas.'),
        whyLine(m, data.motiva),
        h('div', { class: 'ytk-foco-foot' },
          next
            ? h('button', { class: 'ytk-btn ytk-foco-go', type: 'button', 'aria-label': `${left.done || next.p ? 'Continuar' : 'Começar'}: ${m.title}`, onclick: go }, icon('play'), left.done || next.p ? 'Continuar' : 'Começar')
            : h('button', { class: 'ytk-btn', type: 'button', onclick: (e) => { openPick(others(m, data)); redraw(e.detail === 0, '.ytk-foco input'); } }, icon('target'), 'Escolher outro'),
          // perto do fim, o que falta anima; com 40 aulas pela frente, só pesa
          next && left.done && left.left <= 5 ? h('span', { class: 'ytk-foco-left' }, S.moduleLeftText(left)) : null
        )
      );
    }

    const others = (m, data) => S.focusModules(data.motiva, data.modules).map((x) => x.id).filter((x) => x !== m.id);

    function renderFocus(data, invite) {
      if (ui.focusPick) return renderFocusPick(data);
      const mods = S.focusModules(data.motiva, data.modules);
      if (!mods.length) return invite ? renderFocusInvite(data) : null;
      return h('section', { class: `ytk-foco has-${mods.length}`, 'aria-labelledby': 'ytk-foco-title' },
        h('div', { class: 'ytk-foco-bar-head' },
          owl('foco', 'ytk-foco-owl'),
          h('h2', { id: 'ytk-foco-title', class: 'ytk-section-title' }, 'Foco atual'),
          h('button', {
            class: 'ytk-btn ytk-btn-ghost ytk-btn-sm',
            type: 'button',
            onclick: (e) => {
              openPick(mods.map((m) => m.id));
              redraw(e.detail === 0, '.ytk-foco input');
            }
          }, 'Trocar')
        ),
        h('div', { class: 'ytk-foco-list' }, mods.map((m) => focusCard(m, data)))
      );
    }

    function renderFocusInvite(data) {
      const sugg = S.focusSuggestions(data.modules, data.progress);
      const ids = sugg.map((x) => x.m.id);
      return h('section', { class: 'ytk-foco ytk-foco-invite', 'aria-labelledby': 'ytk-foco-title' },
        owl('volta', 'ytk-foco-invite-owl'),
        h('div', { class: 'ytk-foco-invite-text' },
          h('h2', { id: 'ytk-foco-title' }, 'Escolha seu foco'),
          h('p', null, sugg.length
            ? 'De 1 a 3 módulos no topo do painel; o resto fica guardado na biblioteca. Você já começou:'
            : 'De 1 a 3 módulos no topo do painel; o resto fica guardado na biblioteca.'),
          sugg.length
            ? h('ul', { class: 'ytk-foco-sugg' }, sugg.map((x) => h('li', null, h('b', null, x.m.title), ` ${x.left.done} de ${x.left.total}`)))
            : null
        ),
        h('div', { class: 'ytk-foco-invite-actions' },
          sugg.length
            ? h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: (e) => saveFocus(ids, e.detail === 0) }, sugg.length === 1 ? 'Pôr em foco' : 'Pôr estes em foco')
            : null,
          h('button', {
            class: 'ytk-btn' + (sugg.length ? '' : ' ytk-btn-accent'),
            type: 'button',
            onclick: (e) => {
              openPick(ids);
              redraw(e.detail === 0, '.ytk-foco input');
            }
          }, sugg.length ? 'Escolher outros' : 'Escolher módulos'),
          h('button', {
            class: 'ytk-btn ytk-btn-ghost',
            type: 'button',
            title: 'Some de vez. O botão "Escolher foco" continua na biblioteca.',
            onclick: async (e) => {
              const byKeyboard = e.detail === 0;
              if (!(await saved(() => S.updateMotiva((m) => ({ ...m, focusSkip: Date.now() }))))) return;
              app.quietNotices();
              await redraw(byKeyboard);
              toast('Tudo bem. Se mudar de ideia, use "Escolher foco" na biblioteca.');
            }
          }, 'Agora não')
        )
      );
    }

    function renderFocusPick(data) {
      const pick = ui.focusPick;
      const usable = data.modules.filter((m) => !m.archived && (m.lessons || []).length);
      pick.selected = pick.selected.filter((id) => usable.some((m) => m.id === id));
      const info = new Map(usable.map((m) => [m.id, S.moduleLeft(m, data.progress)]));
      // concluído só aparece se já estava no foco
      const open = usable.filter((m) => info.get(m.id).left > 0 || pick.selected.includes(m.id));
      const started = S.focusSuggestions(open, data.progress, open.length).map((x) => x.m);
      const groups = [
        { name: 'Já começados', modules: started },
        ...S.groupModulesByTrack(open.filter((m) => !started.includes(m))).groups.map((g) => ({ name: g.name || 'Sem trilha', modules: g.modules }))
      ].filter((g) => g.modules.length);

      const count = h('span', { class: 'ytk-plan-count', 'aria-live': 'polite' });
      const save = h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: (e) => saveFocus(pick.selected.slice(), e.detail === 0) }, 'Salvar foco');
      const inputs = [];
      const sync = () => {
        const n = pick.selected.length;
        count.textContent = `${n} de ${S.FOCUS_MAX} escolhidos`;
        for (const i of inputs) i.disabled = !i.checked && n >= S.FOCUS_MAX;
        save.disabled = !n && !S.focusModules(data.motiva, data.modules).length;
      };
      const row = (m) => {
        const st = info.get(m.id);
        const inp = h('input', {
          type: 'checkbox',
          checked: pick.selected.includes(m.id),
          onchange: (e) => {
            if (e.target.checked && pick.selected.length < S.FOCUS_MAX) pick.selected.push(m.id);
            else {
              e.target.checked = false;
              pick.selected = pick.selected.filter((x) => x !== m.id);
            }
            sync();
          }
        });
        inputs.push(inp);
        const el = h('label', { class: 'ytk-pick-row' }, inp,
          h('span', null, h('b', null, m.title), h('small', null, st.done ? `${st.done} de ${st.total} aulas` : plural(st.total, 'aula', 'aulas'))));
        el.ytkText = S.foldText(m.title + ' ' + S.trackOf(m));
        return el;
      };
      const list = h('div', { class: 'ytk-pick-list' }, groups.map((g) => h('fieldset', null, h('legend', null, g.name), g.modules.map(row))));
      const filter = h('input', {
        class: 'ytk-input ytk-pick-filter',
        type: 'search',
        placeholder: 'Filtrar módulos',
        'aria-label': 'Filtrar módulos',
        value: pick.q,
        oninput: (e) => {
          pick.q = e.target.value;
          narrow();
        }
      });
      const narrow = () => {
        const words = S.foldText(pick.q).split(/\s+/).filter(Boolean);
        for (const fs of list.children) {
          let any = false;
          for (const el of fs.querySelectorAll('.ytk-pick-row')) {
            const ok = words.every((w) => el.ytkText.includes(w));
            el.hidden = !ok;
            any = any || ok;
          }
          fs.hidden = !any;
        }
      };
      narrow();
      sync();
      return h('section', { class: 'ytk-foco ytk-foco-pick', 'aria-labelledby': 'ytk-foco-title' },
        h('div', { class: 'ytk-plan-head' }, h('h2', { id: 'ytk-foco-title' }, 'Em que você quer se concentrar agora?'), count),
        open.length > 8 ? filter : null,
        list,
        h('div', { class: 'ytk-plan-foot' },
          save,
          h('button', {
            class: 'ytk-btn ytk-btn-ghost',
            type: 'button',
            onclick: (e) => {
              ui.focusPick = null;
              redraw(e.detail === 0, '.ytk-foco button');
            }
          }, 'Cancelar')
        )
      );
    }

    // Quem disse "Agora não" (ou ainda não escolheu) acha o foco no topo da biblioteca.
    function focusButton(data) {
      if (ui.focusPick || S.focusModules(data.motiva, data.modules).length) return null;
      return h('button', {
        class: 'ytk-btn ytk-btn-ghost ytk-btn-sm',
        type: 'button',
        onclick: async (e) => {
          openPick(S.focusSuggestions(data.modules, data.progress).map((x) => x.m.id));
          await redraw(e.detail === 0, '.ytk-foco input');
          const el = document.querySelector('.ytk-foco-pick');
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      }, icon('target'), 'Escolher foco');
    }

    // =======================================================
    // Módulo concluído (aviso no painel, uma vez por módulo)
    // =======================================================
    // A coruja em festa, com confete só enquanto a comemoração dura.
    function partyOwl(cls, late) {
      const box = h('span', { class: 'ytk-party ' + cls, 'aria-hidden': 'true' }, owl('festa', 'ytk-party-owl', late));
      if (late >= 0) {
        box.classList.add('is-cheer');
        box.style.setProperty('--late', `-${late}ms`);
        for (let i = 0; i < 10; i++) box.prepend(h('i'));
      }
      return box;
    }

    function renderModuleDone(x, data) {
      const inFocus = S.focusModules(data.motiva, data.modules).map((m) => m.id);
      const close = async (byKeyboard, after) => {
        const all = S.completeModules(data.modules, data.progress).map((y) => y.m.id);
        if (!(await saved(() => S.updateMotiva((m) => S.markCelebrated(m, all))))) return;
        app.quietNotices();
        if (after) after();
        await redraw(byKeyboard, after ? '.ytk-foco input' : '');
      };
      return h('section', { class: 'ytk-feito', role: 'status', 'aria-label': 'Módulo concluído' },
        partyOwl('ytk-feito-owl', cheer('modulo:' + x.m.id)),
        h('div', { class: 'ytk-feito-text' },
          h('span', { class: 'ytk-eyebrow' }, 'Módulo fechado. Mandou bem!'),
          h('h2', null, x.m.title),
          h('p', null, S.moduleStoryText(S.moduleStory(x.m, data)))
        ),
        h('div', { class: 'ytk-feito-actions' },
          h('button', {
            class: 'ytk-btn ytk-btn-accent',
            type: 'button',
            onclick: (e) => close(e.detail === 0, () => openPick(inFocus.filter((id) => id !== x.m.id)))
          }, 'Escolher o próximo'),
          h('button', { class: 'ytk-btn ytk-btn-ghost', type: 'button', onclick: (e) => close(e.detail === 0) }, 'Fechar')
        )
      );
    }

    // =======================================================
    // Conquistas: uma linha com a mais perto; a lista abre no lugar
    // =======================================================
    function medal(x) {
      const text = /\d/.test(x.mark);
      return h('span', { class: 'ytk-medal' + (x.earned ? ' is-on' : ''), 'aria-hidden': 'true' }, text ? x.mark : icon(x.mark));
    }

    function renderWins(data) {
      const v = S.achievementsView(data, data.motiva && data.motiva.wins);
      const open = !!ui.winsOpen;
      // a novidade fica à vista por 2 dias; a festa, só na hora em que ela chega
      const newWin = v.fresh && Date.now() - data.motiva.wins[v.fresh.id].at < 10000;
      const line = v.fresh
        ? [h('b', null, 'Nova conquista: ' + v.fresh.title), v.next ? h('span', null, `A mais perto agora: ${v.next.title}, ${v.next.left}.`) : null]
        : v.next
          ? [h('b', null, 'Próxima conquista: ' + v.next.title), h('span', null, v.next.left.charAt(0).toUpperCase() + v.next.left.slice(1) + '.')]
          : [h('b', null, 'Todas as conquistas são suas.'), null];
      return h('div', { class: 'ytk-wins' },
        h('div', { class: 'ytk-wins-line' + (v.fresh ? ' is-fresh' : '') },
          v.fresh ? owl('festa', 'ytk-wins-owl', newWin ? cheer('conquista:' + v.fresh.id) : -1) : v.next ? medal(v.next) : owl('festa', 'ytk-wins-owl'),
          h('div', { class: 'ytk-wins-text' }, line, !v.fresh && v.next && v.next.frac > 0 ? bar(v.next.frac * 100) : null),
          h('button', {
            class: 'ytk-btn ytk-btn-ghost',
            type: 'button',
            'data-fk': 'wins',
            'aria-expanded': open ? 'true' : 'false',
            onclick: () => {
              ui.winsOpen = !open;
              app.render();
            }
          }, open ? 'Esconder conquistas' : `Ver conquistas (${v.earned} de ${v.total})`)
        ),
        open
          ? h('ul', { class: 'ytk-wins-grid' }, v.items.map((x) => {
              const date = S.winDateText(x.on);
              return h('li', { class: x.earned ? 'is-on' : '' },
                medal(x),
                h('div', null,
                  h('b', null, x.title),
                  h('span', null, x.desc),
                  h('small', null, x.earned ? (date ? 'Sua desde ' + date : 'Já é sua') : x.left.charAt(0).toUpperCase() + x.left.slice(1)),
                  !x.earned && x.frac > 0 ? bar(x.frac * 100) : null
                )
              );
            }))
          : null
      );
    }

    // =======================================================
    // Busca geral: módulos e aulas
    // =======================================================
    let index = null;
    let indexOf = null;
    function searchIndex() {
      const mods = app.modules();
      if (indexOf !== mods) {
        indexOf = mods;
        index = S.buildSearchIndex(mods);
      }
      return index;
    }

    // Texto com os pedaços encontrados marcados (a busca ignora acentos, então compara letra a letra).
    function marked(text, words) {
      const chars = [...String(text || '')];
      let folded = '';
      const at = [];
      chars.forEach((c, i) => {
        for (const f of S.foldText(c)) {
          folded += f;
          at.push(i);
        }
      });
      const on = new Set();
      for (const w of words) {
        const k = folded.indexOf(w);
        for (let j = k; k >= 0 && j < k + w.length; j++) on.add(at[j]);
      }
      const out = [];
      let run = '';
      let hot = false;
      const push = () => {
        if (run) out.push(hot ? h('mark', null, run) : run);
        run = '';
      };
      chars.forEach((c, i) => {
        if (on.has(i) !== hot) {
          push();
          hot = on.has(i);
        }
        run += c;
      });
      push();
      return out;
    }

    function renderSearch(data) {
      const list = h('div', { class: 'ytk-search-list', role: 'listbox', id: 'ytk-search-list', 'aria-label': 'Resultados', hidden: true });
      let options = [];
      let current = -1;
      const input = h('input', {
        class: 'ytk-input',
        type: 'text',
        role: 'combobox',
        placeholder: 'Buscar módulo ou aula',
        'aria-label': 'Buscar módulo ou aula',
        'aria-expanded': 'false',
        'aria-controls': 'ytk-search-list',
        'aria-autocomplete': 'list',
        autocomplete: 'off',
        spellcheck: 'false',
        value: ui.search || ''
      });
      const box = h('div', { class: 'ytk-search' }, icon('search'), input, h('kbd', { title: 'Tecla de atalho', 'aria-hidden': 'true' }, '/'), list);

      const point = (i) => {
        if (options[current]) options[current].el.setAttribute('aria-selected', 'false');
        current = i;
        const o = options[current];
        if (o) {
          o.el.setAttribute('aria-selected', 'true');
          o.el.scrollIntoView({ block: 'nearest' });
          input.setAttribute('aria-activedescendant', o.el.id);
        } else input.removeAttribute('aria-activedescendant');
      };
      const close = () => {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        point(-1);
      };
      const option = (run, ...kids) => {
        const i = options.length;
        const el = h('div', {
          class: 'ytk-search-row',
          role: 'option',
          id: 'ytk-search-' + i,
          'aria-selected': 'false',
          onclick: () => {
            close();
            run();
          },
          onmousemove: () => current !== i && point(i)
        }, kids);
        options.push({ el, run });
        return el;
      };

      const draw = () => {
        const q = input.value;
        ui.search = q;
        options = [];
        current = -1;
        const words = S.foldText(q).split(/\s+/).filter(Boolean);
        if (!words.length) return close();
        const r = S.searchLibrary(searchIndex(), q);
        const kids = [];
        if (r.modules.length) {
          kids.push(h('div', { class: 'ytk-search-head', role: 'presentation' }, 'Módulos'));
          for (const { m } of r.modules) {
            const st = S.moduleLeft(m, data.progress);
            kids.push(option(() => app.openModule(m.id),
              avatar(m.channelAvatar, m.channelName || m.title, 32),
              h('div', null,
                h('span', { class: 'ytk-search-title' }, marked(m.title, words)),
                h('small', null, [S.trackOf(m), `${st.done} de ${plural(st.total, 'aula', 'aulas')}`, m.archived ? 'arquivado' : ''].filter(Boolean).join(' · '))
              )));
          }
        }
        if (r.lessons.length) {
          kids.push(h('div', { class: 'ytk-search-head', role: 'presentation' }, 'Aulas'));
          for (const { m, l, i } of r.lessons) {
            const p = data.progress[l.videoId];
            const state = p && p.done ? 'concluída' : S.lessonTimeText(l, p);
            kids.push(option(() => app.openLesson(m.id, l.videoId),
              thumbEl(l.videoId, p, ' ').cloneNode(false),
              h('div', null,
                h('span', { class: 'ytk-search-title' }, marked(l.title || 'Aula sem título', words),
                  l.titlePt ? h('span', { class: 'ytk-tr' }, ' (', marked(l.titlePt, words), ')') : null),
                h('small', null, [m.title, `aula ${i + 1}`, state, m.archived ? 'arquivado' : ''].filter(Boolean).join(' · '))
              )));
            kids[kids.length - 1].firstChild.append(h('img', { src: S.thumb(l.videoId), alt: '', loading: 'lazy' }));
          }
        }
        const more = r.totalModules + r.totalLessons - options.length;
        if (!options.length) kids.push(h('p', { class: 'ytk-search-none' }, `Nada com “${q.trim()}” nos seus módulos.`));
        else if (more > 0) kids.push(h('p', { class: 'ytk-search-none' }, `Mais ${plural(more, 'resultado', 'resultados')}. Continue digitando para filtrar.`));
        setKids(list, kids);
        list.hidden = false;
        list.scrollTop = 0;
        input.setAttribute('aria-expanded', 'true');
        if (options.length) point(0);
      };

      // clicar num resultado não tira o foco do campo antes do clique valer
      list.addEventListener('mousedown', (e) => e.preventDefault());
      input.addEventListener('input', draw);
      input.addEventListener('focus', () => input.value.trim() && draw());
      input.addEventListener('blur', close);
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.isComposing) return;
        const n = options.length;
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n && !list.hidden) {
          e.preventDefault();
          point((current + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
        } else if (e.key === 'Enter' && options[current] && !list.hidden) {
          e.preventDefault();
          const { run } = options[current];
          close();
          run();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (input.value) {
            input.value = '';
            draw();
          } else input.blur();
        }
      });
      for (const t of ['keyup', 'keypress']) input.addEventListener(t, (e) => e.stopPropagation());
      return box;
    }

    // "/" no painel leva à busca. Nas outras páginas (e em qualquer campo de texto) a tecla é do YouTube.
    function onSearchKey(e, ctx) {
      const hit = S.searchKey({
        key: e.key, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, isComposing: e.isComposing,
        altGraph: !!(e.getModifierState && e.getModifierState('AltGraph')), editable: ctx.editable
      }, ctx);
      if (!hit) return false;
      const input = document.querySelector('.ytk-home .ytk-search input');
      if (!input) return false;
      e.preventDefault();
      e.stopImmediatePropagation();
      input.scrollIntoView({ block: 'nearest' });
      input.focus();
      input.select();
      return true;
    }

    // =======================================================
    // Trilhas prontas (boas-vindas e "adicionar depois")
    // =======================================================
    // Quem lê os pacotes e grava os módulos é o service worker, numa fila só (ver background.js).
    // Service worker que não responde vira erro: a tela nunca fica esperando para sempre.
    async function askPacks(msg, ms = 15000) {
      let timer;
      const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('sem resposta da extensão')), ms); });
      try {
        const r = await Promise.race([chrome.runtime.sendMessage(msg), late]);
        if (!r || !r.ok) throw new Error((r && r.error) || 'sem resposta da extensão');
        return r;
      } finally {
        clearTimeout(timer);
      }
    }

    // Quantas trilhas há na pasta modulos/ (null: ainda não sei). A extensão vem sem nenhuma.
    let packCount = null;
    let counting = null;
    async function readTracks(ms) {
      const { tracks } = await askPacks({ type: 'ytk-packs' }, ms);
      packCount = tracks.length;
      return tracks;
    }

    // Guarda a escolha. Sem trilha para trazer, não depende do service worker: grava daqui mesmo.
    async function savePackChoice(tracks) {
      try {
        await askPacks({ type: 'ytk-packs-add', tracks }, tracks.length ? 15000 : 4000);
      } catch (err) {
        if (tracks.length) throw err;
        await S.withLock('ytk-modules', async (guard) => {
          // já escolheu, ou restaurou um backup em outra aba: não muda o que vale lá
          const all = await chrome.storage.local.get(null);
          if ((all.packChoice && Array.isArray(all.packChoice.tracks)) || S.packMode(all) === 'all') return;
          guard();
          await chrome.storage.local.set({ packChoice: { tracks: [], at: Date.now() } });
        });
      }
    }

    const trackSize = (t) => [plural(t.modules.length, 'módulo', 'módulos'), plural(t.lessons, 'aula', 'aulas'), t.seconds >= 3600 ? `${Math.round(t.seconds / 3600)} h` : ''].filter(Boolean).join(' · ');
    const trackNames = (t) => {
      // "Idiomas: módulo 1", "Idiomas: módulo 2"… conta uma vez só, e o nome da própria trilha não se repete
      const names = [...new Set(t.modules.map((m) => m.title.replace(/^\d+\.\s*/, '').split(':')[0]))];
      if (names.length === 1 && names[0] === t.name) return null;
      return names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : '');
    };

    function openPacks() {
      const back = document.activeElement;
      const body = h('div', { class: 'ytk-packs' }, h('p', { class: 'ytk-muted' }, 'Lendo as trilhas…'));
      const close = () => {
        overlay.remove();
        document.removeEventListener('keydown', onKey, true);
        // o painel pode ter se redesenhado com a trilha nova: o botão de agora é outro
        const to = back && back.isConnected ? back : document.querySelector('.ytk-home .ytk-packs-btn:not([hidden])');
        if (to) to.focus({ preventScroll: true });
      };
      const closeBtn = h('button', { class: 'ytk-btn', type: 'button', onclick: close }, 'Fechar');
      const overlay = h('div', { class: 'ytk ytk-overlay', onclick: (e) => e.target === overlay && close() },
        h('div', { class: 'ytk-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ytk-packs-title' },
          h('h2', { id: 'ytk-packs-title' }, 'Trilhas prontas'),
          body,
          h('div', { class: 'ytk-modal-foot' }, closeBtn)
        )
      );
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        } else if (e.key === 'Tab') {
          const all = [...overlay.querySelectorAll('button:not(:disabled)')];
          const i = all.indexOf(document.activeElement);
          const to = e.shiftKey ? i - 1 : i + 1;
          if (i < 0 || to < 0 || to >= all.length) {
            e.preventDefault();
            (e.shiftKey ? all[all.length - 1] : all[0]).focus();
          }
        }
      };
      const draw = async (focusAt) => {
        let tracks;
        try {
          tracks = await readTracks();
        } catch {
          setKids(body, h('p', { class: 'ytk-muted' }, 'Não consegui ler as trilhas agora. Recarregue a página e tente de novo.'));
          return;
        }
        if (!tracks.length) {
          const make = h('button', {
            class: 'ytk-btn ytk-btn-accent',
            type: 'button',
            onclick: () => {
              close();
              app.openEditor(null);
            }
          }, icon('plus'), 'Criar módulo');
          setKids(body, h('div', { class: 'ytk-packs-none' },
            owl('volta', 'ytk-packs-owl'),
            h('div', null,
              h('p', null, 'O Focoruja vem sem trilhas prontas: quem escolhe o que estudar é você.'),
              h('p', { class: 'ytk-muted' }, 'Crie um módulo com o link de uma playlist, de um canal ou de vídeos soltos.'),
              make)));
          if (overlay.isConnected) make.focus();
          return;
        }
        setKids(body, tracks.map((t, i) => {
          const some = t.missing < t.modules.length;
          const btn = t.missing
            ? h('button', {
                class: 'ytk-btn ytk-btn-sm',
                type: 'button',
                'aria-label': 'Adicionar ' + t.name,
                onclick: async () => {
                  btn.disabled = true;
                  try {
                    const r = await askPacks({ type: 'ytk-packs-add', tracks: [t.name] });
                    toast(`${t.name}: ${plural(r.added, 'módulo adicionado', 'módulos adicionados')}`);
                    draw(i);
                  } catch {
                    btn.disabled = false;
                    toast('Não foi possível adicionar agora');
                  }
                }
              }, icon('plus'), some ? plural(t.missing, 'módulo', 'módulos') : 'Adicionar')
            : h('span', { class: 'ytk-pack-have' }, icon('check'), 'Na biblioteca');
          return h('div', { class: 'ytk-pack' },
            h('div', null, h('b', null, t.name), h('span', null, trackSize(t)), trackNames(t) && h('small', null, trackNames(t))),
            btn);
        }));
        if (focusAt !== undefined && !overlay.contains(document.activeElement)) closeBtn.focus();
      };
      document.addEventListener('keydown', onKey, true);
      document.body.append(overlay);
      closeBtn.focus();
      draw();
    }

    // Só aparece quando há trilhas na pasta.
    function packsButton(cls = 'ytk-btn ytk-btn-ghost ytk-btn-sm') {
      const btn = h('button', { class: cls + ' ytk-packs-btn', type: 'button', hidden: !packCount, onclick: openPacks }, icon('library'), 'Trilhas prontas');
      if (packCount === null) {
        // sem resposta: continua escondido, e o próximo desenho pergunta de novo
        counting = counting || readTracks().catch(() => {}).finally(() => { counting = null; });
        counting.then(() => { btn.hidden = !packCount; });
      }
      return btn;
    }

    // =======================================================
    // Boas-vindas: só em instalação nova, sem nenhum dado
    // =======================================================
    const GOALS = [10, 15, 20, 30, 45, 60, 0];

    function renderWelcome() {
      const w = ui.welcome || (ui.welcome = { step: 0, tracks: [], focus: null, goal: 15, list: null, loading: false, error: '', busy: false, draw: null });
      const el = h('section', { class: 'ytk-ola', 'aria-labelledby': 'ytk-ola-title' });

      // O painel pode redesenhar as boas-vindas no meio de uma espera: quem termina chama w.draw(), a tela de agora.
      const load = async () => {
        if (w.loading) return;
        w.loading = true;
        // sem resposta, segue como quem não tem trilhas: ninguém fica preso na entrada
        w.list = await readTracks(4000).catch(() => []);
        w.loading = false;
        w.draw();
      };

      const finish = async (tracks, { goal = false, create = false } = {}) => {
        if (w.busy) return;
        w.busy = true;
        w.error = '';
        w.draw();
        const focus = tracks.length ? w.focus || [] : [];
        try {
          // os dados chegaram por outra aba (um backup restaurado, por exemplo): a meta e o foco de lá é que valem
          if (!S.needsWelcome(await chrome.storage.local.get(null))) {
            ui.welcome = null;
            await app.render();
            return;
          }
          // foco e meta primeiro: quando os módulos chegarem, o painel já nasce pronto
          if (goal) await S.setSettings({ dailyGoal: w.goal });
          await S.updateMotiva((m) => ({ ...S.setFocusModules(m, focus), focusSkip: focus.length ? 0 : Date.now() }));
          await savePackChoice(tracks);
        } catch {
          w.busy = false;
          w.error = 'Não consegui guardar sua escolha. Tente de novo.';
          w.draw();
          const again = document.querySelector('.ytk-ola .ytk-btn-accent');
          if (again) again.focus({ preventScroll: true });
          return;
        }
        ui.welcome = null;
        await app.render();
        const first = document.querySelector('.ytk-home .ytk-next-play, .ytk-home .ytk-empty button');
        if (first) first.focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
        if (create) app.openEditor(null);
      };

      const go = (step) => {
        w.step = step;
        w.error = '';
        if (step === 1 && w.list.length) {
          const ok = chosen().flatMap((t) => t.modules.map((m) => m.id));
          w.focus = (w.focus || []).filter((id) => ok.includes(id));
          if (!w.focus.length && ok.length) w.focus = [ok[0]];
        }
        draw();
        const title = el.querySelector('h1');
        if (title) title.focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
      };
      const chosen = () => (w.list || []).filter((t) => w.tracks.includes(t.name));

      const stepTracks = () => {
        const next = h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: () => go(1) }, 'Continuar');
        const sync = () => { next.disabled = !w.tracks.length || w.busy; };
        sync();
        return [
          h('fieldset', { class: 'ytk-ola-tracks' },
            h('legend', { class: 'ytk-sr-only' }, 'Trilhas'),
            w.list.map((t) => h('label', { class: 'ytk-ola-track' },
              h('input', {
                type: 'checkbox',
                checked: w.tracks.includes(t.name),
                onchange: (e) => {
                  w.tracks = e.target.checked ? [...w.tracks, t.name] : w.tracks.filter((x) => x !== t.name);
                  sync();
                }
              }),
              h('span', null, h('b', null, t.name), trackNames(t) && h('small', null, trackNames(t)), h('small', { class: 'ytk-ola-size' }, trackSize(t)))
            ))),
          h('div', { class: 'ytk-ola-foot' }, next,
            h('button', { class: 'ytk-btn ytk-btn-ghost', type: 'button', disabled: w.busy, onclick: () => finish([]) }, 'Começar sem trilhas'))
        ];
      };

      const stepFocus = () => {
        const inputs = [];
        const count = h('span', { class: 'ytk-plan-count', 'aria-live': 'polite' });
        const next = h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', onclick: () => go(2) }, 'Continuar');
        const sync = () => {
          for (const i of inputs) i.disabled = !i.checked && w.focus.length >= S.FOCUS_MAX;
          count.textContent = `${w.focus.length} de ${S.FOCUS_MAX} escolhidos`;
        };
        const row = (m) => {
          const inp = h('input', {
            type: 'checkbox',
            checked: w.focus.includes(m.id),
            onchange: (e) => {
              if (e.target.checked && w.focus.length < S.FOCUS_MAX) w.focus.push(m.id);
              else {
                e.target.checked = false;
                w.focus = w.focus.filter((x) => x !== m.id);
              }
              sync();
            }
          });
          inputs.push(inp);
          return h('label', { class: 'ytk-pick-row' }, inp, h('span', null, h('b', null, m.title),
            h('small', null, [plural(m.lessons, 'aula', 'aulas'), m.seconds >= 60 ? S.formatDuration(m.seconds) : ''].filter(Boolean).join(' · '))));
        };
        const list = h('div', { class: 'ytk-pick-list' }, chosen().map((t) => h('fieldset', null, h('legend', null, t.name), t.modules.map(row))));
        sync();
        return [
          count, list,
          h('div', { class: 'ytk-ola-foot' }, next, h('button', { class: 'ytk-btn ytk-btn-ghost', type: 'button', onclick: () => go(0) }, 'Voltar'))
        ];
      };

      const goals = () => {
        const note = h('p', { class: 'ytk-ola-note', 'aria-live': 'polite' });
        const sync = () => {
          note.textContent = w.goal ? `Dá ${S.goalLabel(w.goal * 7)} por semana.` : 'Sem meta também vale: cada um no seu ritmo.';
        };
        sync();
        return [
          h('fieldset', { class: 'ytk-ola-goals' },
            h('legend', { class: 'ytk-sr-only' }, 'Meta diária'),
            GOALS.map((v) => h('label', null,
              h('input', {
                type: 'radio', name: 'ytk-ola-goal', value: String(v), checked: w.goal === v, disabled: w.busy,
                onchange: () => {
                  w.goal = v;
                  sync();
                }
              }),
              h('span', null, S.goalLabel(v))))),
          note
        ];
      };

      const foot = (...kids) => h('div', { class: 'ytk-ola-foot' }, kids);
      const main = (label, onclick, off = false) => h('button', { class: 'ytk-btn ytk-btn-accent', type: 'button', disabled: off || w.busy, onclick }, w.busy ? 'Preparando…' : label);
      const ghost = (label, onclick) => h('button', { class: 'ytk-btn ytk-btn-ghost', type: 'button', disabled: w.busy, onclick }, label);
      const GOAL_STEP = {
        title: 'Quanto tempo por dia?',
        lead: 'Prefira uma meta que caiba até num dia corrido. Dá para mudar em Ajustes.',
        pose: 'foco'
      };

      // sem trilhas na pasta (como a extensão vem): o que é, a meta e o primeiro módulo
      const own = [
        {
          title: 'Estude pelo YouTube sem se perder no YouTube.',
          lead: 'Junte vídeos em módulos, como um curso seu. Eu guardo onde você parou, suas anotações e o quanto já andou. Fica tudo só neste navegador.',
          pose: 'volta',
          body: () => foot(main('Vamos lá', () => go(1), !w.list), ghost('Pular', () => finish([])))
        },
        { ...GOAL_STEP, body: () => [goals(), foot(main('Continuar', () => go(2)), ghost('Voltar', () => go(0)))] },
        {
          title: 'Bora montar seu primeiro módulo?',
          lead: 'Cole o link de uma playlist, de um canal ou de vídeos soltos. As aulas entram em ordem, prontas para começar.',
          pose: 'volta',
          body: () => foot(
            main('Criar meu primeiro módulo', () => finish([], { goal: true, create: true })),
            ghost('Quero olhar antes', () => finish([], { goal: true })),
            ghost('Voltar', () => go(1)))
        }
      ];
      // com trilhas na pasta modulos/: escolher, pôr em foco e a meta
      const ready = [
        { title: 'O que você quer estudar?', lead: 'Escolha as trilhas que quiser: são aulas do YouTube já em ordem. As outras continuam disponíveis, e você pode criar as suas.', pose: 'volta', body: stepTracks },
        { title: 'Por onde você quer começar?', lead: 'Escolha de 1 a 3 módulos para ficar no topo do painel. O resto espera na biblioteca, e dá para trocar quando quiser.', pose: 'foco', body: stepFocus },
        { ...GOAL_STEP, body: () => [goals(), foot(main('Ver minha primeira aula', () => finish(w.tracks.slice(), { goal: true })), ghost('Voltar', () => go(1)))] }
      ];

      const draw = () => {
        const packs = !!(w.list && w.list.length);
        const s = (packs ? ready : own)[w.step];
        const body = [s.body(), w.error ? h('p', { class: 'ytk-ola-error', role: 'alert' }, w.error) : null];
        const long = packs && w.step < 2; // listas compridas ficam embaixo do quadro da coruja
        setKids(el,
          h('div', { class: 'ytk-ola-stage' + (long ? ' is-short' : '') },
            h('div', { class: 'ytk-ola-main' },
              h('div', { class: 'ytk-ola-top' }, YTKCORUJA.brand(30),
                h('div', { class: 'ytk-ola-steps' }, h('span', null, `Passo ${w.step + 1} de 3`), bar(((w.step + 1) / 3) * 100))),
              h('h1', { id: 'ytk-ola-title', tabindex: '-1' }, s.title),
              h('p', { class: 'ytk-ola-lead' }, s.lead),
              long ? null : body),
            owl(s.pose, 'ytk-ola-owl', w.step ? -1 : cheer('ola'))),
          long ? body : null);
      };
      w.draw = draw;
      draw();
      if (!w.list) load();
      return el;
    }

    // =======================================================
    // Fim de aula: o avanço, uma linha do que ficou e a contagem da próxima
    // =======================================================
    const end = { vid: null, el: null, input: null, t: null, count: null, timer: null, left: 0, first: false };

    // Não redesenha com você digitando: o cartão é um elemento só, trocado por partes.
    function showEnd(ctx, data, opts) {
      const vid = ctx.m.lessons[ctx.i].videoId;
      const st = S.moduleLeft(ctx.m, data.progress);
      const complete = st.total > 0 && !st.left;
      // a aula avisa o fim mais de uma vez (no ponto de conclusão e quando o vídeo acaba): é a mesma comemoração
      const same = !!end.el && end.vid === vid;
      const first = complete && (!!opts.celebrate || (same && end.first));
      const late = cheer(`fim:${vid}:${complete}`);
      const next = complete ? null : ctx.m.lessons[ctx.i + 1] || (S.nextUndone(ctx.m, data.progress, ctx.i));
      const last = !ctx.m.lessons[ctx.i + 1];
      const head = [
        first && st.total >= 3 ? partyOwl('ytk-fim-owl', late) : owl('festa', 'ytk-fim-owl', late),
        h('div', null,
          h('b', null, complete ? 'Módulo fechado. Mandou bem!' : `Aula ${ctx.i + 1} de ${st.total} concluída`),
          h('span', null, complete ? S.moduleStoryText(S.moduleStory(ctx.m, data)) : `${plural(st.done, 'feita', 'feitas')} no módulo. ${S.moduleLeftText(st)}.`)
        ),
        bar(st.pct, 'ytk-bar ytk-fim-bar')
      ];
      if (same) {
        end.first = first;
        setKids(end.el.querySelector('.ytk-fim-head'), head);
        end.el.classList.toggle('is-complete', complete);
        setKids(end.el.querySelector('.ytk-fim-more'), more());
        return end.el;
      }
      clearEnd();
      end.vid = vid;
      end.first = first;

      const status = h('p', { class: 'ytk-fim-saved', role: 'status' });
      const input = h('input', {
        class: 'ytk-input',
        type: 'text',
        maxlength: 500,
        id: 'ytk-fim-input',
        placeholder: 'Uma frase sua (opcional)'
      });
      const save = h('button', { class: 'ytk-btn ytk-btn-sm', type: 'button', disabled: true, onclick: () => saveDraft() }, 'Guardar');
      input.addEventListener('input', () => {
        const has = !!input.value.trim();
        if (has && end.t === null) end.t = opts.time();
        if (!has) end.t = null;
        save.disabled = !has;
        if (has) status.textContent = '';
        drawCount();
      });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          saveDraft();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          input.blur();
        }
      });
      for (const k of ['keyup', 'keypress']) input.addEventListener(k, (e) => e.stopPropagation());
      input.addEventListener('focus', drawCount);
      input.addEventListener('blur', () => setTimeout(drawCount, 0));

      function more() {
        if (complete) {
          return h('div', { class: 'ytk-fim-actions' },
            h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: () => leave(() => app.goHome('ytk-pick-focus', ctx.m.id)) }, 'Escolher o próximo'),
            h('button', { class: 'ytk-btn ytk-btn-sm', type: 'button', onclick: () => leave(() => app.goHome('ytk-open-module', ctx.m.id)) }, 'Ver o módulo'));
        }
        // última da lista com aulas puladas: oferece a primeira que ficou
        if (last && next) {
          return h('div', { class: 'ytk-fim-actions' },
            h('button', { class: 'ytk-btn ytk-btn-sm', type: 'button', onclick: () => app.openLesson(ctx.m.id, next.videoId) }, icon('play'), `Ver a que ficou: ${next.title || 'aula'}`));
        }
        return null;
      }

      end.input = input;
      end.status = status;
      end.saveBtn = save;
      end.count = h('div');
      end.el = h('section', { class: 'ytk-fim' + (complete ? ' is-complete' : ''), 'aria-label': 'Fim da aula' },
        h('div', { class: 'ytk-fim-head' }, head),
        h('button', { class: 'ytk-btn ytk-btn-ghost ytk-icon-btn ytk-fim-close', type: 'button', title: 'Fechar', 'aria-label': 'Fechar', onclick: () => saveDraft().then((ok) => ok && clearEnd()) }, icon('close')),
        h('label', { class: 'ytk-label', for: 'ytk-fim-input' }, 'O que você leva desta aula?'),
        h('div', { class: 'ytk-fim-row' }, input, save),
        status,
        h('div', { class: 'ytk-fim-more' }, more()),
        end.count
      );
      return end.el;
    }

    async function leave(fn) {
      if (await saveDraft()) fn(); // não gravou: o cartão fica, com o texto e o aviso
    }

    // Guarda a frase como uma anotação comum da aula (entra na aba Anotações e na revisão).
    // Devolve true se não sobrou nada por guardar; false se a gravação falhou (o texto volta ao campo).
    // `leaving`: a página está fechando.
    function saveDraft(leaving = false) {
      if (!end.input || !end.input.value.trim()) return Promise.resolve(true);
      const { vid, input, status, saveBtn } = end;
      const text = input.value.trim();
      const t = Math.max(0, Math.floor(end.t || 0));
      // cada envio tem o seu id; só a nova tentativa da mesma frase repete (não duplica se a primeira chegou)
      const id = end.retry && end.retry.text === text ? end.retry.id : S.uid();
      end.retry = null;
      input.value = '';
      end.t = null;
      saveBtn.disabled = true;
      return app.addNote(vid, { id, t, text }, leaving).then(() => {
        status.textContent = `Anotado em ${S.formatTime(t)}. Volta amanhã na aba Revisar.`;
        input.placeholder = 'Mais alguma coisa?';
        if (end.left && end.left < 5) end.left = 5; // dá tempo de ler antes de trocar de aula
        if (document.activeElement === input) input.blur();
        drawCount();
        return true;
      }).catch(() => {
        if (end.input !== input) { // o cartão saiu da tela nesse meio-tempo
          app.dropSending(id);
          app.keepDraft(vid, t, text);
          return false;
        }
        end.retry = { id, text };
        if (!leaving) app.dropSending(id); // página fechando: fica guardada para a próxima carga
        input.value = input.value.trim() ? text + ' ' + input.value : text;
        end.t = t;
        saveBtn.disabled = false;
        status.textContent = 'Não consegui guardar. Tente de novo.';
        return false;
      });
    }

    const paused = () => !!(end.input && (end.input.value.trim() || document.activeElement === end.input)) || app.typing();

    function drawCount() {
      if (!end.timer || !end.count) return;
      const label = end.count.querySelector('.ytk-autonext-label');
      if (label) label.textContent = paused() ? 'Contagem em pausa' : `Próxima aula em ${end.left}s`;
    }

    // Contagem de 8 s para a próxima aula. Para enquanto você escreve e segue quando você guarda ou sai do campo.
    function startCount(ctx, next, onCancel) {
      stopCount();
      // módulo que acabou de ser concluído: o próximo passo é seu, sem contagem
      if (!end.el || end.first) return;
      end.left = 8;
      const go = () => app.openLesson(ctx.m.id, next.videoId);
      setKids(end.count, h('div', { class: 'ytk-autonext' },
        h('div', { class: 'ytk-autonext-text' }, h('span', { class: 'ytk-autonext-label' }), h('small', null, next.title || 'Próxima aula')),
        h('div', { class: 'ytk-inline' },
          h('button', { class: 'ytk-btn ytk-btn-ghost ytk-btn-sm', type: 'button', onclick: onCancel }, 'Cancelar'),
          h('button', { class: 'ytk-btn ytk-btn-accent ytk-btn-sm', type: 'button', onclick: go }, 'Ir agora')
        )
      ));
      end.timer = setInterval(() => {
        if (!paused()) end.left--;
        if (end.left <= 0) {
          stopCount();
          go();
          return;
        }
        drawCount();
      }, 1000);
      drawCount();
    }

    function stopCount() {
      clearInterval(end.timer);
      end.timer = null;
      end.left = 0;
      if (end.count) end.count.replaceChildren();
    }

    function clearEnd() {
      stopCount();
      const text = end.input ? end.input.value.trim() : '';
      if (end.retry) app.dropSending(end.retry.id); // daqui em diante é um rascunho comum
      if (text) app.keepDraft(end.vid, Math.max(0, Math.floor(end.t || 0)), text); // o que foi escrito nunca some com o cartão
      if (end.el) end.el.remove();
      Object.assign(end, { vid: null, el: null, input: null, t: null, retry: null, first: false, count: null, status: null, saveBtn: null });
    }

    return {
      ring, pressable, whyLine, whyToday, focusToggle, renderFocus, focusButton, renderModuleDone, renderWins,
      renderSearch, onSearchKey, packsButton, openPacks, renderWelcome, openPick,
      end, showEnd, clearEnd, startCount, stopCount, saveDraft
    };
  }

  return { create, ring, pressable };
})();

// Teste da motivação na página de teste (tests/harness), num Chromium separado com perfil temporário: instalação
// nova sem trilhas (como a extensão vem) e com trilhas na pasta, quem já usa com 36 módulos (foco, motivo, um aviso por vez, biblioteca, busca, teclado,
// conquistas), painel vazio e o fim de aula na página do vídeo.
// Uso: npm run e2e:motiva (SHOT=arquivo.png salva fotos)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, mouse, key, send, viewport, toasts, moduleLessons }) => {
  const get = (k) => ev(`JSON.parse(localStorage.getItem(${JSON.stringify('ytk-mock:' + k)}) || 'null')`);
  const set = (k, v) => ev(`localStorage.setItem(${JSON.stringify('ytk-mock:' + k)}, ${JSON.stringify(JSON.stringify(v))}); true`);
  const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const texts = (sel) => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((x) => x.textContent)`);
  const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const click = (label, scope = '.ytk') => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
  const type = async (sel, value) => (await until(`!!document.querySelector(${JSON.stringify(sel)})`)) && ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const enter = () => key('Enter', 'Enter', { keyCode: 13, text: '\r' });
  const esc = () => key('Escape', 'Escape', { keyCode: 27 });
  const slash = () => key('/', 'Slash', { keyCode: 191, text: '/' });
  const noNull = () => ev(`!/\\bnull\\b|undefined|NaN/.test(document.querySelector('.ytk-home').textContent)`);
  const notices = () => ev(`document.querySelectorAll('.ytk-milestone, .ytk-week, .ytk-backup-bar, .ytk-feito, .ytk-foco-invite, .ytk-plan-invite').length`);
  // espera a condição (o painel redesenha sozinho quando o storage muda)
  const until = async (expr, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await ev(expr)) return true;
    return false;
  };
  const photo = (name) => (SHOT ? shot(SHOT.replace('.png', `-${name}.png`)) : null);

  // textos abaixo de 4,5:1 (3:1 nos grandes), nos dois temas; vazio = tudo legível
  const lowContrast = (scope) => ev(`(() => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const lum = (c) => [0.2126, 0.7152, 0.0722].reduce((a, k, i) => { const v = c[i] / 255; return a + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
    const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
    const back = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) stack.push(rgba(getComputedStyle(e).backgroundColor)); return stack.reverse().reduce((b, x) => over(x, b), [255, 255, 255]); };
    const root = document.documentElement;
    const was = root.hasAttribute('dark');
    const bg = document.body.style.background;
    const noAnim = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '*{transition:none!important}' }));
    const bad = [];
    for (const dark of [true, false]) {
      root.toggleAttribute('dark', dark);
      document.body.style.background = dark ? '#0f0f0f' : '#fff';
      for (const el of document.querySelectorAll(${JSON.stringify(scope)} + ' *')) {
        if (!el.checkVisibility() || el.closest(':disabled, svg') || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
        const s = getComputedStyle(el);
        const b = back(el);
        const f = over(rgba(s.color), b);
        const [x, y] = [lum(f), lum(b)].sort((p, q) => q - p);
        const size = parseFloat(s.fontSize);
        const need = size >= 24 || (size >= 18.6 && s.fontWeight >= 700) ? 3 : 4.5;
        const r = (x + 0.05) / (y + 0.05);
        if (r < need) bad.push((dark ? 'escuro ' : 'claro ') + r.toFixed(2) + ' ' + el.textContent.trim().slice(0, 40));
      }
    }
    noAnim.remove();
    root.toggleAttribute('dark', was);
    document.body.style.background = bg;
    return bad; })()`);
  const focused = () => ev(`document.activeElement ? document.activeElement.textContent.trim() : ''`);
  const fits = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);

  // ===================== 0. instalação nova sem trilhas (como a extensão vem) =====================
  await go('/?novo=1&reset=1&pacotes=0', 3000);
  check('sem trilhas: recepção com a coruja e a marca', [await until(`document.querySelector('.ytk-ola .ytk-btn-accent:not(:disabled)')?.textContent === 'Vamos lá'`), await has('.ytk-ola svg.ytk-owl'), await has('.ytk-ola .ytk-wordmark[aria-label="Focoruja"]'), await text('.ytk-ola h1'), await text('.ytk-ola-steps')],
    [true, true, true, 'Estude pelo YouTube sem se perder no YouTube.', 'Passo 1 de 3']);
  check('sem trilhas: a coruja tem tamanho de coruja', await ev(`document.querySelector('.ytk-ola-owl').getBoundingClientRect().width > 150`), true);
  check('sem trilhas: legível nos dois temas', await lowContrast('.ytk-ola'), []);
  await photo('ola');
  await click('Vamos lá');
  await sleep(200);
  check('sem trilhas: a meta, com o foco do teclado no título', [await text('.ytk-ola h1'), await focused(), await text('.ytk-ola-note')], ['Quanto tempo por dia?', 'Quanto tempo por dia?', 'Dá 1 h 45 min por semana.']);
  await ev(`document.querySelector('.ytk-ola-goals input[value="20"]').click(); true`);
  check('sem trilhas: a conta da semana acompanha', await text('.ytk-ola-note'), 'Dá 2 h 20 min por semana.');
  check('meta legível nos dois temas', await lowContrast('.ytk-ola'), []);
  await click('Continuar');
  await sleep(200);
  check('sem trilhas: o primeiro módulo', [await text('.ytk-ola h1'), await texts('.ytk-ola button')], ['Bora montar seu primeiro módulo?', ['Criar meu primeiro módulo', 'Quero olhar antes', 'Voltar']]);
  check('sem trilhas: nada gravado antes de terminar', [await get('packChoice'), await get('settings')], [null, null]);
  await click('Criar meu primeiro módulo');
  check('sem trilhas: abre o editor de módulo novo', [await until(`!!document.querySelector('.ytk-editor[open]')`), await text('#ytk-ed-heading')], [true, 'Novo módulo']);
  check('sem trilhas: escolha e meta guardadas', [(await get('packChoice')).tracks, (await get('packChoice')).pending === undefined, (await get('settings')).dailyGoal], [[], true, 20]);
  check('sem trilhas: o painel já espera atrás do editor', [await has('.ytk-ola'), await has('.ytk-empty')], [false, true]);
  await esc();
  await sleep(300);
  check('sem trilhas: botão "Trilhas prontas" escondido', await ev(`[...document.querySelectorAll('.ytk-packs-btn')].every((b) => !b.checkVisibility())`), true);
  await ev(`document.querySelector('.ytk-packs-btn').click(); true`);
  await until(`!!document.querySelector('.ytk-packs-none')`);
  check('trilhas prontas sem trilhas: explica e oferece criar', [/vem sem trilhas prontas/.test(await text('.ytk-packs-none')), await focused()], [true, 'Criar módulo']);
  check('trilhas prontas sem trilhas: legível', await lowContrast('.ytk-packs-none'), []);
  await enter();
  check('trilhas prontas sem trilhas: criar abre o editor', [await until(`!!document.querySelector('.ytk-editor[open]')`), await has('.ytk-packs')], [true, false]);
  await esc();

  // "Quero olhar antes" e "Pular"
  await go('/?novo=1&reset=1', 3000);
  await until(`!!document.querySelector('.ytk-ola .ytk-btn-accent:not(:disabled)')`);
  await click('Vamos lá');
  await ev(`document.querySelector('.ytk-ola-goals input[value="0"]').click(); true`);
  await click('Continuar');
  await click('Quero olhar antes');
  check('olhar antes: painel vazio, sem editor, meta respeitada', [await until(`!!document.querySelector('.ytk-empty')`), await has('.ytk-editor'), (await get('settings')).dailyGoal, (await get('packChoice')).tracks], [true, false, 0, []]);
  await go('/?novo=1', 3000);
  check('olhar antes: as boas-vindas não voltam', await has('.ytk-ola'), false);
  await go('/?novo=1&reset=1', 3000);
  await click('Pular');
  check('pular: entra direto e deixa a meta padrão', [await until(`!!document.querySelector('.ytk-empty')`), await get('settings'), (await get('packChoice')).tracks], [true, null, []]);

  // service worker fora do ar, com erro ou mudo: ninguém fica preso na entrada
  await ev(`localStorage.setItem('ytk-mock-no-packs', '1'); true`);
  await go('/?novo=1&reset=1', 3000);
  check('fora do ar: segue sem trilhas', await until(`document.querySelector('.ytk-ola .ytk-btn-accent:not(:disabled)')?.textContent === 'Vamos lá'`), true);
  await ev(`chrome.runtime.sendMessage = () => new Promise(() => {}); true`); // agora nem responde
  await click('Vamos lá');
  await click('Continuar');
  await click('Quero olhar antes');
  await sleep(200);
  check('mudo: avisa que está preparando', await text('.ytk-ola .ytk-btn-accent'), 'Preparando…');
  check('mudo: guarda daqui mesmo e abre o painel', [await until(`!!document.querySelector('.ytk-empty')`, 9000), (await get('packChoice')).tracks, (await get('settings')).dailyGoal], [true, [], 15]);
  await ev(`localStorage.removeItem('ytk-mock-no-packs'); true`);

  // um backup restaurado em outra aba enquanto as boas-vindas estão abertas: vale o que foi restaurado
  await go('/?novo=1&reset=1', 3000);
  await until(`!!document.querySelector('.ytk-ola .ytk-btn-accent:not(:disabled)')`);
  await click('Vamos lá');
  await click('Continuar');
  await ev(`(() => { const s = (k, v) => localStorage.setItem('ytk-mock:' + k, JSON.stringify(v)); s('modules', [{ id: 'v', title: 'Velho', lessons: [{ id: 'a', videoId: 'AAAAAAAAAA1', title: 'x' }] }]); s('packState', { v: 'h' }); s('settings', { dailyGoal: 45 }); return true; })()`);
  await click('Quero olhar antes');
  check('restaurou em outra aba: nada muda', [await until(`!!document.querySelector('.ytk-home') && !document.querySelector('.ytk-ola')`), await get('packChoice'), (await get('settings')).dailyGoal, ((await get('motiva')) || {}).focusSkip || 0], [true, null, 45, 0]);

  // a gravação falha: avisa na tela de agora (o painel se redesenhou no meio) e a nova tentativa vale
  await go('/?novo=1&reset=1', 3000);
  await until(`!!document.querySelector('.ytk-ola .ytk-btn-accent:not(:disabled)')`);
  await click('Vamos lá');
  await click('Continuar');
  await ev(`window.__set = chrome.storage.local.set; window.__send = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = () => new Promise((_, no) => setTimeout(() => no(new Error('x')), 1500));
    chrome.storage.local.set = (o) => (o.packChoice ? Promise.reject(new Error('cheio')) : window.__set(o)); true`);
  await click('Quero olhar antes');
  check('falhou: avisa, e o botão volta com o foco', [await until(`!!document.querySelector('.ytk-ola-error')`), await focused(), await ev(`document.querySelector('.ytk-ola .ytk-btn-accent').disabled`)], [true, 'Criar meu primeiro módulo', false]);
  await ev(`chrome.storage.local.set = window.__set; chrome.runtime.sendMessage = window.__send; true`);
  await click('Quero olhar antes');
  check('falhou: a nova tentativa entra', await until(`!!document.querySelector('.ytk-empty')`), true);

  // tela estreita
  await viewport(400, 860);
  await go('/?novo=1&reset=1', 3000);
  await until(`!!document.querySelector('.ytk-ola .ytk-btn-accent:not(:disabled)')`);
  const narrow = [await fits()];
  for (const b of ['Vamos lá', 'Continuar']) {
    await click(b);
    await sleep(200);
    narrow.push(await fits());
  }
  check('400 px: os três passos cabem', narrow, [true, true, true]);
  await viewport(null);

  // ===================== 1. instalação nova, com trilhas na pasta =====================
  await go('/?novo=1&reset=1&pacotes=1', 3000);
  check('novo: boas-vindas no lugar do painel', [await until(`!!document.querySelector('.ytk-ola-track')`, 15000), await has('.ytk-today'), await text('.ytk-ola h1')], [true, false, 'O que você quer estudar?']);
  const tracks = await texts('.ytk-ola-track b');
  check('novo: as 7 trilhas prontas', [tracks.length, tracks.includes('Programação')], [7, true]);
  check('novo: trilhas legíveis nos dois temas', await lowContrast('.ytk-ola'), []);
  check('novo: nomes dos módulos sem repetição', (await texts('.ytk-ola-track small')).some((x) => /^(.+), \1(,| e mais|$)/.test(x)), false);
  check('novo: Continuar espera uma escolha', await ev(`document.querySelector('.ytk-ola .ytk-btn-accent').disabled`), true);
  await photo('boas-vindas');
  await ev(`[...document.querySelectorAll('.ytk-ola-track')].filter((x) => ['Programação', 'Aprender a aprender'].includes(x.querySelector('b').textContent)).forEach((x) => x.querySelector('input').click()); true`);
  await click('Continuar', '.ytk-ola');
  await sleep(300);
  check('novo: escolha do foco só com as trilhas marcadas', [await text('.ytk-ola h1'), (await texts('.ytk-ola .ytk-pick-row b')).length], ['Por onde você quer começar?', 7]);
  check('novo: um módulo já vem sugerido', await text('.ytk-ola .ytk-plan-count'), '1 de 3 escolhidos');
  await click('Continuar', '.ytk-ola');
  await sleep(300);
  await ev(`document.querySelector('.ytk-ola-goals input[value="20"]').click(); true`);
  check('novo: nada gravado antes de terminar', await get('modules'), null);
  await click('Ver minha primeira aula', '.ytk-ola');
  check('novo: painel pronto', await until(`!!document.querySelector('.ytk-foco-card')`), true);
  await sleep(500);
  check('novo: só entram as trilhas escolhidas', [...new Set((await get('modules')).map((m) => m.track))].sort(), ['Aprender a aprender', 'Programação']);
  check('novo: escolha guardada', (await get('packChoice')).tracks.sort(), ['Aprender a aprender', 'Programação']);
  check('novo: meta escolhida', (await get('settings')).dailyGoal, 20);
  check('novo: a primeira aula é do foco', [await text('.ytk-today .ytk-eyebrow'), await text('.ytk-today .ytk-next-meta')], ['Comece por aqui', await text('.ytk-foco-title button')]);
  check('novo: nenhum aviso nem convite na chegada', await notices(), 0);
  check('novo: sem um ano de zeros, só a primeira conquista', [await has('.ytk-activity-sum'), await text('.ytk-wins-text b')], [false, 'Próxima conquista: Primeira aula']);
  check('novo: textos sem falha', await noNull(), true);
  await photo('novo');
  await go('/', 3000);
  check('novo: as boas-vindas não voltam', [await has('.ytk-ola'), (await get('modules')).length], [false, 7]);

  // adicionar outra trilha depois
  check('trilhas prontas: o botão aparece quando há trilhas', await until(`!!document.querySelector('.ytk-packs-btn')?.checkVisibility()`), true);
  await click('Trilhas prontas');
  await until(`document.querySelectorAll('.ytk-pack').length === 7`);
  check('trilhas prontas: o que já está e o que falta', [(await texts('.ytk-pack-have')).length, (await texts('.ytk-pack button')).length], [2, 5]);
  await ev(`document.querySelector('.ytk-pack button[aria-label="Adicionar Dinheiro e economia"]').click(); true`);
  await until(`document.querySelectorAll('.ytk-pack-have').length === 3`);
  check('trilhas prontas: entrou só a pedida', [...new Set((await get('modules')).map((m) => m.track))].length, 3);
  await esc();
  await sleep(200);
  check('trilhas prontas: Esc fecha', await has('.ytk-packs'), false);

  // ===================== 2. painel vazio =====================
  await go('/?novo=1&reset=1', 3000);
  await until(`!!document.querySelector('.ytk-ola-track')`);
  await click('Começar sem trilhas');
  check('vazio: convite para criar', await until(`!!document.querySelector('.ytk-empty')`), true);
  check('vazio: sem bloco Hoje, avisos ou zeros', [await has('.ytk-today'), await notices(), await has('.ytk-activity'), await text('.ytk-empty h3')], [false, 0, false, 'Monte seu primeiro módulo']);
  check('vazio: textos sem falha', await noNull(), true);
  await photo('vazio');
  await go('/?novo=1', 3000);
  check('vazio: as boas-vindas não voltam', [await has('.ytk-ola'), await has('.ytk-empty')], [false, true]);

  // ===================== 3. quem já usa, com 36 módulos =====================
  await go('/?seed=pack&reset=1&backup=old&days=1', 4500);
  const before = await get('modules');
  check('antigo: 36 módulos, sem boas-vindas', [before.length, await has('.ytk-ola')], [36, false]);
  check('antigo: um aviso por vez', await notices(), 1);
  check('antigo: calendário recolhido', await has('.ytk-heat'), false);
  check('antigo: conquistas já feitas sem comemoração', [await has('.ytk-wins-line.is-fresh'), Object.values((await get('motiva')).wins).every((w) => w.at === 0)], [false, true]);
  check('antigo: biblioteca inteira, recolhida por trilha', [(await texts('.ytk-track-toggle')).length, await has('.ytk-lib .ytk-card[data-id]')], [7, false]);
  check('antigo: a biblioteca começa antes da segunda tela', await ev(`document.querySelector('.ytk-lib').getBoundingClientRect().top + scrollY < 900`), true);
  check('antigo: página curta', await ev(`document.documentElement.scrollHeight < 1700`), true);

  // convite do foco: aparece na sua vez, e "Agora não" vale para sempre
  await ev(`localStorage.removeItem('ytk-mock:backupInfo'); true`);
  await go('/', 3500);
  if (await has('.ytk-week')) { // de segunda a quarta, o resumo da semana vem antes
    await click('Fechar', '.ytk-week');
    await go('/', 3500);
  }
  check('convite do foco com o que já começou', [await notices(), await text('.ytk-foco-invite h2'), await texts('.ytk-foco-sugg b')], [1, 'Escolha seu foco', [before[0].title]]);
  check('convite: a coruja olha, e tudo é legível', [await has('.ytk-foco-invite .ytk-owl-volta'), await lowContrast('.ytk-foco-invite')], [true, []]);
  await photo('convite');
  await click('Agora não', '.ytk-foco-invite');
  await sleep(800);
  await go('/', 3500);
  check('Agora não: o convite não volta', await has('.ytk-foco-invite'), false);

  // escolher pelo botão da biblioteca: até 3
  await click('Escolher foco');
  await until(`!!document.querySelector('.ytk-foco-pick')`);
  await type('.ytk-pick-filter', 'python');
  check('filtro da escolha', await ev(`[...document.querySelectorAll('.ytk-pick-row')].filter((x) => !x.hidden && !x.closest('fieldset').hidden).length`), 1);
  await ev(`document.querySelector('.ytk-pick-row:not([hidden]) input').click(); true`);
  await type('.ytk-pick-filter', '');
  await ev(`[...document.querySelectorAll('.ytk-pick-row')].find((x) => /Git e GitHub/.test(x.textContent)).querySelector('input').click(); true`);
  check('no máximo 3', [await text('.ytk-plan-count'), await ev(`[...document.querySelectorAll('.ytk-pick-row input')].filter((i) => !i.checked).every((i) => i.disabled)`)], ['3 de 3 escolhidos', true]);
  await click('Salvar foco');
  await until(`document.querySelectorAll('.ytk-foco-card').length === 3`);
  const focus = (await get('motiva')).focus;
  check('foco: 3 cartões logo abaixo do bloco Hoje', [focus.length, await ev(`document.querySelector('.ytk-today').nextElementSibling.classList.contains('ytk-foco')`)], [3, true]);
  check('foco: progresso, próxima aula com duração e botão', [
    await text('.ytk-foco-card .ytk-foco-title p'),
    /^Próxima aula · (faltam )?\d+ (min|h)/.test(await text('.ytk-foco-card .ytk-foco-label')),
    await texts('.ytk-foco-go')
  ], [`1 de ${before[0].lessons.length} aulas`, true, ['Continuar', 'Começar', 'Começar']]);
  check('foco: nenhum módulo saiu da biblioteca', (await get('modules')).map((m) => m.id), before.map((m) => m.id));
  check('foco: coruja no título, e tudo é legível', [await has('.ytk-foco-bar-head .ytk-owl-foco'), await lowContrast('.ytk-foco')], [true, []]);
  await photo('foco');

  // foco só em módulos novos: a próxima aula do bloco Hoje sai deles
  await ev(`document.activeElement.blur(); YTK.updateMotiva((m) => YTK.setFocusModules(m, ['ex-python'])).then(() => true)`);
  await until(`document.querySelectorAll('.ytk-foco-card').length === 1`);
  const python = before.find((m) => m.id === 'ex-python');
  check('bloco Hoje segue o foco', [await text('.ytk-today .ytk-eyebrow'), await text('.ytk-today .ytk-next-meta')], ['Próxima aula', python.title]);
  await click('Montar o plano') || await click('Montar o plano de hoje');
  await sleep(500);
  check('plano: o foco vem primeiro', (await text('.ytk-plan-option')).includes(python.title), true);
  await click('Cancelar', '.ytk-plan');

  // motivo: opcional, Enter salva; aparece no bloco Hoje só em dia parado
  await mouse('.ytk-foco-card .ytk-why-btn');
  await sleep(200);
  await type('.ytk-why-input', 'Quero automatizar o trabalho chato');
  await enter();
  await sleep(500);
  check('motivo: Enter fecha o campo', await has('.ytk-why-input'), false);
  check('motivo salvo e mostrado', [(await get('motiva')).why['ex-python'], (await text('.ytk-foco-card .ytk-why-btn span'))], ['Quero automatizar o trabalho chato', 'Quero automatizar o trabalho chato']);
  await go('/', 3000);
  check('motivo: em dia de estudo, só no cartão', await has('.ytk-next-why'), false);
  await set('stats', { days: { '2020-01-01': 900 } });
  await go('/', 3000);
  check('motivo: em dia parado, no bloco Hoje', await text('.ytk-next-why q'), 'Quero automatizar o trabalho chato');

  // ---------- biblioteca, teclado e arrastar ----------
  const openTrack = (name) => ev(`(() => { const b = [...document.querySelectorAll('.ytk-track-toggle')].find((x) => x.textContent.includes(${JSON.stringify(name)})); b.focus(); return b.getAttribute('aria-expanded'); })()`);
  check('trilha fechada', await openTrack('Programação'), 'false');
  await enter();
  await sleep(700);
  check('Enter abre a trilha e o foco fica nela', [await ev(`document.activeElement.getAttribute('aria-expanded')`), await has('.ytk-lib .ytk-card[data-id="ex-python"] .ytk-card-focus')], ['true', true]);
  const cardIds = () => ev(`[...document.querySelectorAll('.ytk-lib .ytk-card[data-id]')].map((c) => c.dataset.id)`);
  const [c1, c2] = await cardIds();
  await ev(`(() => {
    const [a, b] = document.querySelectorAll('.ytk-lib .ytk-card[data-id]');
    const dt = new DataTransfer();
    const r = b.getBoundingClientRect();
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.right - 5, clientY: r.top + 20 }));
    fire(a, 'dragstart'); fire(b, 'dragover'); fire(b, 'drop'); fire(a, 'dragend');
    return true; })()`);
  await sleep(1000);
  check('arrastar um cartão muda a ordem', (await cardIds()).slice(0, 2), [c2, c1]);
  await go('/', 3000);
  check('a trilha continua aberta na próxima visita', (await cardIds()).length > 0, true);
  // um Tab a partir do botão de renomear chega ao primeiro cartão, com o foco à vista
  await ev(`[...document.querySelectorAll('.ytk-track-toggle')].find((x) => x.getAttribute('aria-expanded') === 'true').focus(); true`);
  for (let i = 0; i < 3 && !(await ev(`document.activeElement.matches('.ytk-card')`)); i++) await key('Tab', 'Tab', { keyCode: 9 });
  check('Tab chega ao cartão, com o foco visível', await ev(`[document.activeElement.matches('.ytk-card[role="link"]'), getComputedStyle(document.activeElement).outlineStyle]`), [true, 'solid']);
  const opened = await ev(`document.activeElement.querySelector('h3').textContent`);
  await enter();
  await sleep(700);
  check('Enter abre o módulo', [await text('.ytk-home h1'), await has('.ytk-lesson-link')], [opened, true]);
  await ev(`document.querySelector('.ytk-lesson-link').focus(); true`);
  const href = await ev(`document.activeElement.getAttribute('href')`);
  await enter();
  await sleep(2500);
  check('Enter na aula abre o vídeo', await ev(`location.pathname + location.search`).then((x) => x.startsWith(href)), true);

  // ---------- busca ----------
  // em outra página, "/" é do YouTube
  await ev(`window.__slash = 0; document.addEventListener('keydown', (e) => { if (e.key === '/' && !e.defaultPrevented) window.__slash++; }); document.activeElement.blur(); true`);
  await slash();
  check('"/" na página do vídeo continua do YouTube', await ev(`window.__slash`), 1);
  await go('/', 3000);
  await slash();
  check('"/" no painel leva à busca, sem digitar a barra', await ev(`[document.activeElement === document.querySelector('.ytk-search input'), document.activeElement.value]`), [true, '']);
  const took = await ev(`(() => { const i = document.querySelector('.ytk-search input'); const t = performance.now(); i.value = 'logica de prog'; i.dispatchEvent(new Event('input')); return performance.now() - t; })()`);
  check('busca sem acento acha o módulo', await text('.ytk-search-row .ytk-search-title'), 'Lógica de programação');
  check('busca com 707 aulas responde na hora', took < 100, true);
  await photo('busca');
  await type('.ytk-search input', 'aula 3 de ciencias, parte 2');
  check('busca acha pela tradução', (await texts('.ytk-search-row .ytk-tr')).some((x) => /Aula 3 de Ciências, parte 2/.test(x)), true);
  await type('.ytk-search input', 'zzzz');
  check('busca sem resultado explica', await text('.ytk-search-none'), 'Nada com “zzzz” nos seus módulos.');
  await esc();
  await type('.ytk-search input', 'git e github');
  await enter();
  await sleep(700);
  check('Enter abre o primeiro resultado', await text('.ytk-home h1'), 'Git e GitHub');

  // ===================== 4. fim de aula =====================
  const lessons = await moduleLessons('ex-aprender');
  const finish = async () => {
    // máquina lenta: espera o painel da aula e o player antes de pular para o fim
    await until(`!!document.querySelector('#secondary .ytk-watch-nav') && document.querySelector('#movie_player video').readyState >= 3`, 15000);
    await sleep(600);
    await ev(`(() => { const v = document.querySelector('#movie_player video'); v.currentTime = v.duration - 0.6; v.play(); return true; })()`);
  };
  await set('p:' + lessons[1], { t: 0, d: 0, done: false });
  await go('/watch?v=' + lessons[1], 4500);
  check('enquanto assiste, nenhum cartão', await has('.ytk-fim'), false);
  await finish();
  if (!(await until(`!!document.querySelector('.ytk-autonext')`, 8000))) {
    console.log('estado do player: ' + await ev(`JSON.stringify([...document.querySelectorAll('video')].map((v) => [v.currentTime, v.duration, v.paused, v.ended, v.readyState]))`), await get('p:' + lessons[1]));
  }
  check('fim: cartão com o avanço real', [await until(`!!document.querySelector('.ytk-autonext')`), await text('.ytk-fim-head b'), /^2 feitas no módulo\. Faltam 11 aulas, .+ de vídeo\.$/.test(await text('.ytk-fim-head span'))], [true, 'Aula 2 de 13 concluída', true]);
  check('fim: fica no painel da aula, fora do player, sem roubar o foco', await ev(`[!!document.querySelector('.ytk-fim').closest('#secondary'), !!document.querySelector('#movie_player .ytk-fim'), document.activeElement === document.body]`), [true, false, true]);
  check('fim: a coruja comemora com você, sem confete', [await has('.ytk-fim .ytk-owl-festa'), await has('.ytk-fim .ytk-party')], [true, false]);
  check('fim: legível nos dois temas', await lowContrast('.ytk-fim'), []);
  await photo('fim');
  await type('#ytk-fim-input', 'Testar a memória vale mais que reler');
  await sleep(300);
  const paused = await text('.ytk-autonext-label');
  await sleep(9500); // mais que os 8 s da contagem
  check('digitar pausa a contagem', [paused, await text('.ytk-autonext-label'), await ev(`new URLSearchParams(location.search).get('v')`)], ['Contagem em pausa', 'Contagem em pausa', lessons[1]]);
  await enter();
  await sleep(500);
  const note = (await get('n:' + lessons[1])).items.at(-1);
  check('frase vira anotação normal no minuto da aula', [note.text, note.t >= 110 && note.t <= 120], ['Testar a memória vale mais que reler', true]);
  check('aparece nas anotações da aula', (await text('.ytk-fim-saved')).startsWith('Anotado em 1:5') && (await ev(`document.querySelector('#secondary').textContent.split('Testar a memória').length`)) === 2, true);
  check('guardada: a contagem segue e abre a próxima', await until(`new URLSearchParams(location.search).get('v') === ${JSON.stringify(lessons[2])}`, 12000), true);
  await sleep(1500);
  check('na próxima aula o cartão sai', await has('.ytk-fim'), false);

  // módulo fechado por uma aula do meio: nem o segundo aviso (fim do vídeo) puxa a próxima sozinho
  const allBut = (open) => ev(`(() => { for (const v of ${JSON.stringify(lessons)}) localStorage.setItem('ytk-mock:p:' + v, JSON.stringify(v === ${JSON.stringify(open)} ? { t: 0, d: 0, done: false } : { t: 600, d: 600, done: true, doneAt: Date.now() - 2 * 86400000, at: Date.now() - 1000 })); return true; })()`);
  await allBut(lessons[3]);
  await go('/watch?v=' + lessons[3], 4500);
  await finish();
  await until(`!!document.querySelector('.ytk-fim.is-complete')`);
  await sleep(2500);
  await finish();
  await sleep(2500);
  check('fechado no meio da lista: sem contagem', [(await get('motiva')).done.includes('ex-aprender'), await has('.ytk-fim.is-complete'), await has('.ytk-autonext')], [true, true, false]);
  const mo = await get('motiva');
  await set('motiva', { ...mo, done: mo.done.filter((x) => x !== 'ex-aprender') });

  // módulo concluído: comemora uma vez e não avança sozinho
  await ev(`(() => { for (const v of ${JSON.stringify(lessons.slice(0, -1))}) localStorage.setItem('ytk-mock:p:' + v, JSON.stringify({ t: 600, d: 600, done: true, doneAt: Date.now() - 2 * 86400000, at: Date.now() - 1000 })); return true; })()`);
  await set('p:' + lessons.at(-1), { t: 0, d: 0, done: false });
  await go('/watch?v=' + lessons.at(-1), 4500);
  await finish();
  check('módulo concluído no cartão', [await until(`!!document.querySelector('.ytk-fim.is-complete')`), await text('.ytk-fim-head b'), await has('.ytk-autonext')], [true, 'Módulo fechado. Mandou bem!', false]);
  check('módulo concluído: festa com confete', await has('.ytk-fim .ytk-party.is-cheer i'), true);
  check('módulo concluído: legível nos dois temas', await lowContrast('.ytk-fim'), []);
  await photo('modulo-concluido');
  await sleep(2500);
  // o fim do vídeo avisa de novo depois da comemoração gravada: o cartão não encolhe nem festeja outra vez
  await ev(`(() => { const v = document.querySelector('#movie_player video'); window.__owl = document.querySelector('.ytk-party-owl').getBoundingClientRect().width; v.currentTime = v.duration - 0.6; v.play(); return true; })()`);
  await sleep(2500);
  check('módulo concluído: o segundo aviso não repete a festa', await ev(`[document.querySelector('.ytk-fim-owl').getBoundingClientRect().width === window.__owl, !!document.querySelector('.ytk-fim .is-cheer'), !!document.querySelector('.ytk-autonext')]`), [true, false, false]);
  check('comemoração registrada', (await get('motiva')).done.includes('ex-aprender'), true);
  await click('Escolher o próximo');
  check('"Escolher o próximo" abre a escolha do foco', await until(`!!document.querySelector('.ytk-foco-pick')`), true);
  await click('Cancelar');
  await sleep(500);
  check('o painel não comemora de novo', await has('.ytk-feito'), false);
  check('conquista nova: a coruja no lugar da medalha', [await has('.ytk-wins-line.is-fresh .ytk-owl-festa'), await lowContrast('.ytk-activity')], [true, []]);
  check('conquista nova: a maior das que vieram', await text('.ytk-wins-line.is-fresh b'), 'Nova conquista: Módulo completo');
  await click(await text('.ytk-wins-line button'));
  await sleep(500);
  check('lista de conquistas', [(await texts('.ytk-wins-grid li')).length, await ev(`[...document.querySelectorAll('.ytk-wins-grid li')].find((x) => /Módulo completo/.test(x.textContent)).classList.contains('is-on')`)], [12, true]);

  // concluir pela lista de aulas: a comemoração sai no painel, uma vez, e vence os outros avisos
  const git = await moduleLessons('ex-git');
  if (git) {
    await ev(`(() => { for (const v of ${JSON.stringify(git)}) localStorage.setItem('ytk-mock:p:' + v, JSON.stringify({ t: 600, d: 600, done: true, doneAt: Date.now(), at: Date.now() })); return true; })()`);
    await go('/', 3500);
    await until(`!!document.querySelector('.ytk-home .ytk-lib')`, 10000);
    check('módulo concluído no painel, sozinho', [await notices(), await text('.ytk-feito h2')], [1, 'Git e GitHub']);
    check('módulo no painel: coruja em festa, legível', [await has('.ytk-feito .ytk-owl-festa'), await lowContrast('.ytk-feito')], [true, []]);
    await sleep(2000);
    await ev(`document.activeElement.blur(); YTK.setSettings({ dailyGoal: 45 }).then(() => true)`); // o painel se redesenha
    await sleep(1500);
    check('módulo no painel: redesenhar não repete a festa', [await has('.ytk-feito'), await has('.ytk-feito .is-cheer')], [true, false]);
    await click('Fechar', '.ytk-feito');
    await sleep(800);
    check('fechou: nada pula no lugar', await notices(), 0);
    await go('/', 3500);
    check('uma vez só', await has('.ytk-feito'), false);
  }

  // outra aba segurando a trava das conquistas não segura o painel
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (localStorage.getItem('e2e-trava')) navigator.locks.request('ytk-motiva', () => new Promise(() => {}));` });
  await ev(`localStorage.setItem('e2e-trava', '1'); localStorage.removeItem('ytk-mock:motiva'); true`);
  await go('/', 3000);
  check('trava ocupada: o painel aparece assim mesmo', [await until(`!!document.querySelector('.ytk-today')`), await get('motiva')], [true, null]);
  await ev(`localStorage.removeItem('e2e-trava'); true`);
  await go('/', 3000);

  // ===================== 5. movimento reduzido e tela estreita =====================
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  check('movimento reduzido: sem animação', await ev(`[...document.querySelectorAll('.ytk-home *')].every((el) => { const s = getComputedStyle(el); return s.animationName === 'none' && /^0s(, 0s)*$/.test(s.transitionDuration); })`), true);
  await send('Emulation.setEmulatedMedia', { features: [] });
  await ev(`YTK.updateMotiva((m) => YTK.setFocusModules(m, ['ex-python', 'ex-git', 'mix-01'])).then(() => true)`);
  await viewport(420, 900);
  await go('/', 3500);
  check('estreita: nada sai para o lado', await ev(`document.documentElement.scrollWidth <= window.innerWidth`), true);
  await photo('estreita');
  await go('/?novo=1&reset=1', 3000);
  await until(`!!document.querySelector('.ytk-ola-track')`);
  check('estreita: boas-vindas cabem', await fits(), true);
  await viewport(null);
  check('sem avisos de erro', /erro|não foi possível/i.test(await toasts()), false);
});

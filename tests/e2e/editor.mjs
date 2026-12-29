// Chromium temporário. SHOT=.../editor.png grava o claro, o escuro e a janela estreita.
import { runHarness, sleep } from './lib.mjs';

await runHarness(async (t) => {
  const { eval: ev, check, mouse, key } = t;
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return;
      await sleep(100);
    }
    throw new Error('Não apareceu: ' + expr + ' em ' + await ev('location.href + " " + document.body.textContent.trim().slice(0, 140)'));
  };
  const click = (label) => ev(`[...document.querySelectorAll('.ytk-editor button')].find(b => b.offsetWidth && b.textContent === ${JSON.stringify(label)}).click(); true`);
  const fill = (selector, value, event = 'input') => ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('${event}', { bubbles: true })); return true;
  })()`);
  const links = '#ytk-ed-links';
  const status = `document.querySelector('.ytk-editor .ytk-status').textContent`;
  const rows = `[...document.querySelectorAll('.ytk-ed-row')]`;
  const ids = () => ev(`${rows}.map(r => r.dataset.video)`);
  const sections = () => ev(`${rows}.map(r => r.querySelector('select').value)`);
  const open = `!!document.querySelector('.ytk-editor[open]')`;
  const box = `!!document.querySelector('.ytk-ed-box[open]')`;
  const saved = `JSON.parse(localStorage.getItem('ytk-mock:modules')).at(-1)`;
  const esc = () => key('Escape', 'Escape', { keyCode: 27 });
  const add = async (value) => { await fill(links, value); await click('Adicionar'); };
  const edit = async () => {
    await wait(`[...document.querySelectorAll('.ytk-module-head button')].some(b => b.textContent === 'Editar')`);
    await ev(`[...document.querySelectorAll('.ytk-module-head button')].find(b => b.textContent === 'Editar').click(); true`);
    await wait(open);
  };
  const mock = `
    YTKYT.fetchOEmbed = async id => {
      if (id === 'offline0000') throw new TypeError('Failed to fetch');
      return {title: 'Aula ' + id, author_name: 'Matemática', author_url: 'https://www.youtube.com/@mat'};
    };
    YTKYT.fetchText = async () => '<meta itemprop="duration" content="PT2M3S">';
    YTKYT.fetchChannelInfo = async url => ({url, name: 'Matemática', avatar: ''});
    YTKYT.fetchChannelVideos = async () => [{ videoId: 'ccccccccccc', title: 'Geometria', length: 120 }];
    YTKYT.fetchPlaylist = async id => {
      if (id === 'PLoffline00') throw new TypeError('Failed to fetch');
      return { title: 'Fundamentos', incomplete: true, videos: id === 'PLprivada00' ? [] :
        Array.from({length: 125}, (_, i) => ({videoId: 'list' + String(i).padStart(7,'0'), title: 'Aula ' + i, length: 300 + i})) };
    }; true`;
  await t.go('/?reset=1&notes=1');
  const create = '.ytk-hero-actions button';
  await wait(`!!document.querySelector('${create}')`);
  await ev(mock);
  await mouse(create);
  check('criação começa com um campo', await ev(`[...document.querySelectorAll('.ytk-editor input,.ytk-editor textarea')].filter(x => x.offsetWidth).map(x => x.id)`), ['ytk-ed-links']);
  check('foco inicial', await ev('document.activeElement.id'), 'ytk-ed-links');
  await ev(`document.querySelector('.ytk-ed-head button').focus()`);
  await key('Tab', 'Tab', { modifiers: 8, keyCode: 9 });
  check('Shift + Tab circula na janela', await ev('document.activeElement.textContent'), 'Salvar módulo');
  await key('Tab', 'Tab', { keyCode: 9 });
  check('Tab volta ao início', await ev(`document.activeElement.getAttribute('aria-label')`), 'Fechar');
  await esc();
  await wait('!' + open);
  check('Esc sem mudanças devolve o foco', await ev(`document.activeElement.matches('${create}')`), true);
  await mouse(create);
  for (const [value, msg] of [['inválido', 'não reconhecido'], ['youtube.com/playlist?list=PLprivada00', 'vazia ou privada'], ['youtu.be/offline0000', 'Sem conexão'], ['youtube.com/playlist?list=PLoffline00', 'internet']]) {
    await add(value);
    await wait(`${status}.includes('${msg}')`);
    check('falha mantém a digitação: ' + msg, await ev(`document.querySelector('${links}').value`), value);
  }
  await esc();
  await wait(box);
  await click('Continuar editando');
  await click('Cancelar');
  await wait(box);
  await click('Continuar editando');
  for (const type of ['mousePressed', 'mouseReleased']) await t.send('Input.dispatchMouseEvent', { type, x: 3, y: 3, button: 'left', clickCount: 1 });
  await wait(box);
  check('Esc, Cancelar e clique fora mantêm o rascunho', await ev(`document.querySelector('${links}').value`), 'youtube.com/playlist?list=PLoffline00');
  await click('Descartar');
  await mouse(create);
  const A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb', C = 'ccccccccccc';
  await fill(links, 'youtu.be/' + A + '\nhttps://youtube.com/watch?v=' + B);
  await wait(`${rows}.length === 2`);
  check('vídeos entram automaticamente, na ordem', await ids(), [A, B]);
  check('nome e trilha sugeridos', await ev(`['name','track'].map(id => document.getElementById('ytk-ed-' + id).value)`), ['Aula ' + A, 'Matemática']);
  await add('@mat');
  await wait(`${rows}.length === 3`);
  check('canal mostra miniatura, título editável e duração', await ev(`${rows}.at(-1).querySelector('img').src.includes('ccccccccccc') && ${rows}.at(-1).querySelector('.ytk-badge').textContent`), '2:00');
  await fill('#ytk-ed-name', 'Cálculo');
  await fill('.ytk-ed-title', '1. Introdução');
  await click('Nova seção');
  await fill('#ytk-ed-section', 'Parte 1');
  await fill('#ytk-ed-start', '1', 'change');
  await click('Criar seção');
  check('nova seção a partir da segunda aula', await sections(), ['', 'Parte 1', 'Parte 1']);
  await mouse('.ytk-ed-meta button');
  await fill('#ytk-ed-section', 'Álgebra');
  await click('Renomear');
  check('renomeia a seção inteira', await sections(), ['', 'Álgebra', 'Álgebra']);
  await fill('.ytk-ed-select', 'Álgebra', 'change');
  check('mover para outra seção', await ids(), [B, C, A]);
  await mouse('.ytk-ed-down');
  check('descer por botão', await ids(), [C, B, A]);
  await ev(`${rows}[1].querySelector('input').focus()`);
  await key('ArrowUp', 'ArrowUp', { modifiers: 1, keyCode: 38 });
  check('subir com Alt + seta', await ids(), [B, C, A]);
  await ev(`(() => {
    const dataTransfer = new DataTransfer();
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    const grip = document.querySelector('.ytk-ed-grip');
    fire(grip, 'dragstart'); fire(${rows}[1], 'dragover'); fire(${rows}[1], 'drop'); fire(grip, 'dragend');
  })()`);
  check('arrastar', await ids(), [C, B, A]);
  await mouse('.ytk-ed-row .ytk-btn-danger');
  check('remover', await ids(), [B, A]);
  await click('Desfazer');
  check('desfazer recupera a posição', await ids(), [C, B, A]);
  await click('Editar como texto');
  const raw = await ev(`document.querySelector('#ytk-ed-text').value`);
  check('gera Markdown com as edições', raw.includes('## Álgebra') && raw.includes('1. Introdução'), true);
  await fill('#ytk-ed-text', raw + '\nhttps://example.com/invalido');
  await click('Voltar à lista');
  check('texto inválido continua editável', await ev(`document.querySelector('#ytk-ed-text').value`), raw + '\nhttps://example.com/invalido');
  await fill('#ytk-ed-text', raw.replace('Geometria', 'Geometry').replace('ccccccccccc)', 'ccccccccccc) (Geometria)'));
  await click('Voltar à lista');
  await wait(`document.querySelector('.ytk-ed-title').value === 'Geometry'`);
  await click('Salvar módulo');
  await wait('!' + open);
  check('salva tradução, título e duração', await ev(`${saved}.lessons.map(l => [l.title,l.titlePt || '',l.d])`),
    [['Geometry','Geometria',120],['Aula ' + B,'',123],['1. Introdução','',123]]);
  const before = await ev(saved);
  await edit();
  await fill('.ytk-ed-title', 'Geometry II');
  await ev(`YTK.updateModules(ms => {
    ms.at(-1).lessons.push({videoId:'ddddddddddd',id:'remota',title:'Da outra aba',added:42});
    ms.at(-1).lessons[0].extra = 8;
    ms.at(-1).origin = 'backup';
    return ms;
  })`);
  await click('Salvar módulo');
  await wait('!' + open);
  const after = await ev(saved);
  check('mantém identidade e mudanças simultâneas', [after.id, after.createdAt, after.origin, after.lessons[0].extra, after.lessons[0].id, after.lessons.at(-1).id],
    [before.id, before.createdAt, 'backup', 8, before.lessons[0].id, 'remota']);
  await edit();
  await add('youtube.com/playlist?list=PLcompleta0');
  await wait(`${rows}.length === 129`);
  check('aviso de leitura parcial', await ev(`${status}.includes('incompleta')`), true);
  await ev(`window.firstRow = ${rows}[0]; ${rows}[1].querySelector('.ytk-ed-down').click(); true`);
  check('reordena 129 aulas sem recriar a lista', await ev(`window.firstRow === ${rows}[0] && ${rows}[2].dataset.video`), B);
  await click('Cancelar');
  await click('Descartar');

  await mouse('.ytk-back');
  // as trilhas da biblioteca começam recolhidas
  const trilha = `[...document.querySelectorAll('.ytk-track-toggle')].find((x) => x.querySelector('.ytk-track-name').textContent === 'Aprender a aprender')`;
  await wait(`!!${trilha}`);
  await ev(`${trilha}.click(); true`);
  await wait(`!!document.querySelector('.ytk-card[data-id="ex-aprender"]')`);
  await mouse('.ytk-card[data-id="ex-aprender"]');
  const progress = `Object.keys(localStorage).filter(k => /^ytk-mock:[np]:/.test(k)).sort().map(k => localStorage.getItem(k))`;
  const notes = await ev(progress);
  await edit();
  const shot = process.env.SHOT;
  for (const [label, width, dark] of [['escuro',1280,true],['claro',1280,false],['700',700,false]]) {
    await t.viewport(width, 900);
    await ev(`document.documentElement.toggleAttribute('dark', ${dark})`);
    await sleep(250);
    check('sem estouro horizontal em ' + label, await ev(`['.ytk-ed-body','.ytk-modal','.ytk-ed-row'].every(s => document.querySelector(s).scrollWidth <= document.querySelector(s).clientWidth)`), true);
    if (shot) await t.shot(shot.replace('.png', '-' + label + '.png'));
  }
  await click('Editar como texto');
  await click('Salvar módulo');
  await wait('!' + open);
  await wait(`document.activeElement.matches('.ytk-edit-module')`);
  check('o botão Editar recupera o foco depois de salvar', await ev('document.activeElement.textContent'), 'Editar');
  check('não toca em progresso nem anotações', await ev(progress), notes);
  await t.viewport(null);
  // O Chromium às vezes aborta a navegação e ainda responde com a página anterior.
  const watchPath = '/watch?v=eeeeeeeeeee';
  await t.go(watchPath);
  if (await ev('location.pathname + location.search') !== watchPath) await t.go(watchPath);
  await wait(`[...document.querySelectorAll('.ytk-watch button')].some(b => b.textContent === 'Novo módulo com este vídeo')`);
  await ev(mock);
  await ev(`[...document.querySelectorAll('.ytk-watch button')].find(b => b.textContent === 'Novo módulo com este vídeo').click(); true`);
  await wait(`${rows}.length === 1`);
  await click('Salvar módulo');
  await wait(`!!document.querySelector('.ytk-watch-mod')`);
  check('vídeo atual ganha contexto do módulo', await ev(`sessionStorage.getItem('ytk-ctx') === ${saved}.id`), true);
});

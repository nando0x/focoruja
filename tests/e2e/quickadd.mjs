import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runHarness, sleep } from './lib.mjs';

await runHarness(async (t) => {
  const wait = async (expr) => {
    const end = Date.now() + 5000;
    do {
      if (await t.eval(expr)) return;
      await sleep(60);
    } while (Date.now() < end);
    throw new Error('Tempo esgotado esperando ' + expr);
  };
  const shot = async (name) => t.shot(join(tmpdir(), 'ytk-quickadd-' + name + '.png'));
  const qa = 'document.querySelector(".ytk-qa")';
  const count = 'document.querySelectorAll(".ytk-qa").length';
  const menu = 'document.querySelector(".ytk-qa-menu[open]")';
  const bar = 'document.querySelector(".ytk-qa-playlist")';
  const first = '(await YTK.getModules())[0]';
  const read = (expr) => t.eval('(async () => ' + expr + ')()');

  await t.go('/results?seed=pack&reset=1', 700);
  await wait(count + ' === 6');
  t.check('seis cartões, sem duplicar aninhados, sem Shorts ou vazios', await t.eval(
    '[...document.querySelectorAll(".ytk-qa")].map(b => b.dataset.video)'), [1, 2, 3, 4, 5, 6].map((i) => 'estudos000' + i));
  t.check('oculto em repouso', await t.eval('getComputedStyle(' + qa + ').opacity'), '0');
  await t.eval('document.querySelector("main a").focus()');
  await t.key('Tab', 'Tab', { keyCode: 9 });
  t.check('foco de teclado revela o botão', await t.eval('document.activeElement === ' + qa + ' && getComputedStyle(' + qa + ').opacity'), '1');
  await t.key('Enter', 'Enter', { keyCode: 13, text: '\r' });
  await wait(menu);
  t.check('foco entra na busca', await t.eval('document.activeElement.type'), 'search');
  t.check('lista grande', await t.eval('document.querySelectorAll(".ytk-qa-choice").length >= 36'), true);
  await shot('claro');
  await t.key('Escape', 'Escape', { keyCode: 27 });
  await wait('!' + menu);
  t.check('Escape devolve o foco', await t.eval('document.activeElement === ' + qa), true);
  await t.mouse('.ytk-qa');
  await wait(menu);
  await t.send('Input.insertText', { text: 'logica de programacao' });
  const choice = await t.eval('document.querySelector(".ytk-qa-choice").dataset.module');
  await t.mouse('.ytk-qa-choice');
  await wait(qa + '.textContent.includes("Nos estudos")');
  t.check('não abriu o vídeo', await t.eval('location.pathname'), '/results');
  t.check('nome do módulo no cartão', await t.eval(qa + '.textContent.includes("Lógica")'), true);
  t.check('salvou o vídeo', (await t.moduleLessons(choice)).at(-1), 'estudos0001');
  await t.eval(qa + '.focus()');
  await shot('adicionado');
  await t.mouse('.ytk-qa-notice button');
  await wait(qa + '.textContent.includes("+ Estudos")');
  t.check('desfez', (await t.moduleLessons(choice)).includes('estudos0001'), false);
  await t.eval('document.documentElement.setAttribute("dark", "")');
  await t.mouse('.ytk-qa');
  await wait('document.querySelector(".ytk-qa-list h3")?.textContent === "Último usado"');
  t.check('lembrou o módulo sem duplicar', await t.eval('document.querySelector(".ytk-qa-choice").dataset.module'), choice);
  await shot('escuro');
  await t.mouse('.ytk-qa-new');
  await t.send('Input.insertText', { text: 'Caderno de desenho' });
  await t.mouse('.ytk-qa-menu button[type=submit]');
  await wait(qa + '.textContent.includes("Caderno de desenho")');
  t.check('novo módulo com título da aula', await read(first + '.lessons[0].title'), 'Introdução ao desenho');

  await t.eval('document.querySelector("main a").href = "/watch?v=recicla0001"');
  await wait(qa + '.dataset.video === "recicla0001"');
  t.check('reciclado sem marca antiga', await t.eval(qa + '.textContent'), '+ Estudos');
  await t.eval('document.querySelector("main a").href = "/shorts/recicla0001"');
  await wait(count + ' === 5');
  await t.eval('document.querySelector("main").append(document.querySelector("main > :nth-child(3)").cloneNode(false))');
  await t.eval('document.querySelector("main > :last-child").append(YTKUI.h("a", {href:"/watch?v=recicla0002"}, "Mais uma aula"))');
  await wait(count + ' === 6');
  await t.mouse('.ytk-qa');
  await t.eval('YTK.setSettings({quickAdd:false})');
  t.check('desligar remove tudo', await t.eval('document.querySelectorAll(".ytk-qa, .ytk-qa-menu[open], .ytk-qa-notice").length'), 0);
  await t.eval('YTK.setSettings({quickAdd:true})');
  await wait(count + ' === 6');

  await t.go('/playlist?list=curso', 700);
  await wait(bar);
  await t.mouse('.ytk-qa-playlist button');
  await wait(bar + '.querySelector("a")');
  t.check('107 aulas de três páginas, na ordem, sem repetição, com canal e duração', await read(
    '((m) => [m.title,m.channelName,m.channelUrl,m.lessons.length,m.lessons[100].title,m.lessons.at(-1).d])(' + first + ')'),
    ['Curso de desenho', 'Canal Escola', 'https://www.youtube.com/@escola', 107, 'Aula 101', 167]);
  await shot('playlist');
  await t.mouse('.ytk-qa-playlist a');
  await wait('document.querySelector(".ytk-module-head h1")?.textContent === "Curso de desenho"');
  t.check('abriu o módulo no painel', await t.eval('location.pathname'), '/');

  await t.go('/watch?v=estudos0001&list=parcial', 700);
  await wait(bar);
  await t.mouse('.ytk-qa-playlist button');
  await wait(bar + '.querySelector("a")');
  t.check('avisa da falha de continuação', await t.eval(bar + '.textContent.includes("Importação incompleta")'), true);
  t.check('preservou a página lida', await read(first + '.lessons.length'), 100);
  await shot('parcial');
  await t.eval('window.__ytGo("estudos0002")');
  await wait('!' + bar);
  await t.eval('history.pushState({}, "", "/watch?v=estudos0002&list=privada"); document.dispatchEvent(new Event("yt-navigate-finish"))');
  await wait(bar);
  await t.mouse('.ytk-qa-playlist button');
  await wait(bar + '.textContent.includes("privada")');
  t.check('playlist indisponível permite tentar de novo', await t.eval(bar + '.querySelector("button").disabled'), false);
  await t.eval('YTK.setSettings({quickAdd:false})');
  t.check('desligar também remove o botão da playlist', await t.eval('!' + bar), true);
});

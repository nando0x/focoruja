// Teste do modo estudo na página de teste (tests/harness), num Chromium separado com perfil
// temporário (nunca o navegador ou a conta do usuário). Uso: npm run e2e:estudo
// SHOT=arquivo.png salva a tela com o painel encaixado ao lado do vídeo.
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, key, viewport, shot, moduleLessons }) => {
  const shown = (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; })()`);
  const parentId = () => ev(`(document.querySelector('.ytk-watch') || {}).parentElement?.id || ''`);
  const docked = () => ev(`document.querySelector('.ytk-watch').classList.contains('ytk-watch-dock')`);
  const htmlDocked = () => ev(`document.documentElement.classList.contains('ytk-study-docked')`);
  // posição do painel em relação à faixa do vídeo (16:9 no meio do player)
  const geo = () => ev(`(() => {
    const box = document.getElementById('full-bleed-container').getBoundingClientRect();
    const p = document.querySelector('.ytk-watch').getBoundingClientRect();
    const vw = Math.min(box.width, box.height * 16 / 9);
    const vl = box.left + (box.width - vw) / 2;
    return { left: Math.round(p.left - box.left), right: Math.round(p.right - box.left), top: Math.round(p.top - box.top),
      bottom: Math.round(box.bottom - p.bottom), videoLeft: Math.round(vl - box.left), videoRight: Math.round(vl + vw - box.left), width: Math.round(p.width) };
  })()`);
  const N = () => key('n', 'KeyN', { text: 'n', keyCode: 78 });

  await go('/?seed=pack&reset=1', 2500);
  const les = await moduleLessons('ex-aprender');
  await viewport(2560, 1000);

  // fora do modo teatro: limpa a página, mas o painel fica na coluna da direita
  await go('/watch?v=' + les[0], 4000);
  check('modo estudo ligado por padrão', await ev(`document.documentElement.classList.contains('ytk-study')`), true);
  check('descrição some', await shown('#bottom-row'), false);
  check('botões gostei/compartilhar somem', await shown('#actions'), false);
  check('inscrever-se some', await shown('#subscribe-button'), false);
  check('seja membro some', await shown('#sponsor-button'), false);
  check('recomendações somem', await shown('#related'), false);
  check('título centralizado', await ev(`getComputedStyle(document.querySelector('#title h1')).textAlign`), 'center');
  check('nome do canal continua', await shown('#owner a'), true);
  check('sem modo teatro: painel na coluna da direita', await parentId(), 'secondary-inner');
  check('sem modo teatro: não encaixa', await docked(), false);

  // modo teatro em tela larga: painel no espaço vazio da esquerda
  await ev(`window.__ytTheater(true); true`);
  await sleep(600);
  check('modo teatro: painel vai para dentro da área do player', await parentId(), 'full-bleed-container');
  check('modo teatro: painel encaixado', await docked(), true);
  check('modo teatro: coluna da direita some', await shown('#secondary'), false);
  check('modo teatro: classe no html', await htmlDocked(), true);
  let g = await geo();
  check('fica à esquerda, sem cobrir o vídeo', g.left >= 0 && g.right <= g.videoLeft, true);
  check('não cobre os controles do player', g.bottom >= 60, true);
  check('largura confortável', g.width >= 300 && g.width <= 440, true);
  check('botão de trocar de lado aparece', await shown('.ytk-dock-side'), true);
  if (SHOT) await shot(SHOT, { x: 0, y: 0, width: 2560, height: 1000 });

  // anotar com o painel encaixado
  await N();
  await sleep(300);
  check('N foca a anotação no painel encaixado', await ev(`document.activeElement === document.querySelector('.ytk-watch textarea')`), true);
  await ev(`document.querySelector('.ytk-watch textarea').value = 'ideia importante'; document.querySelector('.ytk-note-form-foot .ytk-btn-accent').click(); true`);
  await sleep(600);
  check('anotação salva', await ev(`JSON.parse(localStorage.getItem('ytk-mock:n:${les[0]}')).items.map((x) => x.text)`), ['ideia importante']);

  // trocar de lado
  await ev(`document.querySelector('.ytk-dock-side').click(); true`);
  await sleep(600);
  g = await geo();
  check('trocar de lado: vai para a direita do vídeo', g.left >= g.videoRight, true);
  check('lado fica salvo', await ev(`JSON.parse(localStorage.getItem('ytk-mock:settings')).studySide`), 'right');
  await ev(`document.querySelector('.ytk-dock-side').click(); true`);
  await sleep(600);
  g = await geo();
  check('e volta para a esquerda', g.right <= g.videoLeft, true);

  // a página troca de vídeo sem recarregar: continua encaixado
  await ev(`window.__ytGo(${JSON.stringify(les[1])}); true`);
  await sleep(1500);
  check('próximo vídeo: continua encaixado', await docked(), true);
  check('próximo vídeo: painel mostra a aula 2', /Aula 2 de/.test(await ev(`document.querySelector('.ytk-watch-mod span').textContent`)), true);

  // tela cheia: painel sai do player
  await ev(`window.__ytFullscreen(true); true`);
  await sleep(600);
  check('tela cheia: desencaixa', await docked(), false);
  await ev(`window.__ytFullscreen(false); true`);
  await sleep(600);
  check('sai da tela cheia: encaixa de novo', await docked(), true);

  // janela estreita: não há espaço ao lado do vídeo
  await viewport(1400, 1000);
  await sleep(900);
  check('janela estreita: desencaixa', await docked(), false);
  check('janela estreita: classe sai do html', await htmlDocked(), false);
  await viewport(2560, 1000);
  await sleep(900);
  check('janela larga de novo: encaixa', await docked(), true);

  // botão do modo estudo desliga tudo e liga de novo
  await ev(`document.querySelector('.ytk-study-toggle').click(); true`);
  await sleep(700);
  check('desligado: descrição volta', await shown('#bottom-row'), true);
  check('desligado: botões voltam', await shown('#actions'), true);
  check('desligado: painel não encaixa', await docked(), false);
  check('desligado: botão aparece apagado', await ev(`document.querySelector('.ytk-study-toggle').getAttribute('aria-pressed')`), 'false');
  await ev(`document.querySelector('.ytk-study-toggle').click(); true`);
  await sleep(700);
  check('ligado de novo: encaixa', await docked(), true);

  // sair do modo teatro: volta para a coluna da direita
  await ev(`window.__ytTheater(false); true`);
  await sleep(700);
  check('sem modo teatro: volta para a coluna da direita', await parentId(), 'secondary-inner');
  check('sem modo teatro: sem estilo de encaixe', await ev(`document.querySelector('.ytk-watch').style.width`), '');
  check('sem modo teatro: botão de lado some', await shown('.ytk-dock-side'), false);
});

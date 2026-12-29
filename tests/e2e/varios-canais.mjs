// Teste dos módulos de vários canais na página de teste (tests/harness), num Chromium separado com perfil temporário.
// Confere a trilha no painel, o canal de cada aula, os módulos antigos sem mudança e a edição mantendo o canal.
// Uso: npm run e2e:varios-canais (SHOT=arquivo.png salva as telas da trilha e do módulo)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, mouse }) => {
  const openModule = async (id) => {
    await ev(`sessionStorage.setItem('ytk-open-module', ${JSON.stringify(id)}); true`);
    await go('/', 3500);
  };

  await go('/?seed=pack&reset=1', 4000);
  const track = `[...document.querySelectorAll('.ytk-track')].find((s) => (s.querySelector('.ytk-track-name') || {}).textContent === 'Ciências')`;
  check('painel: trilha de vários canais aparece', await ev(`!!${track}`), true);
  // com muitos módulos as trilhas começam recolhidas: abre as duas que este teste olha
  check('painel: trilha recolhida de início', await ev(`${track}.classList.contains('is-collapsed')`), true);
  for (const name of ['Ciências', 'Aprender a aprender']) {
    await ev(`[...document.querySelectorAll('.ytk-track-toggle')].find((b) => b.querySelector('.ytk-track-name').textContent === ${JSON.stringify(name)}).click(); true`);
    await sleep(900);
  }
  const titles = await ev(`[...${track}.querySelectorAll('.ytk-card:not(.ytk-card-new) h3')].map((x) => x.textContent)`);
  check('trilha: 10 módulos', titles.length, 10);
  check('trilha: do 1 ao 10, na ordem', titles.map((t) => t.split('.')[0]), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  check('trilha: primeiro módulo', titles[0], '1. Ciências, parte 1');
  check('trilha: último módulo', titles[9], '10. Ciências, parte 10');
  check('cartão: avatar com o número do módulo', await ev(`[...${track}.querySelectorAll('.ytk-card:not(.ytk-card-new) .ytk-avatar-fallback')].map((x) => x.textContent)`), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  check('cartão: aulas e canais', await ev(`${track}.querySelector('.ytk-card-sub').textContent`), '16 aulas · 10 canais');
  check('cartão de módulo antigo: continua com o canal', await ev(`[...document.querySelectorAll('.ytk-card')].find((c) => (c.querySelector('h3') || {}).textContent === 'Aprender a aprender').querySelector('.ytk-card-sub').textContent`), 'Canal Aurora');
  if (SHOT) {
    await ev(`${track}.scrollIntoView({ block: 'start' }); true`);
    await sleep(400);
    await shot(SHOT.replace('.png', '-trilha.png'));
  }

  // módulo 1: canais no cabeçalho, canal em cada aula, tradução e seções
  await openModule('mix-01');
  check('módulo: título', await ev(`document.querySelector('.ytk-module-head h1').textContent`), '1. Ciências, parte 1');
  check('módulo: linha dos canais', /^Aulas de 10 canais: Canal Recife, .+ e mais 7$/.test(await ev(`(document.querySelector('.ytk-module-channels') || {}).textContent || ''`)), true);
  check('módulo: sem link de canal próprio', await ev(`!!document.querySelector('.ytk-module-head a.ytk-muted')`), false);
  check('módulo: 16 aulas', await ev(`document.querySelectorAll('.ytk-lesson').length`), 16);
  const first = await ev(`(() => { const l = document.querySelector('.ytk-lesson');
    return [l.querySelector('.ytk-lesson-title').textContent, l.querySelector('.ytk-lesson-meta span').textContent,
      l.querySelector('.ytk-lesson-meta span').className]; })()`);
  check('aula: título original com tradução', first[0], '1. Lesson 1: example (Aula 1 de Ciências, parte 1)');
  check('aula: canal na frente da duração', [first[1], first[2]], ['Canal Recife', 'ytk-lesson-channel']);
  check('aula: toda aula mostra o canal', await ev(`[...document.querySelectorAll('.ytk-lesson')].every((l) => !!l.querySelector('.ytk-lesson-channel'))`), true);
  check('módulo: seções do básico ao avançado', await ev(`[...document.querySelectorAll('.ytk-lesson-section')].map((x) => x.textContent)`),
    ['Parte 1', 'Parte 2', 'Parte 3', 'Parte 4', 'Parte 5', 'Parte 6']);
  check('aula: tem o botão do plano de hoje', await ev(`document.querySelectorAll('.ytk-lesson .ytk-plan-toggle').length`), 16);
  if (SHOT) await shot(SHOT.replace('.png', '-modulo.png'), { x: 0, y: 0, width: 1280, height: 900 });

  // módulo antigo: nada muda
  await openModule('ex-aprender');
  check('módulo antigo: link do canal continua', await ev(`(document.querySelector('.ytk-module-head a.ytk-muted') || {}).textContent || ''`), 'Canal Aurora');
  check('módulo antigo: sem linha de canais', await ev(`!!document.querySelector('.ytk-module-channels')`), false);
  check('módulo antigo: aulas sem canal repetido', await ev(`!!document.querySelector('.ytk-lesson-channel')`), false);

  // editar e salvar sem mudar nada: o canal de cada aula continua
  await openModule('mix-09');
  await ev(`[...document.querySelectorAll('.ytk-module-head button')].find((b) => b.textContent === 'Editar').click(); true`);
  await sleep(600);
  check('editar: abre o editor', await ev(`!!document.querySelector('dialog.ytk-editor[open] .ytk-modal')`), true);
  check('editar: lista visual completa', await ev(`document.querySelectorAll('.ytk-editor .ytk-ed-row').length`), 11);
  await ev(`[...document.querySelectorAll('.ytk-editor button')].find((b) => b.textContent === 'Salvar módulo').click(); true`);
  await sleep(2500);
  const saved = await ev(`JSON.parse(localStorage.getItem('ytk-mock:modules')).find((m) => m.id === 'mix-09').lessons`);
  check('editar: as 11 aulas continuam', saved.length, 11);
  check('editar: o canal de cada aula continua', saved.every((l) => !!l.channel), true);
  check('editar: a tradução continua', saved[0].titlePt, 'Aula 1 de Ciências, parte 9');
  check('editar: a seção continua', saved[3].section, 'Parte 2');
  check('editar: a linha dos canais continua', /^Aulas de 9 canais: /.test(await ev(`(document.querySelector('.ytk-module-channels') || {}).textContent || ''`)), true);

  // abrir uma aula da trilha: o painel da aula conhece o módulo
  await mouse('.ytk-lesson');
  await sleep(4500);
  check('aula: abre o vídeo', await ev(`location.search`), '?v=exSjBBTQe6h');
  check('aula: painel mostra o módulo', await ev(`(document.querySelector('.ytk-watch-mod b') || {}).textContent || ''`), '9. Ciências, parte 9');
});

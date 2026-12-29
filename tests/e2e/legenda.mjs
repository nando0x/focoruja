// Teste do botão "Legenda" (anotar com a frase da legenda) na página de teste (tests/harness),
// num Chromium separado com perfil temporário. Uso: npm run e2e:legenda
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, shot, moduleLessons, toasts }) => {
  const caption = (lines) => ev(`window.__ytCaption(${JSON.stringify(lines)}); true`);
  const click = () => ev(`document.querySelector('.ytk-caption-btn').click(); true`);
  const value = () => ev(`document.querySelector('.ytk-watch textarea').value`);
  const label = () => ev(`document.querySelector('.ytk-note-form-foot span').textContent`);

  await go('/?seed=pack&reset=1', 2500);
  const les = await moduleLessons('ex-aprender');
  await go('/watch?v=' + les[0], 4000);
  check('botão Legenda no painel', await ev(`(document.querySelector('.ytk-caption-btn') || {}).textContent || ''`), 'Legenda');

  // legendas desligadas: explica o que fazer
  await click();
  await sleep(300);
  check('sem legenda: pede para ligar', /Ligue as legendas/.test(await toasts()), true);
  check('sem legenda: anotação fica vazia', await value(), '');

  // frase na tela vai para a anotação, entre aspas, com o minuto marcado
  await caption(['[Música] a recordação ativa', 'é melhor do que reler']);
  await click();
  await sleep(300);
  check('frase da tela entra entre aspas', await value(), '“a recordação ativa é melhor do que reler” ');
  check('minuto da anotação marcado', /^Anotação em/.test(await label()), true);
  check('cursor fica na anotação', await ev(`document.activeElement === document.querySelector('.ytk-watch textarea')`), true);
  await click();
  await sleep(200);
  check('mesma frase não repete', await value(), '“a recordação ativa é melhor do que reler” ');

  // a frase sumiu há pouco: ainda dá para pegar
  await caption(['espaçar as revisões ajuda a lembrar']);
  await sleep(1500);
  await caption(null);
  await sleep(500);
  await click();
  await sleep(300);
  check('frase que acabou de sumir ainda entra', await value(), '“a recordação ativa é melhor do que reler”\n“espaçar as revisões ajuda a lembrar” ');
  if (SHOT) await shot(SHOT, { x: 820, y: 0, width: 460, height: 560 });

  // e salva normalmente
  await ev(`document.querySelector('.ytk-note-form-foot .ytk-btn-accent').click(); true`);
  await sleep(600);
  check('anotação salva com as frases', await ev(`JSON.parse(localStorage.getItem('ytk-mock:n:${les[0]}')).items.map((x) => x.text)`),
    ['“a recordação ativa é melhor do que reler”\n“espaçar as revisões ajuda a lembrar”']);

  // legenda ligada, mas ninguém falando há um tempo: não inventa
  await caption([]);
  await sleep(4500);
  await click();
  await sleep(300);
  check('sem fala recente: não cola nada', await value(), '');
  check('sem fala recente: avisa', /Nenhuma fala na legenda/.test(await toasts()), true);
});

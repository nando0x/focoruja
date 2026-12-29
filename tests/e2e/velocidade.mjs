// Teste da velocidade por módulo na página de teste (tests/harness), num Chromium separado
// com perfil temporário (nunca o navegador ou a conta do usuário). Uso: npm run e2e:velocidade
import { runHarness, sleep } from './lib.mjs';

await runHarness(async ({ eval: ev, go, check, moduleLessons, toasts }) => {
  const rate = () => ev(`document.querySelector('#movie_player video').playbackRate`);
  const setRate = (r) => ev(`document.querySelector('#movie_player video').playbackRate = ${r}; true`);
  const speeds = () => ev(`JSON.parse(localStorage.getItem('ytk-mock:speeds') || '{}')`);
  const push = (vid) => ev(`window.__ytGo('${vid}'); true`);

  await go('/?seed=pack&reset=1', 2500);
  const aprender = await moduleLessons('ex-aprender');
  const aulas = await moduleLessons('ex-memoria');

  // 1) sem velocidade salva: não mexe; mudar no player salva para o módulo
  await go('/watch?v=' + aprender[0]);
  check('aula sem velocidade salva fica em 1×', await rate(), 1);
  check('nada salvo ainda', await speeds(), {});
  await setRate(1.5);
  await sleep(2500);
  check('mudar no player salva para o módulo', await speeds(), { 'ex-aprender': 1.5 });
  check('aviso de velocidade lembrada', /1,5× lembrada/.test(await toasts()), true);

  // 2) outra aula do mesmo módulo abre na velocidade salva, mesmo se o player voltar para 1×
  await go('/watch?v=' + aprender[1] + '&ytreset=1500', 4500);
  check('outra aula do módulo abre em 1,5× (reaplicada após o reset do player)', await rate(), 1.5);
  check('reset do player não apaga a velocidade salva', await speeds(), { 'ex-aprender': 1.5 });

  // 3) trocar de vídeo sem recarregar (como no YouTube): a velocidade não vaza para outro módulo
  await push(aulas[0]);
  await sleep(3000);
  check('aula de outro módulo sem velocidade volta para 1×', await rate(), 1);
  await setRate(2);
  await sleep(2500);
  check('cada módulo guarda a sua', await speeds(), { 'ex-aprender': 1.5, 'ex-memoria': 2 });
  await push(aprender[2]);
  await sleep(3000);
  check('voltar ao primeiro módulo aplica 1,5×', await rate(), 1.5);
  await push('AAAAAAAAAAA');
  await sleep(3000);
  check('vídeo fora dos módulos volta para 1×', await rate(), 1);
  await setRate(1.25);
  await sleep(2500);
  check('velocidade em vídeo fora dos módulos não é salva', await speeds(), { 'ex-aprender': 1.5, 'ex-memoria': 2 });
  await push(aulas[1]);
  await sleep(3000);
  check('módulo com velocidade aplica a dele', await rate(), 2);

  // 4) página do módulo: o seletor mostra e muda a velocidade
  await go('/?seed=pack', 2500);
  // abre a trilha (recolhida de início, com muitos módulos) e o cartão do módulo
  const openModule = () => ev(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const toggle = [...document.querySelectorAll('.ytk-track-toggle')].find((x) => x.querySelector('.ytk-track-name').textContent === 'Aprender a aprender');
    if (toggle.getAttribute('aria-expanded') === 'false') { toggle.click(); await wait(900); }
    [...document.querySelectorAll('.ytk-card')].find((x) => x.querySelector('h3').textContent === 'Aprender a aprender').click();
    await wait(500);
    return (document.querySelector('.ytk-module-head h1') || {}).textContent;
  })()`);
  check('página do módulo abre pelo cartão', await openModule(), 'Aprender a aprender');
  check('seletor mostra a velocidade do módulo', await ev(`document.querySelector('.ytk-speed select').value`), '1.5');
  await ev(`(() => { const s = document.querySelector('.ytk-speed select'); s.value = '1'; s.dispatchEvent(new Event('change')); return true; })()`);
  await sleep(800);
  check('voltar para Normal tira o módulo da lista', await speeds(), { 'ex-memoria': 2 });

  // 5) com o ajuste desligado, não aplica nem salva
  await ev(`(() => { const s = JSON.parse(localStorage.getItem('ytk-mock:settings') || '{}'); s.moduleSpeed = false; localStorage.setItem('ytk-mock:settings', JSON.stringify(s)); return true; })()`);
  await go('/watch?v=' + aulas[2]);
  check('ajuste desligado: não aplica', await rate(), 1);
  await setRate(1.75);
  await sleep(2500);
  check('ajuste desligado: não salva', await speeds(), { 'ex-memoria': 2 });
  await go('/?seed=pack', 2500);
  check('ajuste desligado: sem seletor na página do módulo', [await openModule(), await ev(`!!document.querySelector('.ytk-speed')`)], ['Aprender a aprender', false]);
});

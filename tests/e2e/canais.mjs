// Teste dos vídeos novos dos canais na página de teste (tests/harness), num Chromium separado com
// perfil temporário. O servidor de teste imita a página do canal e o feed público. Uso: npm run e2e:canais
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';
const MAT = 'https://www.youtube.com/@nascente';// 1 módulo
const FER = 'https://www.youtube.com/@orvalho';// 3 módulos

await runHarness(async ({ eval: ev, go, check, shot, toasts, mouse, viewport }) => {
  const news = () => ev(`JSON.parse(localStorage.getItem('ytk-mock:news') || 'null')`);
  const items = () => ev(`[...document.querySelectorAll('.ytk-news-item')].map((x) => x.dataset.video)`);
  const count = () => ev(`(document.querySelector('.ytk-news .ytk-count') || {}).textContent || ''`);
  const lessonsOf = (id) => ev(`JSON.parse(localStorage.getItem('ytk-mock:modules')).find((m) => m.id === '${id}').lessons`);
  const reload = (wait = 5000) => go('/', wait);
  // a contagem do título bate com os cartões e com o que está salvo
  const consistent = () => ev(`(() => {
    const shown = document.querySelectorAll('.ytk-news-item').length;
    const c = document.querySelector('.ytk-news .ytk-count');
    const st = JSON.parse(localStorage.getItem('ytk-mock:news'));
    const vis = YTK.newsVisible(st, JSON.parse(localStorage.getItem('ytk-mock:modules'))).length;
    return [c ? Number(c.textContent) : 0, shown, vis];
  })()`);
  // nenhum botão ou lista sai do cartão nem fica por cima de outro
  const layoutOk = () => ev(`(() => {
    const bad = [];
    for (const it of document.querySelectorAll('.ytk-news-item')) {
      const box = it.getBoundingClientRect();
      const ctrls = [...it.querySelectorAll('.ytk-row-actions button, .ytk-row-actions select')].map((e) => e.getBoundingClientRect());
      for (const r of ctrls) if (r.left < box.left - 0.5 || r.right > box.right + 0.5) bad.push('fora');
      for (let i = 0; i < ctrls.length; i++) for (let j = i + 1; j < ctrls.length; j++) {
        const a = ctrls[i], b = ctrls[j];
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push('sobrepõe');
      }
    }
    return bad.length ? bad.join(',') : 'ok';
  })()`);

  await go('/?seed=pack&reset=1', 6000);
  let st = await news();
  const read = Object.values((st && st.channels) || {});
  check('primeira leitura: 4 canais lidos', read.length, 4);
  check('primeira leitura: achou o id do canal', read.every((c) => /^UC/.test(c.id)), true);
  check('primeira leitura: vídeos só ficam conhecidos', read.every((c) => c.known.length === 6), true);
  check('primeira leitura: nada no painel', await ev(`!!document.querySelector('.ytk-news')`), false);

  // finge que dois canais já foram lidos antes (sem vídeos conhecidos) e o resto acabou de ser lido
  await ev(`(() => {
    const mods = JSON.parse(localStorage.getItem('ytk-mock:modules'));
    const chans = YTK.newsChannels(mods);
    const st = { channels: {}, items: [], dismissed: [] };
    for (const k of Object.keys(chans)) st.channels[k] = { id: '', checkedAt: Date.now(), known: [], fails: 0 };
    st.channels[${JSON.stringify(MAT)}].checkedAt = 0;
    st.channels[${JSON.stringify(FER)}].checkedAt = 0;
    localStorage.setItem('ytk-mock:news', JSON.stringify(st));
    return true;
  })()`);
  await reload(6000);
  check('vídeos novos aparecem (sem os Shorts)', await count(), '10');
  check('mostra 4 de cara', (await items()).length, 4);
  check('título com acento e &', await ev(`document.querySelector('.ytk-news-title').textContent`), 'Vídeo novo 1 & exercícios');
  check('data relativa', /^.+ · (hoje|ontem|há \d+ dias)/.test(await ev(`document.querySelector('.ytk-news-item p').textContent`)), true);
  check('botão ver mais', await ev(`document.querySelector('.ytk-news-more').textContent`), 'Ver mais 6');
  await ev(`document.querySelector('.ytk-news-more').click(); true`);
  await sleep(800);
  check('ver mais mostra todos', (await items()).length, 10);
  for (const w of [980, 1024, 1280, 1600]) {
    await viewport(w);
    await sleep(500);
    check(`layout sem sobreposição em ${w} px`, await layoutOk(), 'ok');
  }
  await viewport(null);
  await sleep(300);
  if (SHOT) {
    await ev(`document.querySelector('.ytk-news').scrollIntoView(); true`);
    await sleep(600);
    await shot(SHOT);
  }

  st = await news();
  const mat = st.items.find((x) => x.channel === MAT);
  const fer = st.items.find((x) => x.channel === FER);

  // canal com um módulo: botão direto
  await mouse(`[data-video="${mat.videoId}"] .ytk-btn-accent`);
  await sleep(1200);
  check('adicionar com o mouse: contagem bate na hora', await consistent(), [9, 9, 9]);
  check('adicionar com o mouse: foco vai para o próximo cartão', await ev(`!!document.activeElement.closest('.ytk-news-item')`), true);
  const matLessons = await lessonsOf('ex-mat-contas');
  const last = matLessons[matLessons.length - 1];
  check('adicionar: vira a última aula do módulo', last.videoId, mat.videoId);
  check('adicionar: título do feed', last.title, mat.title);
  check('adicionar: aula marcada como sua', typeof last.added, 'number');
  check('adicionar: avisa', /Adicionado a "/.test(await toasts()), true);
  check('adicionar: some da lista', (await items()).includes(mat.videoId), false);

  // canal com três módulos: escolhe na lista
  const modIds = await ev(`[...document.querySelectorAll('[data-video="${fer.videoId}"] select option')].map((o) => o.value)`);
  check('vários módulos: lista para escolher', modIds.length, 3);
  await ev(`(() => { const it = document.querySelector('[data-video="${fer.videoId}"]'); it.querySelector('select').value = ${JSON.stringify(modIds[1])}; it.querySelector('.ytk-btn-accent').click(); return true; })()`);
  await sleep(1200);
  check('vários módulos: entra no módulo escolhido', (await lessonsOf(modIds[1])).some((l) => l.videoId === fer.videoId), true);
  check('vários módulos: não entra nos outros', (await lessonsOf(modIds[0])).some((l) => l.videoId === fer.videoId), false);

  // dispensar um
  const one = (await items())[0];
  await ev(`[...document.querySelectorAll('[data-video="${one}"] button')].find((b) => b.textContent === 'Dispensar').classList.add('e2e-dismiss'); true`);
  await mouse('.e2e-dismiss');
  await sleep(1000);
  check('dispensar com o mouse: contagem bate na hora', await consistent(), [7, 7, 7]);
  check('dispensar: some', (await items()).includes(one), false);
  check('dispensar: gravado', (await news()).dismissed.includes(one), true);
  check('contagem depois de adicionar 2 e dispensar 1', await count(), '7');

  // continua igual depois de recarregar (e não lê os canais de novo antes de 6 h)
  const before = (await news()).channels[MAT].checkedAt;
  await reload();
  check('recarregar: mesma lista', await count(), '7');
  check('recarregar: não lê o canal de novo', (await news()).channels[MAT].checkedAt, before);

  // dispensar todos
  await mouse('.ytk-news-head button');
  await sleep(1000);
  check('dispensar todos: some a seção', await ev(`!!document.querySelector('.ytk-news')`), false);

  // ajuste desligado: não mostra e não lê nada
  await ev(`(() => {
    const s = JSON.parse(localStorage.getItem('ytk-mock:settings') || '{}'); s.channelNews = false;
    localStorage.setItem('ytk-mock:settings', JSON.stringify(s));
    const st = JSON.parse(localStorage.getItem('ytk-mock:news'));
    st.dismissed = []; st.channels[${JSON.stringify(MAT)}].checkedAt = 0;
    localStorage.setItem('ytk-mock:news', JSON.stringify(st));
    return true;
  })()`);
  await reload();
  check('desligado: sem seção', await ev(`!!document.querySelector('.ytk-news')`), false);
  check('desligado: não lê os canais', (await news()).channels[MAT].checkedAt, 0);
});

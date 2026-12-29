import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));
const DAY = 86400000;
const NOW = new Date(2026, 11, 13, 15, 0).getTime(); // 13/12/2026, 15h

function mod(n, d) {
  return { id: 'm', lessons: Array.from({ length: n }, (_, i) => ({ videoId: 'v' + i, ...(d ? { d } : {}) })) };
}
const doneAgo = (days) => ({ t: 0, d: 0, done: true, doneAt: NOW - days * DAY });

test('módulo vazio, concluído e sem começar', () => {
  assert.equal(YTK.moduleForecast({ lessons: [] }, {}, NOW).state, 'empty');
  assert.equal(YTK.moduleForecast(null, {}, NOW).state, 'empty');
  const m = mod(2);
  assert.equal(YTK.moduleForecast(m, { v0: doneAgo(1), v1: doneAgo(2) }, NOW).state, 'done');
  assert.equal(YTK.moduleForecast(m, {}, NOW).state, 'notStarted');
});

test('poucas aulas recentes e módulo parado', () => {
  const m = mod(10);
  assert.equal(YTK.moduleForecast(m, { v0: doneAgo(1) }, NOW).state, 'few');
  const paused = YTK.moduleForecast(m, { v0: doneAgo(40), v1: doneAgo(35) }, NOW);
  assert.equal(paused.state, 'paused');
  assert.equal(paused.remaining, 8);
});

test('aulas concluídas sem data (dados antigos) não contam no ritmo', () => {
  const m = mod(10);
  const f = YTK.moduleForecast(m, { v0: { done: true }, v1: { done: true } }, NOW);
  assert.equal(f.state, 'paused');
});

test('ritmo por número de aulas quando não há duração', () => {
  // 7 aulas em 7 dias (de 6 dias atrás até hoje) = 1 por dia; faltam 13
  const m = mod(20);
  const p = {};
  for (let i = 0; i < 7; i++) p['v' + i] = doneAgo(i);
  const f = YTK.moduleForecast(m, p, NOW);
  assert.equal(f.state, 'ok');
  assert.equal(f.remaining, 13);
  assert.equal(f.days, 13);
  assert.equal(f.activeDays, 7);
  assert.equal(Math.round(f.perWeek), 7);
  assert.equal(new Date(f.finishAt).getDate(), 26);
});

test('janela mínima de 3 dias evita previsão otimista demais', () => {
  // 4 aulas hoje: ritmo conta como 4 em 3 dias
  const m = mod(12);
  const p = { v0: doneAgo(0), v1: doneAgo(0), v2: doneAgo(0), v3: doneAgo(0) };
  const f = YTK.moduleForecast(m, p, NOW);
  assert.equal(f.state, 'ok');
  assert.equal(f.activeDays, 1);
  assert.equal(f.days, 6); // 8 restantes / (4/3 por dia)
});

test('com duração, aulas longas pesam mais', () => {
  // concluídas: 2 aulas de 10 min em 4 dias; faltam 1 de 10 min e 1 de 50 min
  const m = { lessons: [
    { videoId: 'a', d: 600 }, { videoId: 'b', d: 600 }, { videoId: 'c', d: 600 }, { videoId: 'd', d: 3000 }
  ] };
  const f = YTK.moduleForecast(m, { a: doneAgo(3), b: doneAgo(1) }, NOW);
  // ritmo 1200 s / 4 dias = 300 s/dia; faltam 3600 s = 12 dias
  assert.equal(f.days, 12);
});

test('aula pela metade conta só o que falta; duração vem do progresso se faltar na aula', () => {
  const m = { lessons: [{ videoId: 'a' }, { videoId: 'b' }, { videoId: 'c' }, { videoId: 'd' }] };
  const p = {
    a: { d: 600, done: true, doneAt: NOW - 3 * DAY },
    b: { d: 600, done: true, doneAt: NOW - 1 * DAY },
    c: { d: 600, t: 300 } // metade vista
  };
  const f = YTK.moduleForecast(m, p, NOW);
  // d sem duração usa a média (600). Falta 300 + 600 = 900 s a 300 s/dia = 3 dias
  assert.equal(f.days, 3);
});

test('textos da previsão', () => {
  assert.equal(YTK.forecastSpanText(1), '1 dia');
  assert.equal(YTK.forecastSpanText(12), '12 dias');
  assert.equal(YTK.forecastSpanText(45), '6 semanas');
  assert.equal(YTK.forecastSpanText(200), '7 meses');
  assert.equal(YTK.forecastSpanText(900), 'mais de 2 anos');
  assert.equal(YTK.forecastDateText(new Date(2026, 11, 26).getTime(), NOW), '26 de dez.');
  assert.equal(YTK.forecastDateText(new Date(2027, 0, 5).getTime(), NOW), '5 de jan. de 2027');

  const m = mod(20);
  const p = {};
  for (let i = 0; i < 7; i++) p['v' + i] = doneAgo(i);
  const f = YTK.moduleForecast(m, p, NOW);
  assert.equal(YTK.forecastShort(f), '≈ 13 dias');
  assert.deepEqual(plain(YTK.forecastText(f, NOW)), {
    text: 'No seu ritmo, termina em 13 dias, por volta de 26 de dez.',
    detail: 'Você concluiu 7 aulas nos últimos 7 dias. Faltam 13 aulas.'
  });
  assert.equal(YTK.forecastShort({ state: 'few' }), '');
  assert.equal(YTK.forecastText({ state: 'few' }).text, 'Conclua mais uma aula para ver quando termina');
  assert.equal(YTK.forecastText({ state: 'done' }), null);
  assert.equal(YTK.forecastText(null), null);
});

test('previsão hoje conta como "hoje" no detalhe', () => {
  const m = mod(5);
  const f = YTK.moduleForecast(m, { v0: doneAgo(0), v1: doneAgo(0) }, NOW);
  assert.match(YTK.forecastText(f, NOW).detail, /^Você concluiu 2 aulas hoje\. Faltam 3 aulas\.$/);
});

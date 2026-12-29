// Bloco "Hoje" do painel: a aula proposta agora, a linha dela e a linha de "Seu ano de estudo".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const v = (n) => 'vid' + String(n).padStart(8, '0');
const mod = (id, n, extra = {}) => ({ id, title: 'Módulo ' + id, lessons: Array.from({ length: n }, (_, i) => ({ id: id + i, videoId: v(id.charCodeAt(0) * 10 + i), title: `${id} ${i + 1}` })), ...extra });
const done = (at) => ({ t: 100, d: 100, done: true, doneAt: at, at });
const watching = (t, at) => ({ t, d: 600, at });
// resumo comparável: [módulo, título da aula, rótulo, tem progresso?]
const pick = (r) => (r ? [r.m.id, r.l.title, r.label, !!r.p] : null);

test('nextUndone: a próxima não concluída depois da posição, dando a volta', () => {
  const m = mod('a', 4);
  const prog = { [m.lessons[1].videoId]: done(1), [m.lessons[3].videoId]: done(2) };
  assert.equal(YTK.nextUndone(m, prog).title, 'a 1');
  assert.equal(YTK.nextUndone(m, prog, 0).title, 'a 3');
  assert.equal(YTK.nextUndone(m, prog, 2).title, 'a 1'); // depois da última, volta ao começo
  const all = Object.fromEntries(m.lessons.map((l, i) => [l.videoId, done(i)]));
  assert.equal(YTK.nextUndone(m, all, 1), null);
  assert.equal(YTK.nextUndone({}, {}), null);
  assert.equal(YTK.nextUndone(null, null), null);
});

test('nextLesson: sem histórico, a primeira aula por fazer ("Comece por aqui")', () => {
  const a = mod('a', 2);
  const b = mod('b', 2);
  assert.deepEqual(YTK.nextLesson([a, b], {}).label, 'Comece por aqui');
  assert.deepEqual(pick(YTK.nextLesson([a, b], {})), ['a', 'a 1', 'Comece por aqui', false]);
  // primeiro módulo vazio e o arquivado são pulados
  assert.deepEqual(pick(YTK.nextLesson([mod('z', 0), { ...a, archived: true }, b], {})), ['b', 'b 1', 'Comece por aqui', false]);
  assert.equal(YTK.nextLesson([], {}), null);
  assert.equal(YTK.nextLesson(undefined, undefined), null);
});

test('nextLesson: continua a aula mais recente que não acabou', () => {
  const a = mod('a', 3);
  const b = mod('b', 3);
  const prog = { [a.lessons[0].videoId]: watching(120, 10), [b.lessons[1].videoId]: watching(300, 20) };
  const r = YTK.nextLesson([a, b], prog);
  assert.deepEqual(pick(r), ['b', 'b 2', 'Continuar de onde parou', true]);
  assert.equal(r.p.t, 300);
});

test('nextLesson: aula recente concluída leva à próxima do mesmo módulo', () => {
  const a = mod('a', 3);
  const prog = { [a.lessons[0].videoId]: done(10), [a.lessons[1].videoId]: watching(50, 5) };
  // a 2 já tinha progresso antes: vem com ele
  const r = YTK.nextLesson([a], prog);
  assert.deepEqual(pick(r), ['a', 'a 2', 'Próxima aula', true]);
});

test('nextLesson: módulo recente acabou, vai para outro módulo ativo; tudo feito dá null', () => {
  const a = mod('a', 1);
  const b = mod('b', 2);
  const c = mod('c', 1, { archived: true });
  const prog = { [a.lessons[0].videoId]: done(30), [b.lessons[0].videoId]: done(10) };
  assert.deepEqual(pick(YTK.nextLesson([a, c, b], prog)), ['b', 'b 2', 'Próxima aula', false]);
  prog[b.lessons[1].videoId] = done(5);
  assert.equal(YTK.nextLesson([a, c, b], prog), null);
});

test('nextLesson: dados antigos (concluída sem data, aula sem videoId) não quebram', () => {
  const a = mod('a', 3);
  a.lessons.splice(1, 0, { id: 'x', title: 'sem vídeo' });
  const prog = { [a.lessons[0].videoId]: { t: 10, d: 10, done: true } }; // sem "at"
  assert.deepEqual(pick(YTK.nextLesson([a], prog)), ['a', 'sem vídeo', 'Comece por aqui', false]);
});

test('nextLessonMeta: módulo e onde parou (sem repetir o módulo)', () => {
  const m = { title: 'Aprender a aprender' };
  assert.equal(YTK.nextLessonMeta({ m, l: {}, p: null }), 'Aprender a aprender');
  assert.equal(YTK.nextLessonMeta({ m, l: {}, p: { t: 300, d: 1322 } }), 'Aprender a aprender · Parou em 5:00 de 22:02');
  assert.equal(YTK.nextLessonMeta({ m, l: {}, p: { t: 65 } }), 'Aprender a aprender · Parou em 1:05');
  assert.equal(YTK.nextLessonMeta({ m, l: {}, p: { t: 0, d: 600 } }), 'Aprender a aprender');
  assert.equal(YTK.nextLessonMeta({ m, l: {}, p: { t: 600, d: 600, done: true } }), 'Aprender a aprender');
  assert.equal(YTK.nextLessonMeta({ m: {}, l: {}, p: { t: 30, d: 60 } }), 'Parou em 0:30 de 1:00');
  assert.equal(YTK.nextLessonMeta(null), '');
});

test('activityLine: dias, tempo do ano, total só se for maior e aulas concluídas', () => {
  assert.equal(YTK.activityLine({ activeDays: 198, yearSeconds: 462120, totalSeconds: 462120, done: 1, lessons: 707 }),
    '198 dias com estudo · 128 h 22 min nos últimos 12 meses · 1 de 707 aulas concluídas');
  assert.equal(YTK.activityLine({ activeDays: 1, yearSeconds: 600, totalSeconds: 4200, done: 0, lessons: 1 }),
    '1 dia com estudo · 10 min nos últimos 12 meses · 1 h 10 min no total · 0 de 1 aula concluída');
  // menos de 1 min de diferença não vale uma parte a mais
  assert.equal(YTK.activityLine({ activeDays: 2, yearSeconds: 600, totalSeconds: 630 }), '2 dias com estudo · 10 min nos últimos 12 meses');
  assert.equal(YTK.activityLine(), '0 dias com estudo · 0 min nos últimos 12 meses');
});

test('ajustes: o Só 10 minutos agora é um botão no bloco Hoje', () => {
  const sprint = YTK.SETTINGS_META.find((x) => x.key === 'sprintCard');
  assert.match(sprint.label, /^Botão "Só 10 minutos"/);
  assert.match(sprint.hint, /bloco Hoje/);
});

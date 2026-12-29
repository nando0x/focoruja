// Ajustes em grupos (uma definição só) e a escolha da aba do YouTube pelo ícone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));

test('todo ajuste tem valor de fábrica e grupo, e aparece uma vez só', () => {
  const { YTK } = loadShared();
  const shown = YTK.settingsGroups().flatMap((g) => g.items.map((m) => m.key));
  assert.equal(new Set(shown).size, shown.length);
  assert.equal(shown.length, YTK.SETTINGS_META.length);
  for (const m of YTK.SETTINGS_META) assert.ok(m.key in YTK.DEFAULT_SETTINGS, m.key);
  assert.deepEqual(plain(YTK.settingsGroups().map((g) => g.title)).filter((t) => t !== 'Outros ajustes'),
    ['Distrações', 'Durante a aula', 'Metas e lembretes', 'Módulos e dados', 'Avançado']);
  assert.equal(YTK.DEFAULT_SETTINGS.autoBackup, true);
});

test('ajuste sem grupo ou com grupo desconhecido cai em Outros ajustes', () => {
  const { YTK } = loadShared();
  const g = plain(YTK.settingsGroups([{ key: 'a', group: 'aula' }, { key: 'b' }, { key: 'c', group: 'inventado' }]));
  assert.deepEqual(g.map((x) => [x.id, x.items.map((i) => i.key)]), [['aula', ['a']], ['outros', ['b', 'c']]]);
});

test('listas: o valor de fábrica está entre as opções', () => {
  const { YTK } = loadShared();
  const lists = YTK.SETTINGS_META.filter((m) => m.options);
  assert.deepEqual(plain(lists.map((m) => m.key)).sort(), ['completeAt', 'dailyGoal', 'focusMinutes']);
  for (const m of lists) assert.ok(m.options().some(([v]) => v === YTK.DEFAULT_SETTINGS[m.key]), m.key);
});

test('ajustes rápidos do ícone: no máximo 5, só liga/desliga', () => {
  const { YTK } = loadShared();
  const quick = YTK.SETTINGS_META.filter((m) => m.quick);
  assert.ok(quick.length >= 4 && quick.length <= 5);
  assert.ok(quick.every((m) => !m.options));
});

test('ícone: usa a aba que já está na aula, depois a da frente, e não interrompe vídeo para abrir o painel', () => {
  const { YTK } = loadShared();
  const tab = (id, o = {}) => ({ id, home: false, videoId: '', playing: false, active: false, ...o });
  const pick = (tabs, vid) => { const r = YTK.pickYouTubeTab(tabs, vid); return r && [r.tab.id, r.ready]; };
  assert.equal(pick([], 'v'), null);
  assert.deepEqual(pick([tab(1, { active: true }), tab(2, { videoId: 'v', playing: true })], 'v'), [2, true]);
  assert.deepEqual(pick([tab(1), tab(2, { active: true, playing: true }), tab(3)], 'v'), [2, false]);
  assert.deepEqual(pick([tab(1, { playing: true, lastAccessed: 9 }), tab(2, { lastAccessed: 1 }), tab(3, { lastAccessed: 5 })], 'v'), [3, false]);
  assert.deepEqual(pick([tab(1, { active: true }), tab(2, { home: true })]), [2, true]);
  assert.equal(pick([tab(1, { active: true, playing: true, videoId: 'v' })]), null);
  assert.equal(YTK.lessonUrl('abc', 'a b&c'), 'https://www.youtube.com/watch?v=abc#ytk-m=a%20b%26c');
  assert.equal(YTK.lessonUrl('abc'), 'https://www.youtube.com/watch?v=abc');
});

test('popup e opções: todo arquivo citado existe', () => {
  for (const page of ['popup.html', 'options.html']) {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    for (const [, f] of html.matchAll(/(?:src|href)="(?!https?:)([^"]+)"/g)) readFileSync(new URL('../' + f, import.meta.url));
  }
});

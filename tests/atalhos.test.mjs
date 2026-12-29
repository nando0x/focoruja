import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const LESSON = { watch: true, lesson: true };
const VIDEO = { watch: true, lesson: false };
const k = (key, extra = {}) => ({ key, code: '', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });

test('N anota em qualquer vídeo (maiúscula do Caps Lock também)', () => {
  assert.equal(YTK.shortcutAction(k('n'), LESSON), 'note');
  assert.equal(YTK.shortcutAction(k('N'), VIDEO), 'note');
});

test('Shift+N é do YouTube (próximo vídeo) e Ctrl/Cmd+N do navegador', () => {
  assert.equal(YTK.shortcutAction(k('N', { shiftKey: true }), LESSON), null);
  assert.equal(YTK.shortcutAction(k('n', { ctrlKey: true }), LESSON), null);
  assert.equal(YTK.shortcutAction(k('n', { metaKey: true }), LESSON), null);
});

test('Alt+→ e Alt+C só em aulas de módulo', () => {
  assert.equal(YTK.shortcutAction(k('ArrowRight', { altKey: true }), LESSON), 'next');
  assert.equal(YTK.shortcutAction(k('c', { altKey: true, code: 'KeyC' }), LESSON), 'done');
  // Option+C no Mac gera "ç": vale pelo código da tecla
  assert.equal(YTK.shortcutAction(k('ç', { altKey: true, code: 'KeyC' }), LESSON), 'done');
  // fora de módulo, Alt+→ continua sendo "avançar" do navegador
  assert.equal(YTK.shortcutAction(k('ArrowRight', { altKey: true }), VIDEO), null);
  assert.equal(YTK.shortcutAction(k('c', { altKey: true, code: 'KeyC' }), VIDEO), null);
});

test('não age digitando, compondo texto, com Alt+Shift ou fora da página do vídeo', () => {
  assert.equal(YTK.shortcutAction(k('n', { editable: true }), LESSON), null);
  assert.equal(YTK.shortcutAction(k('n', { isComposing: true }), LESSON), null);
  assert.equal(YTK.shortcutAction(k('ArrowRight', { altKey: true, shiftKey: true }), LESSON), null);
  assert.equal(YTK.shortcutAction(k('n'), { watch: false, lesson: false }), null);
  assert.equal(YTK.shortcutAction(k('n'), null), null);
  assert.equal(YTK.shortcutAction(null, LESSON), null);
});

test('outras teclas ficam para o YouTube', () => {
  for (const key of ['k', 'j', 'l', 'f', 'm', ' ', 'ArrowRight', 'ArrowLeft', 'c']) {
    assert.equal(YTK.shortcutAction(k(key), LESSON), null, key);
  }
  assert.equal(YTK.shortcutAction(k('ArrowLeft', { altKey: true }), LESSON), null);
});

test('lista de atalhos para a ajuda e ajuste ligado por padrão', async () => {
  assert.deepEqual(JSON.parse(JSON.stringify(YTK.SHORTCUTS.map((s) => s.keys))), ['N', 'Alt+→', 'Alt+C', 'Esc']);
  assert.equal(YTK.DEFAULT_SETTINGS.shortcuts, true);
  assert.ok(YTK.SETTINGS_META.some((m) => m.key === 'shortcuts'));
});

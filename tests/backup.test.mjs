import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 13, 12);
const withProgress = { modules: [], 'p:aaaaaaaaaaa': { t: 10 } };

test('buildBackup leva tudo menos backupInfo', () => {
  const { YTK } = loadShared();
  const all = { settings: { hideShorts: false }, modules: [{ id: 'm' }], 'p:aaaaaaaaaaa': { t: 1 }, backupInfo: { lastAt: 1 } };
  const b = plain(YTK.buildBackup(all, NOW));
  assert.equal(b.app, 'focoruja');
  assert.equal(b.version, 1);
  assert.equal(b.exportedAt, new Date(NOW).toISOString());
  assert.deepEqual(Object.keys(b.data).sort(), ['modules', 'p:aaaaaaaaaaa', 'settings']);
});

test('backupFileName usa a data do dia', () => {
  const { YTK } = loadShared();
  assert.match(YTK.backupFileName(NOW), /^focoruja-backup-2026-12-1[34]\.json$/);
});

test('hasUserData: qualquer módulo, progresso, anotação ou motivo conta', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.hasUserData({}), false);
  assert.equal(YTK.hasUserData({ modules: [{ id: 'pk' }], packState: { pk: 'h' } }), true);
  assert.equal(YTK.hasUserData({ modules: [{ id: 'meu' }], packState: { pk: 'h' } }), true);
  assert.equal(YTK.hasUserData({ 'n:aaaaaaaaaaa': { items: [{ id: 'a', t: 1, text: 'oi' }] } }), true);
  assert.equal(YTK.hasUserData({ 'p:aaaaaaaaaaa': { t: 40 } }), true);
  assert.equal(YTK.hasUserData({ motiva: { why: { pk: 'porque quero' } } }), true);
  // lista vazia ou progresso em branco não é dado: a restauração recusaria esse arquivo
  assert.equal(YTK.hasUserData({ 'n:aaaaaaaaaaa': { items: [] }, 'p:aaaaaaaaaaa': {} }), false);
  assert.equal(YTK.hasUserData(withProgress), true);
});

test('backupStatus avisa depois de 7 dias do último backup', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.backupStatus({ lastAt: NOW - 7 * DAY }, withProgress, NOW).due, false);
  const s = YTK.backupStatus({ lastAt: NOW - 8 * DAY }, withProgress, NOW);
  assert.equal(s.due, true);
  assert.equal(s.days, 8);
  assert.equal(s.lastAt, NOW - 8 * DAY);
});

test('backupStatus sem backup nenhum conta a partir de since', () => {
  const { YTK } = loadShared();
  const s = YTK.backupStatus({ since: NOW - 2 * DAY }, withProgress, NOW);
  assert.equal(s.due, false);
  assert.equal(s.days, null);
  assert.equal(s.lastAt, null);
  assert.equal(YTK.backupStatus({ since: NOW - 10 * DAY }, withProgress, NOW).due, true);
  assert.equal(YTK.backupStatus(null, withProgress, NOW).due, false);
});

test('backupStatus não avisa sem dados seus nem enquanto adiado', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.backupStatus({ lastAt: NOW - 30 * DAY }, { modules: [] }, NOW).due, false);
  assert.equal(YTK.backupStatus({ lastAt: NOW - 30 * DAY, snoozeUntil: NOW + DAY }, withProgress, NOW).due, false);
  assert.equal(YTK.backupStatus({ lastAt: NOW - 30 * DAY, snoozeUntil: NOW - 1 }, withProgress, NOW).due, true);
});

test('backupAgoText', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.backupAgoText(null), 'nunca');
  assert.equal(YTK.backupAgoText(0), 'hoje');
  assert.equal(YTK.backupAgoText(1), 'ontem');
  assert.equal(YTK.backupAgoText(12), 'há 12 dias');
});

test('getBackupInfo grava since na primeira vez e mantém depois', async () => {
  const { YTK, store } = loadShared();
  const a = plain(await YTK.getBackupInfo(NOW));
  assert.deepEqual(a, { since: NOW });
  await YTK.getBackupInfo(NOW + DAY);
  assert.equal(store.backupInfo.since, NOW);
});

test('makeBackup gera o arquivo sem contar como feito; markBackupDone registra a data; snooze adia 3 dias', async () => {
  const { YTK, store } = loadShared();
  store.modules = [{ id: 'meu', title: 'Meu', lessons: [] }];
  store['n:aaaaaaaaaaa'] = { items: [{ text: 'oi' }] };
  await YTK.snoozeBackup(NOW);
  assert.equal(store.backupInfo.snoozeUntil, NOW + 3 * DAY);
  const { name, text, at } = await YTK.makeBackup(NOW);
  assert.equal(name, YTK.backupFileName(NOW));
  const parsed = JSON.parse(text);
  assert.deepEqual(parsed.data.modules, store.modules);
  assert.equal(parsed.data['n:aaaaaaaaaaa'].items[0].text, 'oi');
  assert.equal('backupInfo' in parsed.data, false);
  assert.equal(store.backupInfo.lastAt, undefined, 'só conta depois de salvo');
  assert.equal(store.backupInfo.snoozeUntil, NOW + 3 * DAY);
  await YTK.markBackupDone(at);
  assert.equal(store.backupInfo.lastAt, NOW);
  assert.equal(store.backupInfo.snoozeUntil, 0);
  assert.equal(store.backupInfo.since, NOW);
});

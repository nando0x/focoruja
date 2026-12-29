// Módulos que juntam vários canais: o nome do canal fica em cada aula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));
const ROOT = new URL('../', import.meta.url);
const mixed = {
  id: 'm',
  title: 'Misto',
  channelName: '',
  lessons: [
    { videoId: 'aaaaaaaaaa1', title: 'a', channel: 'Canal Norte' },
    { videoId: 'aaaaaaaaaa2', title: 'b', channel: 'Canal Oeste' },
    { videoId: 'aaaaaaaaaa3', title: 'c', channel: 'Canal Oeste' },
    { videoId: 'aaaaaaaaaa4', title: 'd', channel: ' Canal Sul ' },
    { videoId: 'aaaaaaaaaa5', title: 'e', channel: 'Canal Leste' },
    { videoId: 'aaaaaaaaaa6', title: 'f' }
  ]
};

test('lessonChannel: canal da aula, vazio sem o campo ou quando é o mesmo do módulo', () => {
  assert.equal(YTK.lessonChannel({ channel: 'Canal Oeste' }, { channelName: '' }), 'Canal Oeste');
  assert.equal(YTK.lessonChannel({ channel: '  Canal Norte ' }, {}), 'Canal Norte');
  assert.equal(YTK.lessonChannel({ channel: 'Canal Leste' }, { channelName: 'Canal Leste' }), '');
  // dados antigos: aula sem canal, ou com lixo no campo
  for (const l of [{}, { channel: '' }, { channel: 42 }, { channel: null }, null, undefined]) assert.equal(YTK.lessonChannel(l, {}), '');
});

test('moduleChannels: sem repetir, os com mais aulas primeiro', () => {
  assert.deepEqual(plain(YTK.moduleChannels(mixed)), ['Canal Oeste', 'Canal Norte', 'Canal Sul', 'Canal Leste']);
  assert.deepEqual(plain(YTK.moduleChannels({ lessons: [{ title: 'x' }] })), []);
  assert.deepEqual(plain(YTK.moduleChannels(null)), []);
  assert.deepEqual(plain(YTK.moduleChannels({ lessons: 'nada' })), []);
});

test('moduleChannelsText: linha do cabeçalho do módulo', () => {
  assert.equal(YTK.moduleChannelsText(mixed), 'Aulas de 4 canais: Canal Oeste, Canal Norte, Canal Sul e mais 1');
  assert.equal(YTK.moduleChannelsText(mixed, 4), 'Aulas de 4 canais: Canal Oeste, Canal Norte, Canal Sul e Canal Leste');
  assert.equal(YTK.moduleChannelsText({ lessons: mixed.lessons.slice(0, 2) }), 'Aulas de 2 canais: Canal Norte e Canal Oeste');
  assert.equal(YTK.moduleChannelsText({ lessons: [{ channel: 'Canal Leste' }] }), 'Aulas de Canal Leste');
  // módulo com canal próprio ou sem canal nas aulas (todos os módulos antigos): nada muda
  assert.equal(YTK.moduleChannelsText({ ...mixed, channelName: 'Canal do Módulo' }), '');
  assert.equal(YTK.moduleChannelsText({ lessons: [{ title: 'x' }] }), '');
});

test('moduleCardSub: canal do módulo, ou aulas e canais', () => {
  assert.equal(YTK.moduleCardSub({ channelName: 'Canal Único', lessons: [] }, 20), 'Canal Único');
  assert.equal(YTK.moduleCardSub(mixed, 6), '6 aulas · 4 canais');
  assert.equal(YTK.moduleCardSub({ lessons: [{ channel: 'Canal Leste' }] }, 1), '1 aula');
  assert.equal(YTK.moduleCardSub({ lessons: [] }, 0), '0 aulas');
  assert.equal(YTK.moduleCardSub({ lessons: [{ title: 'x' }, { title: 'y' }] }, 2), '2 aulas');
});

test('módulos de vários canais entram pela sincronização com o canal de cada aula', () => {
  const p = JSON.parse(readFileSync(new URL('tests/harness/pacotes/exemplo-canais.json', ROOT), 'utf8'));
  const r = plain(YTK.syncPackModules([], p.modules, {}, 5));
  assert.equal(r.added, 10);
  assert.equal(r.modules[0].lessons[0].channel, p.modules[0].lessons[0].channel);
  assert.ok(r.modules.every((m) => YTK.moduleChannels(m).length > 1));
  assert.deepEqual(plain(YTK.groupModulesByTrack(r.modules).groups.map((g) => [g.name, g.modules.length])), [['Ciências', 10]]);
});

test('avatarText: inicial do nome, ou o número do módulo numerado', () => {
  assert.equal(YTK.avatarText('10. Projeto final'), '10');
  assert.equal(YTK.avatarText('1. Primeiros passos'), '1');
  assert.equal(YTK.avatarText('3) Terceiro'), '3');
  assert.equal(YTK.avatarText('Joana Silva'), 'J');
  assert.equal(YTK.avatarText('  matemática'), 'M');
  assert.equal(YTK.avatarText('2024 em revista'), '2');
  assert.equal(YTK.avatarText(''), '?');
  assert.equal(YTK.avatarText(null), '?');
});
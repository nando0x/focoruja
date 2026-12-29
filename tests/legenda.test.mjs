import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const { YTK } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));

test('cleanCaption tira marcações e espaços', () => {
  assert.equal(YTK.cleanCaption('  olá   mundo \n '), 'olá mundo');
  assert.equal(YTK.cleanCaption('[Música] vamos começar'), 'vamos começar');
  assert.equal(YTK.cleanCaption('♪ la la ♪'), 'la la');
  assert.equal(YTK.cleanCaption('>> Então, pessoal'), 'Então, pessoal');
  assert.equal(YTK.cleanCaption('certo >> e você?'), 'certo e você?');
  assert.equal(YTK.cleanCaption('- Bom dia'), 'Bom dia');
  // número negativo e intervalo continuam
  assert.equal(YTK.cleanCaption('-5 graus no intervalo [0, 1]'), '-5 graus no intervalo [0, 1]');
  assert.equal(YTK.cleanCaption(null), '');
  assert.equal(YTK.cleanCaption('[Aplausos]'), '');
});

test('captionFromLines junta as linhas visíveis', () => {
  assert.equal(YTK.captionFromLines(['a derivada mede', 'a taxa de variação']), 'a derivada mede a taxa de variação');
  assert.equal(YTK.captionFromLines(['', '[Música]', 'só isso']), 'só isso');
  assert.equal(YTK.captionFromLines([]), '');
  assert.equal(YTK.captionFromLines(undefined), '');
});

test('pushCaption guarda frases e acompanha a legenda que cresce', () => {
  let buf = [];
  buf = YTK.pushCaption(buf, 'a derivada', 1000);
  buf = YTK.pushCaption(buf, 'a derivada mede', 2000);
  buf = YTK.pushCaption(buf, 'a derivada mede', 3000);
  assert.deepEqual(plain(buf), [{ text: 'a derivada mede', at: 3000 }]);
  buf = YTK.pushCaption(buf, 'a taxa de variação', 4000);
  assert.equal(buf.length, 2);
  // texto vazio não entra
  assert.equal(YTK.pushCaption(buf, '   ', 5000).length, 2);
  // só as últimas 12
  let big = [];
  for (let i = 0; i < 20; i++) big = YTK.pushCaption(big, 'frase ' + i + ' x', i);
  assert.equal(big.length, 12);
  assert.equal(big[11].text, 'frase 19 x');
  // não altera a lista recebida
  const orig = [{ text: 'um', at: 1 }];
  YTK.pushCaption(orig, 'dois', 2);
  assert.equal(orig.length, 1);
});

test('pickCaption: a da tela, senão a recente', () => {
  const buf = [{ text: 'frase anterior', at: 10000 }];
  assert.equal(YTK.pickCaption('na tela agora', buf, 11000), 'na tela agora');
  assert.equal(YTK.pickCaption('', buf, 12000), 'frase anterior');
  assert.equal(YTK.pickCaption('', buf, 20000), '');
  assert.equal(YTK.pickCaption('', [], 1), '');
  assert.equal(YTK.pickCaption(null, null, 1), '');
});

test('insertCaption põe a frase entre aspas sem repetir', () => {
  assert.equal(YTK.insertCaption('', 'a derivada mede'), '“a derivada mede” ');
  assert.equal(YTK.insertCaption('minha ideia  ', 'a derivada mede'), 'minha ideia\n“a derivada mede” ');
  const once = YTK.insertCaption('', 'a derivada mede');
  assert.equal(YTK.insertCaption(once, 'a derivada mede'), once);
  assert.equal(YTK.insertCaption('texto', ''), 'texto');
  assert.equal(YTK.insertCaption('texto', '[Música]'), 'texto');
});

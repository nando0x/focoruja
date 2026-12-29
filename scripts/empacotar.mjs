// Monta dist/focoruja-<versão>.zip só com o que a extensão precisa para rodar. Sem dependências.
//   node scripts/empacotar.mjs                              → só o zip
//   node scripts/empacotar.mjs --tag v2.0.0 --notas n.md    → confere a tag e grava as notas da versão (CHANGELOG.md)
// O manifest fica na raiz do zip, como a Chrome Web Store pede. A mesma pasta gera sempre o mesmo arquivo.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { crc32, deflateRawSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ITENS = ['manifest.json', 'popup.html', 'popup.js', 'options.html', 'options.js', 'pages.css', 'src', 'icons', 'modulos', 'LICENSE'];
const DATA = 0x21; // 1/1/1980, a menor data de um zip: fixa, para o arquivo não mudar a cada vez

const { values: opt } = parseArgs({ options: { tag: { type: 'string' }, notas: { type: 'string' } } });
const ler = (f) => readFileSync(join(ROOT, f));
const sair = (msg) => {
  console.error('ERRO ' + msg);
  process.exit(1);
};

function listar(item) {
  if (!statSync(join(ROOT, item)).isDirectory()) return [item];
  return readdirSync(join(ROOT, item))
    .filter((f) => !f.startsWith('.') && f !== 'Thumbs.db')
    .sort()
    .flatMap((f) => listar(item + '/' + f));
}

function zipar(arquivos) {
  const partes = [];
  const indice = [];
  let pos = 0;
  for (const { nome, dados } of arquivos) {
    const n = Buffer.from(nome, 'utf8');
    const corpo = deflateRawSync(dados, { level: 9 });
    const comum = Buffer.alloc(26); // campos iguais no cabeçalho do arquivo e no índice
    comum.writeUInt16LE(20, 0); // versão mínima para abrir
    comum.writeUInt16LE(0x0800, 2); // nomes em UTF-8
    comum.writeUInt16LE(8, 4); // deflate
    comum.writeUInt16LE(DATA, 8);
    comum.writeUInt32LE(crc32(dados), 10);
    comum.writeUInt32LE(corpo.length, 14);
    comum.writeUInt32LE(dados.length, 18);
    comum.writeUInt16LE(n.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), comum, n, corpo]);
    const fim = Buffer.alloc(14);
    fim.writeUInt32LE((0o100644 << 16) >>> 0, 6); // arquivo comum, leitura para todos
    fim.writeUInt32LE(pos, 10);
    indice.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x03', 'latin1'), comum, fim, n]));
    partes.push(local);
    pos += local.length;
  }
  const dir = Buffer.concat(indice);
  const rodape = Buffer.alloc(22);
  rodape.write('PK\x05\x06', 0, 'latin1');
  rodape.writeUInt16LE(arquivos.length, 8);
  rodape.writeUInt16LE(arquivos.length, 10);
  rodape.writeUInt32LE(dir.length, 12);
  rodape.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, dir, rodape]);
}

// O trecho do CHANGELOG entre "## <versão> (data)" e o próximo "## ".
function notasDaVersao(versao) {
  const linhas = ler('CHANGELOG.md').toString('utf8').split(/\r?\n/);
  const i = linhas.findIndex((l) => l.startsWith('## ') && l.slice(3).split(' ')[0] === versao);
  if (i < 0) return '';
  const resto = linhas.slice(i + 1);
  const f = resto.findIndex((l) => l.startsWith('## '));
  return (f < 0 ? resto : resto.slice(0, f)).join('\n').trim();
}

const versao = JSON.parse(ler('manifest.json')).version;
const doPacote = JSON.parse(ler('package.json')).version;
if (doPacote !== versao) sair(`manifest.json diz ${versao} e package.json diz ${doPacote}`);
if (opt.tag !== undefined && opt.tag !== 'v' + versao) sair(`a tag ${opt.tag} não bate com o manifest (v${versao})`);
if (opt.notas !== undefined) {
  const notas = notasDaVersao(versao);
  if (!notas) sair(`CHANGELOG.md não tem notas da versão ${versao}`);
  writeFileSync(opt.notas, notas + '\n');
}

const arquivos = ITENS.flatMap(listar).map((nome) => ({ nome, dados: ler(nome) }));
const saida = join('dist', `focoruja-${versao}.zip`);
const zip = zipar(arquivos);
mkdirSync(join(ROOT, 'dist'), { recursive: true });
writeFileSync(join(ROOT, saida), zip);
console.log(`${saida.replace(/\\/g, '/')}: ${arquivos.length} arquivos, ${(zip.length / 1024).toFixed(0)} KB`);

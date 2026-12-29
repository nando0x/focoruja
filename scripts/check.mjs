// Checagem rápida: sintaxe de todos os .js, manifest válido e pacotes de módulos consistentes.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

let fail = 0;
const ok = (m) => console.log('ok   ' + m);
const bad = (m) => { console.log('ERRO ' + m); fail++; };

const js = ['popup.js', 'options.js', ...readdirSync('src').filter((f) => f.endsWith('.js')).map((f) => join('src', f))];
for (const f of js) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); ok(f); }
  catch (e) { bad(f + '\n' + e.stderr); }
}

const man = JSON.parse(readFileSync('manifest.json', 'utf8'));
const files = [man.action?.default_popup, man.options_page, ...man.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])]),
  ...Object.values(man.icons || {})].filter(Boolean);
for (const f of files) { try { readFileSync(f); } catch { bad('manifest aponta para arquivo inexistente: ' + f); } }
ok('manifest ' + man.version);

const packFiles = readdirSync('modulos').filter((x) => x.endsWith('.json') && x !== 'index.json');
const index = JSON.parse(readFileSync('modulos/index.json', 'utf8'));
const listed = [...(index.packs || [])].sort().join(',');
if (listed !== [...packFiles].sort().join(',')) bad('modulos/index.json não lista exatamente os pacotes da pasta: ' + listed);
else ok('modulos/index.json: ' + packFiles.length + ' pacotes');
const allIds = new Map();

for (const f of packFiles) {
  const p = JSON.parse(readFileSync(join('modulos', f), 'utf8'));
  const seen = new Set(); let n = 0;
  if (!['focoruja', 'youtube-estudos'].includes(p.app) || !Array.isArray(p.modules)) { bad(f + ': formato inválido'); continue; }
  for (const m of p.modules) for (const l of m.lessons) {
    n++;
    if (!/^[\w-]{11}$/.test(l.videoId)) bad(`${f}: id inválido ${l.videoId}`);
    if (!l.title) bad(`${f}: aula sem título ${l.videoId}`);
    if (seen.has(l.videoId)) bad(`${f}: vídeo repetido ${l.videoId}`);
    seen.add(l.videoId);
  }
  for (const m of p.modules) {
    if (allIds.has(m.id)) bad(`id de módulo repetido entre pacotes: ${m.id} (${allIds.get(m.id)} e ${f})`);
    allIds.set(m.id, f);
  }
  ok(`${f}: ${p.modules.length} módulos, ${n} aulas`);
}
process.exit(fail ? 1 : 0);

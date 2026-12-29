// Teste do backup automático com a extensão de verdade: a versão instalada SEM a permissão "downloads" se
// recarrega sozinha com o manifest novo e continua ligada, com os mesmos dados; a cópia aparece na pasta de
// downloads (temporária) e é restaurável; restaurar, apagar e desfazer; o ícone reaproveita a aba do YouTube.
// Uso: npm run e2e:backup
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep } from './lib.mjs';
import { copyCurrent, copyOld, makeRig, waitFor } from './extensao.mjs';

let failures = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'ERRO'} ${label}${ok ? '' : `: veio ${JSON.stringify(got)}, esperado ${JSON.stringify(want)}`}`);
};

const SEED = {
  'n:AAAAAAAAAAA': { title: 'Minha aula', author: '', items: [{ id: 'n1', t: 65, text: 'Anotação com “aspas”, — e 😀', at: 1700000000000 }] },
  'p:AAAAAAAAAAA': { t: 100, d: 100, done: true, doneAt: 1700000000000, at: 1700000000000, w: 90 },
  stats: { days: { '2026-12-01': 1800 } },
  reviews: { n1: { stage: 2, at: 1700000000000 } },
  settings: { hideShorts: false, dailyGoal: 45 }
};
// tudo menos o que é deste navegador e o que muda sozinho
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
const mine = (all) => JSON.stringify(sortKeys(Object.fromEntries(Object.entries(all).filter(([k]) => !['backupInfo', 'undo', 'dataGen', 'news', 'view', 'focus'].includes(k)))));

async function scenario(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  console.log(`\n# ${name}`);
  const rig = makeRig();
  try {
    await fn(rig);
  } catch (err) {
    failures++;
    console.log('ERRO ' + err.message);
  } finally {
    await rig.cleanup();
  }
}

// clica em "Fazer backup" numa página já aberta e devolve o aviso; antes, põe a data do último backup lá atrás
const OLD = 1700000000000;
async function manualBackup(rig, id, page) {
  await rig.inPage(`chrome-extension://${id}/options.html`, `chrome.storage.local.get('backupInfo').then(({ backupInfo: b }) => chrome.storage.local.set({ backupInfo: { ...b, lastAt: ${OLD} } })).then(() => 1)`);
  await page.eval(`document.querySelectorAll('.ytk-toast').forEach((t) => t.remove()); document.querySelector('.ytk-backup-now').click(); true`);
  const toast = await waitFor(() => page.eval(`(document.querySelector('.ytk-toast') || {}).textContent || ''`), 15000, 'aviso do backup manual');
  await sleep(500);
  return { toast, counted: (await storage(rig, id)).backupInfo.lastAt > OLD };
}
const manualFiles = (rig) => rig.files().filter((f) => /^focoruja-backup-/.test(f));

const storage = (rig, id) => rig.inPage(`chrome-extension://${id}/options.html`, 'chrome.storage.local.get(null)');
async function installOld(rig) {
  const from = copyOld(rig.ext);
  await rig.start();
  const id = await rig.load();
  // a 1.21 aplicava os módulos prontos sozinha; a atual espera a pessoa escolher
  if (!/^v\d/.test(from)) await rig.inPage(`chrome-extension://${id}/options.html`, `chrome.runtime.sendMessage({ type: 'ytk-packs' }).then((r) => chrome.runtime.sendMessage({ type: 'ytk-packs-add', tracks: r.tracks.map((t) => t.name) })).then(() => 1)`);
  await waitFor(async () => ((await storage(rig, id)).modules || []).length > 0, 30000, 'pacotes da versão antiga');
  await rig.inPage(`chrome-extension://${id}/options.html`, `chrome.storage.local.set(${JSON.stringify(SEED)}).then(() => 1)`);
  const before = await storage(rig, id);
  const info = await rig.info(id);
  check(`instalada: ${from}, ligada e sem permissão de downloads`, [info.state, info.permissions], ['ENABLED', []]);
  return { id, before };
}
async function checkUpdated(rig, id, before) {
  const info = await rig.info(id);
  check('continua ligada, sem motivo para desligar', [info.state, info.reasons], ['ENABLED', []]);
  check('com a permissão nova', info.permissions.length, 1);
  console.log('     permissão mostrada: ' + info.permissions.join(', '));
  check('sem erros no manifest nem no service worker', info.errors, []);
  check('mesmo ID e mesmos dados', mine(await storage(rig, id)) === mine(before), true);
}

await scenario('atualização com o navegador aberto (a extensão se recarrega sozinha)', async (rig) => {
  const { id, before } = await installOld(rig);
  check('nenhum arquivo antes da atualização', rig.files(), []);
  copyCurrent(rig.ext); // o merge na pasta carregada
  const t0 = Date.now();
  await waitFor(async () => (await rig.info(id)).permissions.length || (await rig.info(id)).state !== 'ENABLED', 150000, 'recarregar sozinha');
  console.log(`     recarregou em ${Math.round((Date.now() - t0) / 1000)} s`);
  await checkUpdated(rig, id, before);

  // a cópia sai sozinha
  const [file] = await waitFor(async () => rig.files().length && rig.files(), 20000, 'arquivo do backup automático');
  check('um arquivo só, na pasta Focoruja', [rig.files().length, /^Focoruja\/automatico-\w{4}-\d-[a-z]+\.json$/.test(file)], [1, true]);
  const read = () => JSON.parse(readFileSync(join(rig.dl, file), 'utf8'));
  check('o arquivo tem todos os dados', mine(read().data) === mine(before), true);
  const O = `chrome-extension://${id}/options.html`;
  check('nada fica no histórico de downloads', await rig.inPage(O, 'chrome.downloads.search({}).then((l) => l.length)'), 0);
  const info = (await storage(rig, id)).backupInfo;
  check('a data do último backup foi atualizada', [Date.now() - info.lastAt < 120000, info.auto.error], [true, '']);

  // outro dia: mudança grava por cima do mesmo arquivo; sem mudança, não grava
  await rig.inPage(O, `chrome.storage.local.get('backupInfo').then(({ backupInfo: b }) => { b.auto.day = '2000-01-01'; return chrome.storage.local.set({ backupInfo: b }); }).then(() => YTK.addNote('BBBBBBBBBBB', { t: 5, text: 'do dia seguinte' })).then(() => 1)`);
  await waitFor(() => read().data['n:BBBBBBBBBBB'], 15000, 'cópia do dia seguinte');
  check('no dia seguinte troca a cópia, sem criar "(1)"', rig.files(), [file]);

  // tela de opções: apagar tudo, recuperar, restaurar o arquivo automático e desfazer
  const p = await rig.open(O);
  await sleep(1500);
  const full = mine(await storage(rig, id));
  const dialog = () => p.eval(`(document.querySelector('.ytk-dialog') || {}).innerText || ''`);
  const click = (sel) => p.eval(`document.querySelector(${JSON.stringify(sel)}).click(); true`);
  const confirmIt = async () => { await click('.ytk-dialog .ytk-modal-foot button:last-child'); await sleep(1200); };
  await click('.ytk-wipe');
  check('apagar pede confirmação', /cópia fica guardada por 7 dias/.test(await dialog()), true);
  await confirmIt();
  const wiped = await storage(rig, id);
  check('apagou, com os ajustes no lugar', [wiped.modules, wiped.settings.dailyGoal, !!wiped.undo], [undefined, 45, true]);
  // dia novo com os dados apagados: a cópia boa não é trocada por uma vazia
  await p.eval(`chrome.storage.local.get('backupInfo').then(({ backupInfo: b }) => { b.auto.day = '2000-01-01'; return chrome.storage.local.set({ backupInfo: b }); }).then(() => YTK.setSettings({ resume: true })).then(() => 1)`);
  await sleep(2500);
  check('cópia vazia não passa por cima', !!read().data.modules, true);
  await p.eval(`YTK.setSettings({ resume: true }).then(() => 1)`);
  await click('.ytk-undo');
  await sleep(1200);
  check('recuperar traz tudo de volta', mine(await storage(rig, id)) === full, true);
  await p.eval(`YTK.wipeData().then(() => 1)`);
  await p.eval(`document.querySelector('.ytk-restore').click(); true`);
  const text = readFileSync(join(rig.dl, file), 'utf8');
  await p.eval(`(() => { const i = document.querySelector('input.ytk-file'); const d = new DataTransfer(); d.items.add(new File([${JSON.stringify(text)}], 'automatico.json')); i.files = d.files; i.dispatchEvent(new Event('change')); return true; })()`);
  await sleep(1000);
  check('resumo antes de restaurar', /Aulas concluídas\s+1\s+0/.test(await dialog()) && /Anotações\s+2\s+0/.test(await dialog()), true);
  await confirmIt();
  check('o arquivo automático restaura tudo', mine(await storage(rig, id)) === mine(JSON.parse(text).data), true);
  let m = await manualBackup(rig, id, p);
  check('backup manual nas opções: arquivo salvo e contado', [/^Backup baixado/.test(m.toast), m.counted, manualFiles(rig).length], [true, true, 1]);
  await p.close();

  // ícone: com o YouTube aberto, não abre outra aba (usa o youtube.com de verdade, sem login)
  const yt = await rig.open('https://www.youtube.com/');
  await waitFor(() => yt.eval(`!!document.querySelector('.ytk-tabs')`), 40000, 'painel no youtube.com');
  await yt.eval(`[...document.querySelectorAll('.ytk-tabs button')].find((b) => b.textContent.trim() === 'Ajustes').click(); true`);
  await waitFor(() => yt.eval(`!!document.querySelector('.ytk-backup-now')`), 10000, 'aba Ajustes');
  // a página registra as conquistas (motiva) ao abrir: espera, para comparar o arquivo com os mesmos dados
  await waitFor(async () => (await storage(rig, id)).motiva, 15000, 'conquistas registradas');
  const first = manualFiles(rig);
  m = await manualBackup(rig, id, yt);
  check('backup manual na página do YouTube: o service worker confirma', [/^Backup baixado/.test(m.toast), m.counted, manualFiles(rig).length], [true, true, 2]);
  check('o arquivo manual tem todos os dados', mine(JSON.parse(readFileSync(join(rig.dl, manualFiles(rig).find((f) => !first.includes(f))), 'utf8')).data) === mine(await storage(rig, id)), true);
  const pages = async () => (await rig.http('/json')).filter((t) => t.type === 'page' && /youtube\.com/.test(t.url));
  const pop = await rig.open(`chrome-extension://${id}/popup.html`);
  await waitFor(() => pop.eval(`!!document.querySelector('.pop-next')`), 10000, 'ícone');
  const target = await pop.eval(`YTK.getAll().then((d) => { const t = YTK.nextLesson(d.modules, d.progress); return [t.l.videoId, t.m.id]; })`);
  await pop.eval(`document.querySelector('.pop-next').click(); true`);
  const there = await waitFor(async () => { const l = await pages(); return l.some((t) => t.url.includes('/watch?v=' + target[0])) && l; }, 20000, 'aula aberta pelo ícone');
  check('o ícone abre a aula na aba que já existia', there.length, 1);
  await waitFor(() => yt.eval(`sessionStorage.getItem('ytk-ctx') === ${JSON.stringify(target[1])} && !location.hash`), 15000, 'módulo da aula');
  check('com o módulo certo e o endereço limpo', true, true);
});

await scenario('atualização com o navegador fechado', async (rig) => {
  const { id, before } = await installOld(rig);
  // carregada pelo DevTools, a extensão só entra na lista salva do perfil depois de uma recarga (ainda na versão antiga)
  await rig.inPage('chrome://extensions', `new Promise((r) => chrome.developerPrivate.reload('${id}', { failQuietly: true }, () => r(1)))`);
  await sleep(4000);
  await rig.stop();
  check('no perfil, como em "Carregar sem compactação"', rig.saved(id), { location: 4, permissions: ['alarms', 'storage', 'unlimitedStorage'] });
  copyCurrent(rig.ext);
  await rig.start();
  await sleep(4000);
  const info = await rig.info(id);
  check('continua ligada, com os mesmos dados', [info.state, info.reasons, mine(await storage(rig, id)) === mine(before)], ['ENABLED', [], true]);
  // o Chromium pode manter o service worker antigo guardado no perfil: abrir o ícone troca por ele o novo
  const O = `chrome-extension://${id}/options.html`;
  const fresh = () => rig.inPage(O, `chrome.runtime.sendMessage({ type: YTK.PING_MSG }).then((r) => !!r, () => false)`);
  console.log('     service worker novo antes de abrir o ícone: ' + (await fresh()));
  const pop = await rig.open(`chrome-extension://${id}/popup.html`);
  await sleep(2500);
  await pop.close();
  await waitFor(fresh, 20000, 'service worker novo');
  await checkUpdated(rig, id, before);
  await waitFor(async () => rig.files().length, 20000, 'arquivo do backup automático');
  check('a cópia sai ao abrir o navegador', rig.files().length, 1);
  const kept = rig.files();

  // navegador que pergunta onde salvar cada arquivo: o automático para e explica
  await rig.stop();
  rig.setPrompt(true);
  await rig.start();
  await sleep(2000);
  check('com "perguntar onde salvar": percebe e para', await rig.inPage(O, `chrome.runtime.sendMessage({ type: YTK.AUTO_BACKUP_MSG }).then((r) => r.result)`), 'ask');
  check('e explica nos ajustes', /automático está parado.*Perguntar onde salvar/s.test(await rig.inPage(O, `document.querySelector('.ytk-backup-row').innerText`)), true);
  // o Chromium cria um arquivo temporário enquanto pergunta, e o apaga logo depois
  await waitFor(() => rig.files().length < 2, 5000, 'arquivo temporário apagado');
  check('sem perder a cópia que já existia', rig.files(), kept);

  // aqui o navegador cancela a janela "Salvar como" sozinho, como quem aperta Cancelar
  for (const [name, url] of [['opções', O], ['página do YouTube', 'https://www.youtube.com/']]) {
    const page = await rig.open(url);
    if (url !== O) {
      await waitFor(() => page.eval(`!!document.querySelector('.ytk-tabs')`), 40000, 'painel no youtube.com');
      await page.eval(`[...document.querySelectorAll('.ytk-tabs button')].find((b) => b.textContent.trim() === 'Ajustes').click(); true`);
    }
    await waitFor(() => page.eval(`!!document.querySelector('.ytk-backup-now')`), 10000, 'botão de backup');
    const r = await manualBackup(rig, id, page);
    check(`backup manual cancelado (${name}): avisa e não conta como feito`, [/^Backup cancelado/.test(r.toast), r.counted, rig.files().length], [true, false, 1]);
    await page.close();
  }
});

console.log(failures ? `\n${failures} falha(s)` : '\ntudo certo');
process.exit(failures ? 1 : 0);

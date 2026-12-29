// Focoruja: service worker.
// 1) Módulos prontos: os pacotes listados em modulos/index.json (vazio de fábrica) entram e se atualizam sozinhos.
//    Numa instalação nova eles esperam: as boas-vindas do painel perguntam quais trilhas entram, e o
//    pedido volta para cá (choosePacks). Só este arquivo grava módulos de pacotes, um pedido por vez.
// 2) Modo desenvolvedor (extensão carregada sem compactação): a cada 30 s compara os arquivos
//    da pasta; se mudaram (e a mudança se firmou), recarrega a extensão. As abas do YouTube
//    percebem e recarregam numa hora que não atrapalha (ver watchOrphan em content.js).
// 3) Identidade da aba: responde à página do YouTube com o id da aba (vez no "Só 10 minutos").
// 4) Backup automático: uma cópia por dia em que houve mudança, em Downloads/Focoruja.
importScripts('shared.js');

const ALARM = 'ytk-dev-watch';
const PACK_INDEX = 'modulos/index.json';
// Arquivos vigiados que não estão no manifest. Não apagar nenhum destes da pasta: a versão instalada procura
// todos eles, e se um faltar ela nunca mais se recarrega sozinha.
const EXTRA_FILES = ['popup.js', 'options.js', 'pages.css', 'src/settings-ui.js', 'src/tema.js'];

async function fetchText(path) {
  const r = await fetch(chrome.runtime.getURL(path), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.text();
}

async function packFiles() {
  try {
    const index = JSON.parse(await fetchText(PACK_INDEX));
    return Array.isArray(index.packs) ? index.packs : [];
  } catch {
    return [];
  }
}

async function readPacks() {
  const packModules = [];
  for (const f of await packFiles()) {
    try {
      const pack = JSON.parse(await fetchText('modulos/' + f));
      if (pack && YTK.isOurApp(pack.app) && Array.isArray(pack.modules)) packModules.push(...pack.modules);
    } catch (err) {
      console.warn('[Focoruja] pacote ignorado:', f, err);
    }
  }
  return packModules;
}

// A sincronização e a escolha das trilhas usam a mesma trava de updateModules: uma nunca grava por
// cima da outra, nem do botão "+ Estudos" ou das outras páginas da extensão.
const inPackQueue = (fn) => YTK.withLock('ytk-modules', fn);

function syncPacks() {
  return inPackQueue(async () => {
    const settings = await YTK.getSettings();
    if (!settings.autoPacks) return null;
    const packModules = await readPacks();
    if (!packModules.length) return null;
    const all = await chrome.storage.local.get(null);
    const mode = YTK.packMode(all);
    if (mode === 'wait') return null; // instalação nova: espera a escolha nas boas-vindas
    const tracks = mode === 'all' ? null : mode;
    const r = YTK.syncPackModules(Array.isArray(all.modules) ? all.modules : [], packModules, all.packState || {}, Date.now(), tracks);
    if (r.added || r.updated) await YTK.saveModules(r.modules);
    await chrome.storage.local.set({ packState: r.state });
    return r;
  });
}

// Instalação nova e vazia: marca que as trilhas ainda não foram escolhidas. Sem a marca, um módulo
// criado antes da escolha pareceria "quem já usa" e traria todos os pacotes.
function markInstall() {
  return inPackQueue(async () => {
    const all = await chrome.storage.local.get(null);
    if (YTK.needsWelcome(all) && !all.packChoice) await chrome.storage.local.set({ packChoice: { pending: true, at: Date.now() } });
  });
}

// Trilhas prontas para o painel mostrar (nas boas-vindas e em "Trilhas prontas").
async function packList() {
  const packModules = await readPacks();
  return YTK.packCatalog(packModules, await YTK.getModules());
}

// Entram as trilhas pedidas. Tudo numa gravação só: módulos, versões aplicadas e a escolha.
function choosePacks(tracks) {
  return inPackQueue(async () => {
    const want = (Array.isArray(tracks) ? tracks : []).filter((t) => typeof t === 'string');
    const packModules = await readPacks();
    if (want.length && !packModules.length) throw new Error('pacotes não encontrados');
    const all = await chrome.storage.local.get(null);
    const mode = YTK.packMode(all);
    const r = YTK.addPackTracks(Array.isArray(all.modules) ? all.modules : [], packModules, all.packState || {}, want);
    const data = { modules: r.modules, packState: r.state };
    // quem já usava continua recebendo tudo o que é novo: não vira lista de trilhas escolhidas
    if (mode !== 'all') data.packChoice = { tracks: [...new Set([...(mode === 'wait' ? [] : mode), ...want])], at: Date.now() };
    await chrome.storage.local.set(data);
    return { added: r.added };
  });
}

async function isDevInstall() {
  try {
    const self = await chrome.management.getSelf();
    return self.installType === 'development';
  } catch {
    return false;
  }
}

async function watchedFiles() {
  const man = JSON.parse(await fetchText('manifest.json'));
  const files = new Set(['manifest.json', PACK_INDEX, ...EXTRA_FILES]);
  for (const cs of man.content_scripts || []) [...(cs.js || []), ...(cs.css || [])].forEach((f) => files.add(f));
  if (man.background && man.background.service_worker) files.add(man.background.service_worker);
  if (man.action && man.action.default_popup) files.add(man.action.default_popup);
  if (man.options_page) files.add(man.options_page);
  for (const f of await packFiles()) files.add('modulos/' + f);
  return [...files].map((f) => f.replace(/^\.?\//, ''));
}

async function snapshot() {
  const files = await watchedFiles();
  const parts = [];
  for (const f of files) parts.push(f + '\n' + (await fetchText(f)));
  return YTK.hashString(parts.join('\u0000'));
}

async function setBaseline() {
  try {
    const h = await snapshot();
    await chrome.storage.session.set({ devBase: h, devLast: h });
  } catch {
    await chrome.storage.session.remove(['devBase', 'devLast']);
  }
}

async function devTick() {
  const settings = await YTK.getSettings();
  if (!settings.devAutoReload) return;
  let h;
  try {
    h = await snapshot();
  } catch {
    return; // arquivo sumiu por um instante (ex.: no meio de um merge): tenta de novo na próxima
  }
  const { devBase, devLast } = await chrome.storage.session.get(['devBase', 'devLast']);
  const action = YTK.devReloadDecision(devBase, devLast, h);
  if (action === 'reload') {
    console.info('[Focoruja] arquivos mudaram, recarregando a extensão');
    chrome.runtime.reload();
    return;
  }
  if (action === 'base') await chrome.storage.session.set({ devBase: h, devLast: h });
  else await chrome.storage.session.set({ devLast: h });
}

// ---------- backup automático ----------
function isBrave() {
  try {
    const brands = (navigator.userAgentData && navigator.userAgentData.brands) || [];
    return !!navigator.brave || brands.some((b) => /brave/i.test(b.brand));
  } catch {
    return false;
  }
}

// Liga ou esconde o aviso de downloads do navegador (ver saveFile). Outra extensão pode ter mandado nele antes.
async function downloadsUi(enabled) {
  try {
    await chrome.downloads.setUiOptions({ enabled });
  } catch {}
}

function dataUrl(text) {
  const bytes = new TextEncoder().encode(text);
  const parts = [];
  for (let i = 0; i < bytes.length; i += 32768) parts.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
  return { url: 'data:application/json;charset=utf-8;base64,' + btoa(parts.join('')), size: bytes.length };
}

// Grava `text` em Downloads/<file>, trocando o arquivo que houver. Devolve 'ok', 'ask' ou 'fail'.
// O aviso de downloads fica escondido durante a gravação (cerca de 1 s) e o item sai do histórico: sem isso
// a bolha de downloads abria por cima da página todo dia.
async function saveFile(file, text, { tries = 100, waitMs = 100, askMs = 3000 } = {}) {
  const { url, size } = dataUrl(text);
  await downloadsUi(false);
  try {
    const id = await chrome.downloads.download({ url, filename: file, conflictAction: 'overwrite', saveAs: false });
    for (let i = 0; i < tries; i++) {
      const [d] = await chrome.downloads.search({ id });
      if (!d) return 'fail';
      if (d.state === 'complete') {
        await chrome.downloads.erase({ id }).catch(() => {});
        return d.fileSize === size ? 'ok' : 'fail';
      }
      if (d.state === 'interrupted') {
        await chrome.downloads.erase({ id }).catch(() => {});
        // sem janela aberta ninguém cancela um download tão curto: foi a pergunta de onde salvar
        return d.error === 'USER_CANCELED' ? 'ask' : 'fail';
      }
      // parado sem nome de arquivo: o navegador está com a janela "Salvar como" aberta
      if (!d.filename && i * waitMs >= askMs) return 'ask';
      await new Promise((r) => setTimeout(r, waitMs));
    }
    return 'fail';
  } catch (err) {
    console.warn('[Focoruja] backup automático falhou:', err);
    return 'fail';
  } finally {
    await downloadsUi(true);
  }
}

// Uma tentativa por vez. { result: 'ok' | 'ask' | 'fail' | 'perm' | 'confirm' | 'empty' | 'same' | 'skip' }
let autoRunning = null;
function autoBackup(force = false) {
  if (autoRunning) return autoRunning;
  autoRunning = runAutoBackup(force).finally(() => (autoRunning = null));
  return autoRunning;
}

async function runAutoBackup(force) {
  const { settings, backupInfo } = await chrome.storage.local.get(['settings', 'backupInfo']);
  const enabled = !settings || settings.autoBackup !== false;
  if (!force && !YTK.autoBackupDue(backupInfo, enabled)) return { result: 'skip' };
  // com a trava: durante uma restauração, espera os dados ficarem inteiros
  const plan = await YTK.withLock('ytk-data', async () =>
    YTK.autoBackupPlan(await chrome.storage.local.get(null), { api: !!chrome.downloads, brave: isBrave(), force }));
  if (plan.action !== 'save') {
    await YTK.saveAutoBackup(plan.auto);
    return { result: plan.action };
  }
  const result = await saveFile(plan.file, plan.text);
  if (result === 'ok') await YTK.saveAutoBackup(plan.auto, true);
  else await YTK.saveAutoBackup((old) => ({ ...old, id: plan.auto.id, ok: result === 'ask' ? false : old.ok, error: result, failAt: Date.now() }));
  return { result, file: plan.file };
}

// Arquivos trocados com o navegador fechado: ao abrir, o Chromium lê o manifest e as páginas novas, mas pode
// continuar com o service worker antigo guardado no perfil. Compara o código que está rodando com o da pasta.
async function isStale() {
  const disk = (await fetchText('src/background.js')) + (await fetchText('src/shared.js'));
  return [...Object.values(self.__ytkBackground), ...Object.values(YTK)].some((f) => typeof f === 'function' && !disk.includes(f.toString()));
}

// Só ao abrir o navegador (a recarga não passa por aqui de novo, então não há como entrar em ciclo).
async function startup() {
  if ((await isDevInstall()) && (await isStale().catch(() => false))) chrome.runtime.reload();
  else await setup();
}

async function setup() {
  await syncPacks().catch((err) => console.warn('[Focoruja] sincronização dos pacotes falhou:', err));
  if (await isDevInstall()) {
    await setBaseline();
    await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  } else {
    await chrome.alarms.clear(ALARM);
  }
  await YTK.getUndo(); // apaga a cópia de "desfazer" vencida
  await autoBackup().catch((err) => console.warn('[Focoruja] backup automático falhou:', err));
}

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details && details.reason === 'install') await markInstall().catch(() => {});
  setup();
});
chrome.runtime.onStartup.addListener(() => startup());
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) devTick().catch(() => {});
});
// Identidade estável da aba (Só 10 minutos): a página do YouTube pergunta e recebe 'tab:<id>'.
// Recarregar a página mantém o id da aba, então a vez no combinado não se perde no F5.
function onMessage(msg, sender, sendResponse) {
  if (msg && msg.type === YTK.PING_MSG) {
    sendResponse({ ok: true });
    return false;
  }
  // Frase do fim de aula com a página fechando: ela não vive até a vez de gravar chegar
  if (msg && msg.type === YTK.NOTE_MSG) {
    YTK.addNote(String(msg.videoId), msg.note || {}).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  // "Ligar agora" e "Tentar de novo": pedido por um clique
  if (msg && msg.type === YTK.AUTO_BACKUP_MSG) {
    autoBackup(true).then(sendResponse, () => sendResponse({ result: 'fail' }));
    return true;
  }
  // Backup feito na página do YouTube, que não tem chrome.downloads: ela pergunta se o arquivo foi mesmo salvo
  if (msg && msg.type === YTK.DOWNLOAD_STATE_MSG) {
    YTK.downloadState(String(msg.url), msg.size).then((state) => sendResponse({ state }), () => sendResponse({ state: 'none' }));
    return true;
  }
  if (msg && (msg.type === 'ytk-packs' || msg.type === 'ytk-packs-add')) {
    const job = msg.type === 'ytk-packs' ? packList().then((tracks) => ({ tracks })) : choosePacks(msg.tracks);
    job.then((r) => sendResponse({ ok: true, ...r }), (err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));
    return true; // responde depois
  }
  if (!msg || msg.type !== YTK.TAB_ID_MSG) return false;
  sendResponse({ id: YTK.tabOwnerId(sender && sender.tab ? sender.tab.id : undefined) });
  return false;
}
chrome.runtime.onMessage.addListener(onMessage);
// Vez de gravar pedida por uma página do YouTube (ver REMOTE_LOCKS em shared.js).
chrome.runtime.onConnect.addListener(YTK.serveLock);

chrome.storage.onChanged.addListener((changes, area) => {
  // Ligou "Carregar pacotes da pasta modulos/": sincroniza na hora.
  if (area === 'local' && changes.settings) {
    const a = changes.settings.oldValue || {};
    const b = changes.settings.newValue || {};
    if (b.autoPacks !== false && a.autoPacks === false) syncPacks().catch(() => {});
    // Ligou o backup automático: grava na hora (quem clicou vê se o navegador perguntar onde salvar).
    if (b.autoBackup !== false && a.autoBackup === false) {
      autoBackup(true).catch(() => {});
      return;
    }
  }
  // Primeira mudança do dia: guarda a cópia.
  if (area === 'local' && Object.keys(changes).some((k) => YTK.AUTO_KEY_RE.test(k))) autoBackup().catch(() => {});
});

// Para os testes (tests/background.test.mjs).
self.__ytkBackground = { syncPacks, choosePacks, packList, markInstall, devTick, setBaseline, snapshot, watchedFiles, setup, startup, onMessage, autoBackup, saveFile };

// Se o service worker parou no meio de uma gravação, o aviso de downloads volta aqui.
if (chrome.downloads) downloadsUi(true);

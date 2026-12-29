// Focoruja: funções compartilhadas (content scripts, popup e opções).
// Tudo fica salvo em chrome.storage.local, ou seja, no próprio computador.
//
// Chaves usadas no armazenamento:
//   settings      -> preferências (ver DEFAULT_SETTINGS)
//   modules       -> lista de módulos com suas aulas
//   quickAddLast  -> id do último módulo escolhido nos cartões
//   stats         -> { days: { 'AAAA-MM-DD': segundos estudados } }
//   p:<videoId>   -> progresso de um vídeo { t, d, done, doneAt, at, w }
//   n:<videoId>   -> anotações de um vídeo { title, author, items: [{ id, t, text, at }] }
//   packState     -> { [id do módulo]: hash da versão do pacote já aplicada }
//   packChoice    -> trilhas prontas escolhidas nas boas-vindas { tracks: [nomes], at }, ou { pending: true } até escolher.
//                    Sem a chave (quem já usava antes): todas as trilhas prontas entram, como sempre foi
//   view          -> estado da tela inicial { collapsed e expanded: [trilhas fechadas e abertas por você], showArchived, calendarOpen,
//                    calendarSet: true quando você já escolheu abrir ou fechar o calendário, milestone: 'dia:marco' já celebrado, weekSeen: segunda do resumo já fechado }
//   motiva        -> foco atual, motivo e conquistas (ver "motivação")
//   backupInfo    -> { lastAt, since, snoozeUntil, auto } (datas em ms; fica fora do arquivo de backup; ver "backup automático")
//   undo          -> cópia do estado anterior a uma restauração ou a "apagar tudo" { at, reason, data, after }, por 7 dias (fora do backup)
//   reviews       -> revisão espaçada das anotações { [chave da anotação]: { stage, at } }
//   plan          -> plano de hoje { day: 'AAAA-MM-DD', items: [{ videoId, moduleId, at }], skipped } (ver "plano de hoje")
//
// Campos opcionais de um módulo: track (nome da trilha) e archived (true = arquivado).

var YTK = (() => {
  const DEFAULT_SETTINGS = {
    homePanel: true,        // troca o feed da página inicial pelo painel de estudo
    quickAdd: true,         // adicionar aulas direto dos cartões e playlists
    hideShorts: true,       // esconde Shorts em todo o YouTube
    redirectShorts: true,   // abre /shorts/ID como vídeo normal
    hideComments: true,     // esconde comentários
    hideRelated: true,      // esconde recomendações ao lado do vídeo
    hideEndscreen: true,    // esconde cards e telas finais com sugestões
    disableAutoplay: true,  // desliga a reprodução automática do YouTube
    autoNext: true,         // ao terminar uma aula, vai para a próxima do módulo
    resume: true,           // continua o vídeo de onde parou
    moduleSpeed: true,      // lembra a velocidade escolhida em cada módulo
    shortcuts: true,        // atalhos na página do vídeo: N anota, Alt+→ próxima aula, Alt+C conclui
    autoPacks: true,        // módulos prontos já escolhidos se atualizam sozinhos
    devAutoReload: true,    // carregada sem compactação: recarrega quando os arquivos mudam
    backupReminder: true,   // avisa no painel quando o último backup tiver mais de 7 dias
    autoBackup: true,       // uma cópia por dia em Downloads/Focoruja, sem abrir janela
    dailyGoal: 30,          // meta de minutos de estudo por dia (0 = sem meta)
    channelNews: true,      // vídeos novos dos canais dos módulos no painel
    focusMinutes: 15,       // modo foco: avisa depois de X min por dia em vídeos fora dos módulos (0 = desligado)
    sprintCard: true,       // botão "Só 10 minutos" no bloco Hoje do painel
    todayPlan: true,        // plano de hoje: escolher de 1 a 3 aulas para o dia, no topo do painel
    studyMode: true,        // modo estudo no vídeo: tira descrição e botões, centraliza o título, painel ao lado do vídeo no modo teatro
    studySide: 'left',      // lado do painel no modo teatro: 'left' ou 'right'
    completeAt: 90          // % assistido para marcar a aula como concluída
  };

  // Grupos dos ajustes, na ordem em que aparecem. Ajuste sem grupo (ou com grupo desconhecido) cai em "outros".
  const SETTINGS_GROUPS = [
    { id: 'distracoes', title: 'Distrações', hint: 'O que o YouTube mostra e o que ele esconde.' },
    { id: 'aula', title: 'Durante a aula', hint: 'Como a página do vídeo se comporta.' },
    { id: 'metas', title: 'Metas e lembretes', hint: 'O que o painel propõe para o seu dia.' },
    { id: 'dados', title: 'Módulos e dados', hint: 'Tudo fica salvo só neste navegador, neste computador.' },
    { id: 'outros', title: 'Outros ajustes', hint: '' },
    { id: 'avancado', title: 'Avançado', hint: 'Raramente é preciso mexer aqui.' }
  ];
  const SETTINGS_DEFAULT_GROUP = 'outros';

  // Os ajustes (única definição para o painel, o ícone e as opções).
  // Sem `options` é um liga/desliga; com `options` (função que devolve [[valor, texto]]) é uma lista de números.
  // `quick`: aparece nos ajustes rápidos do ícone.
  const SETTINGS_META = [
    { key: 'homePanel', group: 'distracoes', quick: true, label: 'Painel de estudo na página inicial', hint: 'No lugar do feed de recomendações, seus módulos e aulas.' },
    { key: 'hideShorts', group: 'distracoes', quick: true, label: 'Esconder Shorts', hint: 'Tira os Shorts do menu, da busca, dos canais e dos feeds.' },
    { key: 'redirectShorts', group: 'distracoes', label: 'Abrir Shorts como vídeo normal', hint: 'Um link /shorts/ abre no player comum, sem rolagem infinita.' },
    { key: 'hideComments', group: 'distracoes', quick: true, label: 'Esconder comentários', hint: 'Tira os comentários de baixo do vídeo.' },
    { key: 'hideRelated', group: 'distracoes', label: 'Esconder recomendações ao lado', hint: 'A coluna da direita fica só com sua aula e suas anotações.' },
    { key: 'hideEndscreen', group: 'distracoes', label: 'Esconder telas finais', hint: 'Tira os cards e as sugestões que aparecem em cima do vídeo e no fim dele.' },
    { key: 'disableAutoplay', group: 'distracoes', label: 'Desligar reprodução automática', hint: 'O YouTube não emenda outro vídeo sozinho.' },
    { key: 'focusMinutes', group: 'distracoes', label: 'Modo foco', hint: 'Depois desse tempo no dia em vídeos fora dos módulos, pausa e pergunta se você quer voltar aos estudos.', options: () => FOCUS_OPTIONS.map((v) => [v, focusLabel(v)]) },
    { key: 'studyMode', group: 'aula', quick: true, label: 'Modo estudo no vídeo', hint: 'Deixa só o vídeo, o título e o canal. No modo teatro em tela larga, o painel da aula fica ao lado do vídeo.' },
    { key: 'autoNext', group: 'aula', quick: true, label: 'Ir para a próxima aula ao terminar', hint: 'Contagem de 8 segundos, com opção de cancelar.' },
    { key: 'resume', group: 'aula', label: 'Continuar de onde parei', hint: 'Abre cada aula no ponto em que você parou.' },
    { key: 'moduleSpeed', group: 'aula', label: 'Lembrar a velocidade de cada módulo', hint: 'A velocidade escolhida numa aula vale para as outras do mesmo módulo.' },
    { key: 'shortcuts', group: 'aula', label: 'Atalhos de teclado', hint: 'No vídeo: N anota, Alt+→ vai para a próxima aula e Alt+C conclui a aula.' },
    { key: 'completeAt', group: 'aula', label: 'Marcar aula como concluída ao chegar em', hint: 'Quanto do vídeo você precisa assistir.', options: () => [80, 85, 90, 95, 100].map((v) => [v, v + '%']) },
    { key: 'dailyGoal', group: 'metas', label: 'Meta diária de estudo', hint: 'Aparece como uma barra no painel e colore os dias do calendário.', options: () => GOAL_OPTIONS.map((v) => [v, goalLabel(v)]) },
    { key: 'todayPlan', group: 'metas', label: 'Plano de hoje', hint: 'Escolha de 1 a 3 aulas para o dia, no topo do painel. Cada aula feita aparece riscada.' },
    { key: 'sprintCard', group: 'metas', label: 'Botão "Só 10 minutos"', hint: 'No bloco Hoje, para os dias sem vontade: abre a próxima aula e avisa quando der 10 minutos.' },
    { key: 'channelNews', group: 'metas', label: 'Avisar vídeos novos dos canais', hint: 'Mostra no painel o que os canais dos seus módulos publicaram, com botão para adicionar.' },
    { key: 'autoBackup', group: 'dados', label: 'Backup automático', hint: 'Uma cópia por dia de estudo em Downloads/Focoruja, sem abrir janela. Guarda uma para cada dia da semana.' },
    { key: 'backupReminder', group: 'dados', label: 'Lembrar de fazer backup', hint: 'Avisa no painel quando o último backup tiver mais de 7 dias.' },
    { key: 'quickAdd', group: 'dados', label: 'Adicionar aulas nas listas do YouTube', hint: 'Mostra “+ Estudos” nos vídeos e “Transformar em módulo” nas playlists.' },
    { key: 'autoPacks', group: 'avancado', label: 'Atualizar as trilhas prontas', hint: 'As trilhas que você escolheu recebem as mudanças e os módulos novos delas. Nenhuma outra trilha entra sozinha, e o que você excluir não volta.' },
    { key: 'devAutoReload', group: 'avancado', label: 'Recarregar a extensão sozinha', hint: 'Só para quem carregou a extensão sem compactação: aplica mudanças nos arquivos em cerca de 1 minuto.' }
  ];

  // Ajustes separados por grupo, na ordem dos grupos. Grupo vazio não entra.
  function settingsGroups(meta = SETTINGS_META) {
    const known = new Set(SETTINGS_GROUPS.map((g) => g.id));
    return SETTINGS_GROUPS
      .map((g) => ({ ...g, items: meta.filter((m) => m && (known.has(m.group) ? m.group : SETTINGS_DEFAULT_GROUP) === g.id) }))
      .filter((g) => g.items.length);
  }

  const store = chrome.storage.local;

  async function getSettings() {
    const { settings } = await store.get('settings');
    return { ...DEFAULT_SETTINGS, ...(settings || {}) };
  }

  function setSettings(patch) {
    return withLock('ytk-data', async (guard) => {
      const current = await getSettings();
      const next = { ...current, ...patch };
      guard();
      await store.set({ settings: next });
      return next;
    });
  }

  async function getModules() {
    const { modules } = await store.get('modules');
    return Array.isArray(modules) ? modules : [];
  }

  async function saveModules(modules) {
    await store.set({ modules });
  }

  async function getProgress(videoId) {
    const key = 'p:' + videoId;
    const res = await store.get(key);
    return res[key] || null;
  }

  async function setProgress(videoId, data) {
    await store.set({ ['p:' + videoId]: data });
  }

  // Progresso com a geração dos dados de quando foi lido (ver LOCAL_KEYS).
  async function readProgress(videoId) {
    const key = 'p:' + videoId;
    const res = await store.get([key, 'dataGen']);
    return { progress: res[key] || null, gen: Number(res.dataGen) || 0 };
  }

  async function getNotes(videoId) {
    const key = 'n:' + videoId;
    const res = await store.get(key);
    const n = res[key] || { title: '', author: '' };
    return Array.isArray(n.items) ? n : { ...n, items: [] };
  }

  async function setNotes(videoId, data) {
    const key = 'n:' + videoId;
    if (!data.items || data.items.length === 0) await store.remove(key);
    else await store.set({ [key]: data });
  }

  // ---------- anotações: adicionar, editar, excluir ----------
  // Cada operação relê as anotações do vídeo e grava com a trava entre abas: duas abas abertas não se
  // atropelam. A anotação é achada por noteKey (as muito antigas não têm id) e continua com o mesmo id,
  // minuto (t) e data (at), porque a revisão espaçada depende deles.
  function updateNotes(videoId, fn) {
    return withLock('ytk-notes', async (guard) => {
      const cur = await getNotes(videoId);
      const n = { ...cur, items: Array.isArray(cur.items) ? cur.items.slice() : [] };
      const out = fn(n);
      guard();
      if (out !== false) await setNotes(videoId, n);
      return out;
    });
  }

  // Posição de `item` na lista: pela chave e, se houver chave repetida (anotações sem id), pelo texto.
  function noteIndex(videoId, items, item) {
    const key = noteKey(videoId, item);
    const same = [];
    items.forEach((x, i) => { if (x && noteKey(videoId, x) === key) same.push(i); });
    if (same.length < 2) return same.length ? same[0] : -1;
    const exact = same.find((i) => items[i].text === item.text);
    return exact === undefined ? same[0] : exact;
  }

  // `title` é o título da aula; sem ele, fica o que já estava ou `pageTitle`.
  // `id` (opcional) permite repetir a mesma gravação sem duplicar.
  function addNote(videoId, { id, t, text, title, pageTitle }, now = Date.now()) {
    return updateNotes(videoId, (n) => {
      if (id && n.items.some((x) => x && x.id === id)) return false;
      n.title = title || n.title || pageTitle || '';
      const item = { id: id || uid(), t: Math.max(0, Math.floor(Number(t) || 0)), text, at: now };
      n.items.push(item);
      return item;
    });
  }

  // Troca o texto. `item` é a anotação como estava quando a edição abriu. Devolve
  // 'saved', 'conflict' (o texto mudou em outra aba: nada foi gravado, `current` traz o de lá)
  // ou 'restored' (foi excluída em outra aba: volta com o seu texto, para nada digitado se perder).
  function editNote(videoId, item, text, now = Date.now()) {
    return updateNotes(videoId, (n) => {
      const i = noteIndex(videoId, n.items, item);
      const next = { ...(i < 0 ? item : n.items[i]), text, editedAt: now };
      if (i < 0) {
        n.items.push(next);
        return { status: 'restored', item: next };
      }
      if (n.items[i].text !== item.text && n.items[i].text !== text) return { status: 'conflict', current: n.items[i] };
      n.items[i] = next;
      return { status: 'saved', item: next };
    });
  }

  // Exclui e devolve o que é preciso para desfazer (null se já não existia).
  function removeNote(videoId, item) {
    return updateNotes(videoId, (n) => {
      const i = noteIndex(videoId, n.items, item);
      if (i < 0) return null;
      const [removed] = n.items.splice(i, 1);
      return { videoId, item: removed, title: n.title || '', author: n.author || '' };
    });
  }

  function undoRemoveNote(removed) {
    if (!removed) return Promise.resolve(false);
    return updateNotes(removed.videoId, (n) => {
      if (noteIndex(removed.videoId, n.items, removed.item) >= 0 && removed.item.id) return false;
      n.title = n.title || removed.title;
      n.author = n.author || removed.author;
      n.items.push(removed.item);
      return true;
    });
  }

  // Lê tudo e separa por tipo.
  async function getAll() {
    const all = await store.get(null);
    const progress = {};
    const notes = {};
    for (const [k, v] of Object.entries(all)) {
      if (k.startsWith('p:')) progress[k.slice(2)] = v;
      else if (k.startsWith('n:') && v) notes[k.slice(2)] = Array.isArray(v.items) ? v : { ...v, items: [] };
    }
    return {
      settings: { ...DEFAULT_SETTINGS, ...(all.settings || {}) },
      modules: Array.isArray(all.modules) ? all.modules : [],
      stats: all.stats || { days: {} },
      progress,
      notes,
      reviews: all.reviews && typeof all.reviews === 'object' ? all.reviews : {},
      speeds: cleanSpeeds(all.speeds)
    };
  }

  async function addStudySeconds(seconds) {
    if (!(seconds > 0)) return;
    const { stats } = await store.get('stats');
    const s = stats && stats.days ? stats : { days: {} };
    const day = todayKey();
    s.days[day] = Math.round((s.days[day] || 0) + seconds);
    await store.set({ stats: s });
  }

  // ---------- utilidades ----------

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Dias seguidos com estudo (conta hoje se já estudou, senão começa de ontem).
  function streak(days) {
    let count = 0;
    const d = new Date();
    if (!days[todayKey(d)]) d.setDate(d.getDate() - 1);
    while (days[todayKey(d)] >= 60) {
      count++;
      d.setDate(d.getDate() - 1);
    }
    return count;
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const ss = String(s).padStart(2, '0');
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
    return `${m}:${ss}`;
  }

  function formatDuration(sec) {
    sec = Math.round(sec || 0);
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
    return `${m} min`;
  }

  const ID_RE = /^[A-Za-z0-9_-]{11}$/;

  // Extrai o ID de um vídeo de qualquer formato de link do YouTube.
  function parseVideoId(input) {
    if (!input) return null;
    const str = String(input).trim();
    if (ID_RE.test(str)) return str;
    let url;
    try {
      url = new URL(str.startsWith('http') ? str : 'https://' + str);
    } catch {
      return null;
    }
    const host = url.hostname.replace(/^www\.|^m\.|^music\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/')[1];
      return ID_RE.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && ID_RE.test(v)) return v;
      const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
    return null;
  }

  function parsePlaylistId(input) {
    try {
      const str = String(input).trim();
      const url = new URL(str.startsWith('http') ? str : 'https://' + str);
      const list = url.searchParams.get('list');
      return list && /^[A-Za-z0-9_-]{10,}$/.test(list) ? list : null;
    } catch {
      return null;
    }
  }

  // Aceita "@canal", "youtube.com/@canal", links /channel/UC..., /c/..., /user/...
  function normalizeChannelUrl(input) {
    if (!input) return '';
    let str = String(input).trim();
    if (!str) return '';
    if (str.startsWith('@')) return 'https://www.youtube.com/' + str.split(/[/?#\s]/)[0];
    try {
      const url = new URL(str.startsWith('http') ? str : 'https://' + str);
      if (!/(^|\.)youtube\.com$/.test(url.hostname)) return '';
      const parts = url.pathname.split('/').filter(Boolean);
      if (!parts.length) return '';
      if (parts[0].startsWith('@')) return 'https://www.youtube.com/' + parts[0];
      if (['channel', 'c', 'user'].includes(parts[0]) && parts[1]) {
        return `https://www.youtube.com/${parts[0]}/${parts[1]}`;
      }
      return '';
    } catch {
      return '';
    }
  }

  // Converte o texto das aulas (um por linha, estilo Markdown) em itens.
  // Formatos aceitos por linha:
  //   https://youtu.be/ID                      -> aula (título buscado sozinho)
  //   - [Título da aula](https://youtu.be/ID)  -> aula com título próprio
  //   Título da aula | https://youtu.be/ID     -> aula com título próprio
  //   https://www.youtube.com/playlist?list=.. -> importa a playlist inteira
  //   ## Nome da seção  (ou qualquer linha sem link) -> seção dentro do módulo
  function parseLessonsText(text) {
    const items = [];
    const lines = String(text || '').split(/\r?\n/);
    for (let raw of lines) {
      const line = raw.trim();
      if (!line) continue;

      // "##" sozinho volta a aulas sem seção. Um cabeçalho pode conter um link.
      if (/^##(?:\s|$)/.test(line)) {
        items.push({ type: 'section', title: line.slice(2).trim() });
        continue;
      }

      // Guloso: o título pode ter colchetes, como "[1hr Talk] Intro to LLMs".
      const md = line.match(/\[(.*)\]\(((?:https?:\/\/|(?:www\.|m\.)?youtu)[^)\s]+)\)/i);
      let url = null;
      let title = '';
      let titlePt = '';
      // Texto entre parênteses depois do link = tradução do título.
      const takeTranslation = (rest) => {
        const tr = rest.match(/^\s*\((.+)\)\s*$/);
        return tr ? tr[1].trim() : null;
      };
      if (md) {
        title = md[1].trim();
        url = md[2];
        titlePt = takeTranslation(line.slice(md.index + md[0].length)) || '';
      } else {
        const u = line.match(/(https?:\/\/[^\s()]+|(?:www\.|m\.)?youtu(?:\.be|be\.com)\/[^\s()]+)/i);
        if (u) {
          url = u[0];
          const rest = line.slice(u.index + u[0].length);
          const tr = takeTranslation(rest);
          if (tr) titlePt = tr;
          title = line.slice(0, u.index) + (tr ? '' : rest);
        } else if (ID_RE.test(line)) {
          url = line;
        }
      }

      if (!url) {
        const section = line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').trim();
        if (section) items.push({ type: 'section', title: section });
        continue;
      }

      if (!md) title = cleanTitle(title);
      const videoId = parseVideoId(url);
      const listId = parsePlaylistId(url);
      if (videoId) items.push({ type: 'video', videoId, title, titlePt });
      else if (listId) items.push({ type: 'playlist', listId, title });
      else items.push({ type: 'invalid', text: line });
    }
    return items;
  }

  function cleanTitle(t) {
    return String(t || '')
      .replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '')
      .replace(/^[\s|:–—-]+|[\s|:–—-]+$/g, '')
      .trim();
  }

  // Gera o texto editável a partir de um módulo salvo.
  function lessonsToText(module, literal = false) {
    const out = [];
    let section = null;
    for (const l of module.lessons || []) {
      if ((l.section || '') !== (section || '')) {
        section = l.section || '';
        if (out.length) out.push('');
        out.push(section ? '## ' + section : '##');
      }
      const title = literal ? l.title || '' : (l.title || '').replace(/\]\(/g, '] (');
      const tr = l.titlePt ? ` (${l.titlePt})` : '';
      out.push(`- [${title}](https://youtu.be/${l.videoId})${tr}`);
    }
    return out.join('\n');
  }

  // O campo rápido aceita vários links. Uma palavra solta aqui não é uma seção.
  function editorLinks(text) {
    return text.trim().split(/\s+/).filter(Boolean).map((token) => {
      const videoId = parseVideoId(token);
      if (videoId) return { type: 'video', videoId };
      const listId = parsePlaylistId(token);
      if (listId && /^(?:https?:\/\/)?(?:[\w-]+\.)?youtube\.com\//i.test(token)) return { type: 'playlist', listId };
      const url = normalizeChannelUrl(token);
      if (url && !url.endsWith('/@')) return { type: 'channel', url };
      return { type: 'invalid', text: token };
    });
  }

  // oEmbed não informa a duração. A página do vídeo traz o tempo no formato ISO 8601.
  function editorDuration(html) {
    const m = html.match(/<meta[^>]*itemprop=["']duration["'][^>]*content=["']PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?["']/i);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }

  // O texto representa apenas os campos visíveis. Reaproveita o registro por vídeo.
  function editorLesson(item, old, section, now = Date.now()) {
    const lesson = old ? { ...old } : {
      id: uid(), videoId: item.videoId, title: '', section: '', d: Number(item.length) || 0, added: now
    };
    if (item.title && (!old || item.type === 'video')) lesson.title = item.title;
    if (item.titlePt !== undefined && (item.title || item.titlePt) && item.titlePt !== (lesson.titlePt || '')) lesson.titlePt = item.titlePt;
    if (section !== (lesson.section || '')) lesson.section = section;
    return lesson;
  }

  // Aplica só as mudanças locais à versão lida dentro da trava de updateModules.
  // Na dúvida, mantém o rascunho aberto e não grava nada.
  function mergeEditorModule(base, draft, current, now = Date.now()) {
    const conflict = () => { throw new Error('Outra aba alterou o módulo. Copie suas alterações e abra o módulo de novo.'); };
    if (!base) {
      if (current) conflict();
      return { ...draft, updatedAt: now };
    }
    if (!current) throw new Error('Outra aba excluiu o módulo. Copie suas alterações antes de sair.');
    const apply = (before, edit, latest, keys) => {
      const result = { ...latest };
      for (const key of keys) {
        if (edit[key] === before[key]) continue;
        if (latest[key] !== before[key] && edit[key] !== latest[key]) conflict();
        if (edit[key] === undefined) delete result[key];
        else result[key] = edit[key];
      }
      return result;
    };
    const saved = apply(base, draft, current, ['title', 'track', 'description', 'channelUrl', 'channelName', 'channelAvatar']);
    const byId = (m) => new Map((m.lessons || []).map((l) => [l.videoId, l]));
    const old = byId(base), local = byId(draft), remote = byId(current);
    const merged = new Map(remote);
    for (const [id, before] of old) {
      const edit = local.get(id), latest = remote.get(id);
      if (!latest || !edit) {
        if ((latest || edit) && JSON.stringify(latest || edit) !== JSON.stringify(before)) conflict();
        merged.delete(id);
      } else {
        merged.set(id, apply(before, edit, latest, ['title', 'titlePt', 'section']));
      }
    }
    for (const [id, lesson] of local) {
      if (old.has(id)) continue;
      if (remote.has(id)) conflict();
      merged.set(id, lesson);
    }
    // Compara a ordem apenas das aulas comuns. Inclusões da outra aba sobrevivem.
    const order = (map) => [...map.keys()].filter((id) => old.has(id) && merged.has(id)).join(',');
    const original = order(old), here = order(local), there = order(remote);
    if (here !== original && there !== original && here !== there) conflict();
    // Encaixa cada inclusão antes da aula seguinte que ainda existe. Assim uma
    // inserção no meio não vai parar no fim se a outra aba só alterou o título.
    const [primary, secondary] = here === original ? [remote, local] : [local, remote];
    const additions = new Map();
    let pending = [];
    for (const id of secondary.keys()) {
      if (!merged.has(id)) continue;
      if (!primary.has(id)) pending.push(merged.get(id));
      else if (pending.length) {
        additions.set(id, pending);
        pending = [];
      }
    }
    saved.lessons = [];
    for (const id of primary.keys()) {
      if (merged.has(id)) saved.lessons.push(...(additions.get(id) || []), merged.get(id));
    }
    saved.lessons.push(...pending);
    saved.updatedAt = now;
    return saved;
  }

  function thumb(videoId) {
    return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
  }

  // ---------- Trilhas (grupos de módulos) ----------
  const NO_TRACK = '';

  function trackOf(m) {
    return (m && typeof m.track === 'string' ? m.track : '').trim();
  }

  // ---------- canais das aulas ----------
  // Módulo que junta vídeos de vários canais não tem canal próprio;
  // cada aula diz o seu em `channel`. Módulos antigos não têm o campo e continuam iguais.
  function lessonChannel(lesson, mod) {
    const c = lesson && typeof lesson.channel === 'string' ? lesson.channel.trim() : '';
    const own = mod && typeof mod.channelName === 'string' ? mod.channelName.trim() : '';
    return c && c !== own ? c : '';
  }

  // Canais das aulas, sem repetir: os que têm mais aulas primeiro (empate: o que aparece antes).
  function moduleChannels(mod) {
    const count = new Map();
    for (const l of (mod && Array.isArray(mod.lessons) ? mod.lessons : [])) {
      const c = lessonChannel(l, mod);
      if (c) count.set(c, (count.get(c) || 0) + 1);
    }
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }

  // Linha do cabeçalho do módulo sem canal próprio: "Aulas de 10 canais: A, B, C e mais 7".
  function moduleChannelsText(mod, max = 3) {
    if (mod && typeof mod.channelName === 'string' && mod.channelName.trim()) return '';
    const list = moduleChannels(mod);
    if (!list.length) return '';
    if (list.length === 1) return 'Aulas de ' + list[0];
    const shown = list.slice(0, Math.max(1, max));
    const rest = list.length - shown.length;
    const names = rest > 0 ? shown.join(', ') + ` e mais ${rest}` : shown.slice(0, -1).join(', ') + ' e ' + shown[shown.length - 1];
    return `Aulas de ${list.length} canais: ${names}`;
  }

  // Letra do avatar sem foto: a inicial do nome, ou o número inteiro quando o título é numerado ("10. Negócio" → "10").
  function avatarText(name) {
    const s = String(name == null ? '' : name).trim();
    const num = s.match(/^(\d{1,3})[.)\s-]/);
    if (num) return num[1];
    return (s.charAt(0) || '?').toUpperCase();
  }

  // Linha abaixo do título no cartão do módulo: o canal, ou "N aulas" (e "· N canais" se mistura canais).
  function moduleCardSub(mod, total) {
    const own = mod && typeof mod.channelName === 'string' ? mod.channelName.trim() : '';
    if (own) return own;
    const n = Math.max(0, Math.floor(Number(total) || 0));
    const aulas = n === 1 ? '1 aula' : `${n} aulas`;
    const k = moduleChannels(mod).length;
    return k > 1 ? `${aulas} · ${k} canais` : aulas;
  }

  // Agrupa os módulos ativos por trilha, na ordem em que cada trilha aparece pela primeira vez.
  // Módulos sem trilha ficam num grupo com nome '' no fim. Arquivados vão separados.
  function groupModulesByTrack(modules) {
    const groups = new Map();
    const archived = [];
    for (const m of modules || []) {
      if (m.archived) {
        archived.push(m);
        continue;
      }
      const t = trackOf(m);
      if (!groups.has(t)) groups.set(t, []);
      groups.get(t).push(m);
    }
    const out = [...groups.entries()].filter(([name]) => name !== NO_TRACK).map(([name, mods]) => ({ name, modules: mods }));
    if (groups.has(NO_TRACK)) out.push({ name: NO_TRACK, modules: groups.get(NO_TRACK) });
    return { groups: out, archived };
  }

  function listTracks(modules) {
    const seen = new Set();
    for (const m of modules || []) {
      const t = trackOf(m);
      if (t) seen.add(t);
    }
    return [...seen];
  }

  // Move o módulo `id` para antes (ou depois) de `targetId`, adotando a trilha do alvo.
  // Sem targetId: vai para o fim da trilha `track`. Devolve uma lista nova.
  function moveModule(modules, id, { targetId = null, after = false, track } = {}) {
    const list = (modules || []).slice();
    const from = list.findIndex((m) => m.id === id);
    if (from < 0 || id === targetId) return list;
    const [mod] = list.splice(from, 1);
    const moved = { ...mod };
    if (targetId) {
      const ti = list.findIndex((m) => m.id === targetId);
      if (ti < 0) return modules.slice();
      moved.track = trackOf(list[ti]);
      if (!moved.track) delete moved.track;
      list.splice(after ? ti + 1 : ti, 0, moved);
      return list;
    }
    const t = (track || '').trim();
    if (t) moved.track = t;
    else delete moved.track;
    let last = -1;
    list.forEach((m, i) => {
      if (!m.archived && trackOf(m) === t) last = i;
    });
    list.splice(last >= 0 ? last + 1 : list.length, 0, moved);
    return list;
  }

  // Foto de canal: só dos servidores do YouTube e do Google. Um arquivo de módulos feito por outra pessoa não
  // pode fazer o navegador pedir imagem a um site qualquer (isso contaria o seu IP para ele).
  function safeAvatar(url) {
    try {
      const u = new URL(String(url));
      return u.protocol === 'https:' && !u.port && /(^|\.)(ggpht\.com|googleusercontent\.com|ytimg\.com|youtube\.com)$/.test(u.hostname) ? u.href : '';
    } catch {
      return '';
    }
  }

  // Marca dos arquivos exportados. Até a 1.22 a extensão se chamava YouTube Estudos: os arquivos daquela época continuam valendo.
  const APP_ID = 'focoruja';
  const isOurApp = (app) => app === APP_ID || app === 'youtube-estudos';

  // Módulos de um arquivo importado, conferidos antes de qualquer gravação. Erro com texto para mostrar na tela.
  function parseModules(p) {
    const ours = p && isOurApp(p.app);
    const list = ours && Array.isArray(p.modules) ? p.modules : ours && p.data && Array.isArray(p.data.modules) ? p.data.modules : null;
    if (!list || !list.length) throw new Error('o arquivo não tem módulos do Focoruja');
    return list.map((m) => {
      if (!isObj(m) || !m.id || !m.title || typeof m.id !== 'string' || typeof m.title !== 'string' || !Array.isArray(m.lessons)) throw new Error('o arquivo tem um módulo incompleto');
      if (!m.lessons.every((l) => isObj(l) && typeof l.videoId === 'string' && /^[\w-]{11}$/.test(l.videoId))) throw new Error(`o módulo "${m.title}" tem uma aula sem vídeo válido`);
      return m;
    });
  }

  // Soma módulos importados aos atuais. Mesmo id = atualiza o conteúdo, mas mantém
  // a trilha que a pessoa escolheu e se estava arquivado. Nunca apaga módulos.
  function mergeModules(current, incoming, now = Date.now()) {
    const list = (current || []).slice();
    let added = 0;
    let updated = 0;
    for (const m of incoming || []) {
      if (!m || !m.id || !m.title || !Array.isArray(m.lessons)) continue;
      const i = list.findIndex((x) => x.id === m.id);
      const mod = { ...m, updatedAt: now, createdAt: m.createdAt || now };
      if (i >= 0) {
        const old = list[i];
        if (trackOf(old)) mod.track = trackOf(old);
        // aulas que você adicionou (marcadas com `added`) continuam no fim do módulo; se o pacote passou
        // a ter o mesmo vídeo, a aula do pacote herda a marca (e continua sua se uma versão futura tirar o vídeo)
        const mineById = new Map((old.lessons || []).filter((l) => l && l.added).map((l) => [l.videoId, l]));
        if (mineById.size) {
          mod.lessons = mod.lessons.map((l) => (l && mineById.has(l.videoId) ? { ...l, added: mineById.get(l.videoId).added } : l));
          const have = new Set(mod.lessons.map((l) => l && l.videoId));
          const mine = [...mineById.values()].filter((l) => !have.has(l.videoId));
          if (mine.length) mod.lessons = [...mod.lessons, ...mine];
        }
        if (old.archived) mod.archived = true;
        else delete mod.archived;
        list[i] = mod;
        updated++;
      } else {
        list.push(mod);
        added++;
      }
    }
    return { modules: list, added, updated };
  }

  // ---------- Pacotes de módulos automáticos ----------
  // Hash curto e estável (FNV-1a 32 bits) para comparar textos.
  function hashString(str) {
    let h = 0x811c9dc5;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  function packModuleHash(m) {
    const { createdAt, updatedAt, ...rest } = m || {};
    void createdAt;
    void updatedAt;
    return hashString(JSON.stringify(rest));
  }

  // Aplica os módulos dos pacotes aos módulos do usuário.
  // - módulo novo no pacote: entra;
  // - módulo do pacote que mudou: atualiza (mantendo trilha e arquivamento do usuário);
  // - módulo que o usuário excluiu: não volta;
  // - nada mudou: não mexe;
  // - `tracks` (quem escolheu trilhas nas boas-vindas): módulo novo de trilha não escolhida não entra.
  function syncPackModules(current, packModules, state, now = Date.now(), tracks = null) {
    let list = (current || []).slice();
    const next = { ...(state || {}) };
    let added = 0;
    let updated = 0;
    for (const pm of packModules || []) {
      if (!pm || !pm.id || !pm.title || !Array.isArray(pm.lessons)) continue;
      const h = packModuleHash(pm);
      const prev = next[pm.id];
      if (prev === h) continue;
      const exists = list.some((m) => m.id === pm.id);
      if (!exists && prev !== undefined) continue; // o usuário excluiu (ou não escolheu a trilha)
      if (!exists && Array.isArray(tracks) && !tracks.includes(trackOf(pm))) continue; // fica sem registro: não mexe nos dados
      next[pm.id] = h;
      const r = mergeModules(list, [pm], now);
      list = r.modules;
      added += r.added;
      updated += r.updated;
    }
    return { modules: list, state: next, added, updated };
  }

  // Instalação nova, sem nada seu: nenhum módulo, pacote aplicado, progresso, anotação ou tempo de estudo,
  // e as trilhas ainda não foram escolhidas. Só nesse caso o painel mostra as boas-vindas.
  function needsWelcome(all) {
    const a = all || {};
    if (Array.isArray(a.modules) && a.modules.length) return false;
    if (a.packChoice && Array.isArray(a.packChoice.tracks)) return false;
    if (a.packState && Object.keys(a.packState).length) return false;
    if (a.stats && a.stats.days && Object.keys(a.stats.days).length) return false;
    return !Object.keys(a).some((k) => k.startsWith('p:') || k.startsWith('n:'));
  }

  // O que a sincronização automática pode trazer de novo: 'wait' (instalação nova, ainda sem escolha) ou a
  // lista de trilhas escolhidas. Quem já usava e nunca escolheu fica com a lista vazia: o que veio de pacote
  // continua se atualizando, mas trilha nova só entra pedindo.
  function packMode(all) {
    const a = all || {};
    const c = a.packChoice;
    if (c && Array.isArray(c.tracks)) return c.tracks.filter((t) => typeof t === 'string');
    if (needsWelcome(a)) return 'wait';
    // criou um módulo próprio antes de escolher: continua esperando (nada entra sem você pedir)
    if (c && c.pending && !Object.keys(a.packState || {}).length) return 'wait';
    return [];
  }

  // Trilhas dos pacotes, na ordem deles, com o que você já tem.
  function packCatalog(packModules, current) {
    const have = new Set((current || []).map((m) => m && m.id));
    const byTrack = new Map();
    for (const m of packModules || []) {
      if (!m || !m.id || !m.title || !Array.isArray(m.lessons)) continue;
      const name = trackOf(m);
      if (!byTrack.has(name)) byTrack.set(name, { name, modules: [], lessons: 0, seconds: 0, missing: 0 });
      const t = byTrack.get(name);
      const seconds = m.lessons.reduce((a, l) => a + (Number(l && l.d) || 0), 0);
      const owned = have.has(m.id);
      t.modules.push({ id: m.id, title: m.title, description: m.description || '', lessons: m.lessons.length, seconds, have: owned });
      t.lessons += m.lessons.length;
      t.seconds += seconds;
      if (!owned) t.missing++;
    }
    return [...byTrack.values()];
  }

  // Põe os módulos das trilhas pedidas (mesmo os que foram excluídos antes: aqui é você pedindo).
  // Os das outras trilhas ficam registrados, para a atualização automática não trazê-los.
  function addPackTracks(current, packModules, state, tracks, now = Date.now()) {
    const want = new Set(tracks || []);
    const next = { ...(state || {}) };
    const have = new Set((current || []).map((m) => m.id));
    const incoming = [];
    for (const pm of packModules || []) {
      if (!pm || !pm.id || !pm.title || !Array.isArray(pm.lessons) || have.has(pm.id)) continue;
      if (want.has(trackOf(pm))) incoming.push(pm);
      else if (next[pm.id] !== undefined) continue;
      next[pm.id] = packModuleHash(pm);
    }
    const r = mergeModules(current, incoming, now);
    return { modules: r.modules, state: next, added: r.added };
  }

  // Arquiva ('archive'), desarquiva ('restore') ou exclui ('delete') vários módulos de uma vez.
  function changeModules(list, ids, action) {
    const want = new Set(ids);
    if (action === 'delete') return list.filter((m) => !want.has(m.id));
    return list.map((m) => {
      if (!want.has(m.id) || !!m.archived === (action === 'archive')) return m;
      const next = { ...m, archived: true };
      if (action === 'restore') delete next.archived;
      return next;
    });
  }

  // Desfaz changeModules na lista de agora, que pode ter mudado no meio: só mexe nos módulos `ids`. O excluído volta
  // para depois do vizinho que tinha antes; se já existe um com o mesmo id, fica o que está lá.
  function undoModules(list, before, ids, action) {
    if (action !== 'delete') return changeModules(list, ids, action === 'archive' ? 'restore' : 'archive');
    const want = new Set(ids);
    const out = list.slice();
    before.forEach((m, i) => {
      if (!want.has(m.id) || out.some((x) => x.id === m.id)) return;
      let at = 0;
      for (let k = i - 1; k >= 0 && !at; k--) at = out.findIndex((x) => x.id === before[k].id) + 1;
      out.splice(at, 0, m);
    });
    return out;
  }

  // Decide o que fazer a cada checagem dos arquivos (modo desenvolvedor).
  // Só recarrega quando a mudança se manteve igual em duas checagens seguidas,
  // para não pegar um merge pela metade.
  function devReloadDecision(base, last, current) {
    if (!base) return 'base';
    if (current === base) return 'same';
    if (current === last) return 'reload';
    return 'wait';
  }

  // ---------- backup ----------
  const DAY_MS = 86400000;
  const BACKUP_EVERY_DAYS = 7;
  const BACKUP_SNOOZE_DAYS = 3;

  const BACKUP_VERSION = 1;
  // São deste navegador: ficam fora do arquivo e da restauração. dataGen muda a cada troca completa dos dados
  // (restaurar, apagar, desfazer): uma aula aberta desde antes não grava o progresso antigo por cima.
  const LOCAL_KEYS = ['backupInfo', 'undo', 'dataGen'];

  // Arquivo de backup com tudo o que está salvo, menos LOCAL_KEYS (que são sobre este navegador).
  function buildBackup(all, now = Date.now()) {
    const data = {};
    for (const [k, v] of Object.entries(all || {})) if (!LOCAL_KEYS.includes(k)) data[k] = v;
    return { app: APP_ID, version: BACKUP_VERSION, exportedAt: new Date(now).toISOString(), data };
  }

  function backupFileName(now = Date.now()) {
    return `focoruja-backup-${todayKey(new Date(now))}.json`;
  }

  const realNote = (x) => !!x && typeof x.text === 'string' && !!x.text.trim();
  const realProgress = (p) => !!p && !!(p.done || p.t > 0 || p.w > 0);

  // Há algo seu que só existe aqui? Progresso, anotações, motivo ou qualquer módulo: um pacote pode sair da
  // extensão, então nem os que vieram de um têm outra cópia garantida.
  function hasUserData(all) {
    const a = all || {};
    if (Object.entries(a).some(([k, v]) => (k.startsWith('p:') && realProgress(v)) || (k.startsWith('n:') && v && Array.isArray(v.items) && v.items.some(realNote)))) return true;
    if (Object.keys(cleanMotiva(a.motiva).why).length) return true;
    return Array.isArray(a.modules) && a.modules.some(Boolean);
  }

  // Quando avisar: há dados seus e faz mais de 7 dias do último backup (ou de quando
  // a extensão começou a contar, se nunca houve backup), e o aviso não foi adiado.
  function backupStatus(info, all, now = Date.now()) {
    const i = info || {};
    const lastAt = Number(i.lastAt) || 0;
    // com o backup automático, conta também a última vez em que nada tinha mudado desde a cópia
    const checked = lastAt && i.auto && !i.auto.error ? Number(i.auto.checkedAt) || 0 : 0;
    const from = Math.max(lastAt, checked) || Number(i.since) || now;
    const days = lastAt ? Math.max(0, Math.floor((now - lastAt) / DAY_MS)) : null;
    const snoozed = (Number(i.snoozeUntil) || 0) > now;
    const due = hasUserData(all) && !snoozed && now - from > BACKUP_EVERY_DAYS * DAY_MS;
    return { lastAt: lastAt || null, days, due };
  }

  function backupAgoText(days) {
    if (days === null || days === undefined) return 'nunca';
    if (days <= 0) return 'hoje';
    if (days === 1) return 'ontem';
    return `há ${days} dias`;
  }

  async function readBackupInfo() {
    const { backupInfo } = await store.get('backupInfo');
    return backupInfo && typeof backupInfo === 'object' ? backupInfo : {};
  }

  // Toda gravação de backupInfo passa por aqui, uma por vez: o backup manual e o automático podem terminar juntos.
  function updateBackupInfo(fn, now = Date.now()) {
    return withLock('ytk-backup', async (guard) => {
      const info = await readBackupInfo();
      const next = fn({ ...info, since: info.since || now });
      guard();
      await store.set({ backupInfo: next });
      return next;
    });
  }

  async function getBackupInfo(now = Date.now()) {
    const info = await readBackupInfo();
    return info.since ? info : updateBackupInfo((i) => i, now);
  }

  // Um download que começou antes e terminou depois não faz a data do último backup voltar.
  const newestBackup = (info, at) => Math.max(Number(info.lastAt) || 0, at);

  function markBackupDone(now = Date.now()) {
    return updateBackupInfo((i) => ({ ...i, lastAt: newestBackup(i, now), snoozeUntil: 0 }), now);
  }

  function snoozeBackup(now = Date.now()) {
    return updateBackupInfo((i) => ({ ...i, snoozeUntil: now + BACKUP_SNOOZE_DAYS * DAY_MS }), now);
  }

  // Monta o backup de tudo e devolve { name, text, at } para baixar. Não conta como feito: isso só depois que
  // o arquivo existir no disco (ver downloadState e markBackupDone). Lê com a trava: uma restauração grava em dois
  // passos, e uma leitura no meio misturaria os dados novos com os antigos.
  async function makeBackup(now = Date.now()) {
    const all = await withLock('ytk-data', () => store.get(null));
    return { name: backupFileName(now), text: JSON.stringify(buildBackup(all, now), null, 2), at: now };
  }

  // O que aconteceu com o arquivo baixado pelo endereço `url` (blob: de uso único, criado pela página):
  // 'wait' (baixando, ou com a janela "Salvar como" aberta), 'ok' (no disco, com o tamanho certo), 'canceled',
  // 'fail' ou 'none' (o navegador não conhece esse download). Só onde existe chrome.downloads; a página do
  // YouTube pergunta ao service worker com DOWNLOAD_STATE_MSG.
  const DOWNLOAD_STATE_MSG = 'ytk-download-state';
  async function downloadState(url, size) {
    if (!chrome.downloads || !/^blob:/.test(url || '')) return 'none';
    const [d] = await chrome.downloads.search({ url });
    if (!d) return 'none';
    if (d.state === 'complete') return d.fileSize === size ? 'ok' : 'fail';
    if (d.state === 'interrupted') return d.error === 'USER_CANCELED' ? 'canceled' : 'fail';
    return 'wait';
  }

  // ---------- backup automático ----------
  // O service worker grava uma cópia por dia em que houve mudança. Uma por dia da semana, sobrescrevendo:
  // nunca passa de 7 arquivos (mais o de dados reduzidos). Em backupInfo.auto:
  //   id        -> letras desta instalação no nome do arquivo: reinstalar, ou usar outro navegador com a mesma
  //                pasta Downloads, não passa por cima das cópias antigas
  //   day, at   -> dia e hora da última cópia; hash, size -> o que havia nela; file -> nome do arquivo
  //   checkedAt -> última vez em que nada tinha mudado desde a cópia
  //   ok        -> já gravou alguma vez sem o navegador abrir janela
  //   error     -> 'ask' (o navegador pergunta onde salvar cada arquivo), 'confirm' (Brave: espera um clique, porque
  //                ele vem com essa pergunta ligada), 'perm' (sem permissão) ou 'fail'; failAt -> quando
  //   lowSince  -> desde quando os dados estão bem menores do que os da última cópia boa
  const AUTO_BACKUP_MSG = 'ytk-auto-backup';
  const AUTO_BACKUP_DIR = 'Focoruja';
  const AUTO_RETRY_MS = 3600000;
  const AUTO_LOW_DAYS = 14;
  // Só estas chaves contam como mudança sua (novidades dos canais, modo foco e estado da tela mudam sozinhos).
  const AUTO_KEY_RE = /^(p:|n:|(modules|stats|reviews|speeds|plan|settings|motiva)$)/;

  function backupSummary(data) {
    const d = data || {};
    const list = (v) => (Array.isArray(v) ? v : []);
    const modules = list(d.modules);
    let done = 0;
    let notes = 0;
    for (const [k, v] of Object.entries(d)) {
      if (k.startsWith('p:') && v && v.done) done++;
      else if (k.startsWith('n:') && v) notes += list(v.items).filter(realNote).length;
    }
    const days = (d.stats && d.stats.days) || {};
    return {
      modules: modules.length,
      lessons: modules.reduce((a, m) => a + list(m && m.lessons).length, 0),
      done,
      notes,
      seconds: Object.values(days).reduce((a, x) => a + (Number(x) || 0), 0)
    };
  }

  function autoBackupHash(all) {
    // de motiva, só o que você escolheu e escreveu: as conquistas são registradas sozinhas
    const own = (k) => {
      if (k !== 'motiva') return all[k];
      const { focus, why } = cleanMotiva(all[k]);
      return focus.length || Object.keys(why).length ? { focus, why } : undefined;
    };
    const keys = Object.keys(all || {}).filter((k) => AUTO_KEY_RE.test(k) && own(k) !== undefined).sort();
    return hashString(JSON.stringify(keys.map((k) => [k, own(k)])));
  }

  function autoInfo(info) {
    const a = info && info.auto;
    return a && typeof a === 'object' ? a : {};
  }

  // Checagem barata (sem ler os dados): vale a pena tentar agora?
  function autoBackupDue(info, enabled, now = Date.now()) {
    if (!enabled) return false;
    const a = autoInfo(info);
    if (a.error === 'ask' || a.error === 'confirm') return false;
    if (a.error && now - (Number(a.failAt) || 0) < AUTO_RETRY_MS) return false;
    return a.day !== todayKey(new Date(now));
  }

  function fellByHalf(prev, cur) {
    if (!prev) return false;
    return ['modules', 'done', 'notes'].some((k) => prev[k] >= 4 && cur[k] < prev[k] / 2);
  }

  // O que fazer com a cópia de hoje. { action: 'save', file, text, auto } ou { action, auto } sem arquivo;
  // `auto` é o que gravar em backupInfo.auto (no caso de 'save', só depois que o arquivo existir).
  // `force` = pedido por um clique: não espera o dia seguinte nem a confirmação do Brave.
  function autoBackupPlan(all, { api = true, brave = false, force = false, id = uid().slice(-4), now = Date.now() } = {}) {
    const a = autoInfo(all && all.backupInfo);
    if (!hasUserData(all)) return { action: 'empty', auto: null }; // cópia vazia nunca é gravada
    if (!api) return { action: 'perm', auto: { ...a, error: 'perm', failAt: now } };
    if (brave && !a.ok && !force) return { action: 'confirm', auto: { ...a, error: 'confirm', failAt: now } };
    const hash = autoBackupHash(all);
    if (!force && a.at && a.hash === hash) return { action: 'same', auto: { ...a, error: '', checkedAt: now } };

    // Os dados caíram para menos da metade do que havia na última cópia? Pode ser perda: esta vai para um
    // arquivo à parte e as cópias dos outros dias ficam como estão. Depois de 14 dias assim, é o novo normal.
    const size = backupSummary(all);
    const lowSince = fellByHalf(a.size, size) ? Number(a.lowSince) || now : 0;
    const low = !!lowSince && now - lowSince < AUTO_LOW_DAYS * DAY_MS;
    const tag = a.id || id;
    const wd = new Date(now).getDay();
    const slot = low ? 'dados-reduzidos' : `${wd}-${['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'][wd]}`;
    const file = `${AUTO_BACKUP_DIR}/automatico-${tag}-${slot}.json`;
    return {
      action: 'save',
      file,
      text: JSON.stringify(buildBackup(all, now)),
      auto: { id: tag, ok: true, day: todayKey(new Date(now)), at: now, checkedAt: now, hash, file, size: low ? a.size : size, lowSince: low ? lowSince : 0, error: '', failAt: 0 }
    };
  }

  // Grava backupInfo.auto (e lastAt, se `saved`) sem mexer no resto. null em `auto` não muda nada; uma função
  // recebe o que está gravado agora e devolve o novo.
  async function saveAutoBackup(auto, saved = false) {
    if (!auto) return;
    await updateBackupInfo((i) => {
      const next = typeof auto === 'function' ? auto(autoInfo(i)) : auto;
      return { ...i, auto: next, ...(saved ? { lastAt: newestBackup(i, next.at), snoozeUntil: 0 } : {}) };
    });
  }

  function backupWhenText(ms, now = Date.now()) {
    const d = new Date(ms);
    const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const days = Math.max(0, daysBetween(ms, now));
    return days < 2 ? `${backupAgoText(days)} às ${time}` : `${backupAgoText(days)} (${d.toLocaleDateString('pt-BR')})`;
  }

  // Situação do backup em uma linha, para o painel, o ícone e as opções. `warn` pede atenção;
  // `problem` diz qual é o problema do automático (ver `error` acima).
  function backupLine(info, settings, now = Date.now()) {
    const i = info || {};
    const a = autoInfo(i);
    const on = !settings || settings.autoBackup !== false;
    const last = Number(i.lastAt) || 0;
    const old = !last || now - Math.max(last, Number(a.checkedAt) || 0) > BACKUP_EVERY_DAYS * DAY_MS;
    const lastText = last ? `Último backup ${backupWhenText(last, now)}` : 'Nenhum backup ainda';
    if (on && a.error) {
      const why = { ask: 'o automático está parado', confirm: 'falta ligar o automático', perm: 'o automático está sem permissão', fail: 'o automático falhou' };
      return { text: `${lastText} · ${why[a.error] || why.fail}`, warn: true, problem: a.error };
    }
    if (on && a.at && a.at === last) return { text: `Backup automático ${backupWhenText(last, now)}`, warn: false, problem: '' };
    return { text: lastText, warn: old && !on, problem: '' };
  }

  // Aviso sobre a pasta antiga das cópias automáticas ('' para quem nunca usou o nome antigo). Até a 1.22 a extensão se
  // chamava YouTube Estudos e gravava numa pasta com esse nome: quem vem daquela época continua com cópias lá.
  const OLD_BACKUP_DIR = 'YouTube Estudos';
  const RENAMED_AT = Date.UTC(2026, 11, 29);
  function autoBackupPlace(info) {
    const file = String(autoInfo(info).file || '');
    if (!file) return '';
    const inOld = file.startsWith(OLD_BACKUP_DIR + '/');
    const had = inOld || (Number(info.since) || RENAMED_AT) < RENAMED_AT;
    if (inOld) return `A última cópia automática está em Downloads/${OLD_BACKUP_DIR}. As próximas vão para Downloads/${AUTO_BACKUP_DIR}.`;
    return had ? `As cópias automáticas de antes da versão 2.0 continuam em Downloads/${OLD_BACKUP_DIR} e ainda servem para restaurar.` : '';
  }

  // Explicação do problema do backup automático ('' quando não há).
  function autoBackupHelp(problem) {
    if (problem === 'confirm') return 'O Brave costuma perguntar onde salvar cada arquivo. Para a cópia diária sair sozinha, desligue "Perguntar onde salvar cada arquivo antes de fazer download" em brave://settings/downloads e clique em Ligar agora.';
    if (problem === 'ask') return 'O navegador perguntou onde salvar, então a cópia diária parou para não abrir uma janela todo dia. Desligue "Perguntar onde salvar cada arquivo antes de fazer download" nas configurações de downloads do navegador e tente de novo.';
    if (problem === 'perm') return 'A extensão ainda não tem permissão para salvar arquivos. Recarregue a extensão na página de extensões do navegador. Enquanto isso, use Fazer backup.';
    if (problem) return 'O navegador não conseguiu gravar o arquivo na pasta Downloads. A extensão tenta de novo sozinha. Enquanto isso, use Fazer backup.';
    return '';
  }

  // ---------- restaurar e apagar com segurança ----------
  const UNDO_DAYS = 7;

  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  // Lê e confere um arquivo de backup antes de qualquer gravação. Erro com texto para mostrar na tela.
  // Devolve { data, exportedAt (ms ou 0), summary }.
  function parseBackup(text) {
    let p;
    try {
      p = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('o arquivo está incompleto ou não é um .json válido');
    }
    if (!isObj(p) || !isOurApp(p.app)) throw new Error('este arquivo não é um backup do Focoruja');
    if (!('data' in p) && Array.isArray(p.modules)) throw new Error('este é um arquivo de módulos, não um backup. Use Importar módulos');
    if (Number(p.version) > BACKUP_VERSION) throw new Error('este backup foi feito por uma versão mais nova da extensão. Atualize a extensão e tente de novo');
    if (!isObj(p.data)) throw new Error('o arquivo está sem os dados');
    const data = {};
    for (const [k, v] of Object.entries(p.data)) if (!LOCAL_KEYS.includes(k)) data[k] = v;
    const bad = (what) => { throw new Error(`o arquivo está danificado (${what})`); };
    if ('modules' in data && !(Array.isArray(data.modules) && data.modules.every((m) => isObj(m) && m.id && (m.lessons === undefined || (Array.isArray(m.lessons) && m.lessons.every(isObj)))))) bad('módulos');
    if ('settings' in data && !isObj(data.settings)) bad('ajustes');
    if ('stats' in data && !(isObj(data.stats) && (data.stats.days === undefined || isObj(data.stats.days)))) bad('tempo de estudo');
    if ('reviews' in data && !isObj(data.reviews)) bad('revisões');
    for (const [k, v] of Object.entries(data)) {
      if (k.startsWith('p:') && !isObj(v)) bad('progresso');
      if (k.startsWith('n:') && !(isObj(v) && (v.items === undefined || (Array.isArray(v.items) && v.items.every(isObj))))) bad('anotações');
    }
    const summary = backupSummary(data);
    if (!summary.modules && !summary.notes && !summary.seconds && !hasUserData(data)) throw new Error('o arquivo não tem módulos, progresso nem anotações');
    return { data, exportedAt: Date.parse(p.exportedAt) || 0, summary };
  }

  // Troca os dados salvos por `data`, sem um instante em que tudo esteja apagado: 1) grava os dados novos
  // junto com a cópia do estado atual em `undo`; 2) só então remove as chaves que sobraram. Se 1 falhar, os
  // dados atuais e a cópia que já havia continuam lá. backupInfo é deste navegador e não muda. Com todas as travas: nada é gravado no meio,
  // e o backup automático espera terminar.
  function replaceData(data, reason, now = Date.now()) {
    return withAllLocks((guard) => swapData(data, reason, now, guard));
  }

  async function swapData(data, reason, now, guard) {
    const all = await store.get(null);
    const next = {};
    for (const [k, v] of Object.entries(data || {})) if (!LOCAL_KEYS.includes(k)) next[k] = v;
    const after = autoBackupHash(next);
    const prev = all.undo;
    // Restaurou o arquivo errado e já escolheu outro, sem mudar nada no meio: o que interessa guardar
    // continua sendo o estado de antes da primeira restauração.
    const keep = reason !== 'undo' && isObj(prev) && prev.reason !== 'undo' && prev.after === autoBackupHash(all) && now - prev.at < UNDO_DAYS * DAY_MS;
    const undo = keep ? { ...prev, at: now, reason, after } : { at: now, reason, data: buildBackup(all, now).data, after };
    guard();
    // uma gravação só: ou entram os dados novos e a cópia dos de antes, ou não muda nada
    await store.set({ ...next, undo, dataGen: Math.max(now, (Number(all.dataGen) || 0) + 1) });
    const left = Object.keys(all).filter((k) => !(k in next) && !LOCAL_KEYS.includes(k));
    if (left.length) await store.remove(left);
    return undo;
  }

  // Cópia guardada pela última troca (null se não há ou já passou de 7 dias; a vencida é apagada).
  async function getUndo(now = Date.now()) {
    const { undo } = await store.get('undo');
    if (!isObj(undo) || !isObj(undo.data)) return null;
    if (now - undo.at < UNDO_DAYS * DAY_MS) return undo;
    await store.remove('undo');
    return null;
  }

  // Volta ao estado guardado. O estado de agora fica guardado no lugar: dá para desistir de desfazer.
  // Vale a cópia que estava na tela (`at`): dois cliques, ou duas abas, não desfazem duas vezes.
  async function undoReplace(now = Date.now(), at) {
    const shown = at === undefined ? ((await getUndo(now)) || {}).at : at;
    return withAllLocks(async (guard) => {
      const undo = await getUndo(now);
      if (!undo || undo.at !== shown) return false;
      await swapData(undo.data, 'undo', Math.max(now, undo.at + 1), guard);
      return true;
    });
  }

  function undoText(undo, now = Date.now()) {
    const when = backupWhenText(undo.at, now);
    if (undo.reason === 'wipe') return { title: 'Dados apagados', text: `Você apagou tudo ${when}. A cópia de antes fica guardada por ${UNDO_DAYS} dias.`, button: 'Recuperar os dados' };
    if (undo.reason === 'undo') return { title: 'Restauração desfeita', text: `Você desfez a troca ${when}. O que havia antes de desfazer fica guardado por ${UNDO_DAYS} dias.`, button: 'Voltar atrás' };
    return { title: 'Backup restaurado', text: `Você restaurou um backup ${when}. Os dados de antes ficam guardados por ${UNDO_DAYS} dias.`, button: 'Desfazer restauração' };
  }

  // Apaga módulos, progresso e anotações, guardando a cópia antes. Os ajustes ficam, e o registro dos
  // pacotes e das trilhas escolhidas também (módulo pronto apagado não volta sozinho).
  function wipeData(now = Date.now()) {
    return withAllLocks(async (guard) => {
      const { settings, packState, packChoice } = await store.get(['settings', 'packState', 'packChoice']);
      const keep = { settings, packState, packChoice };
      return swapData(Object.fromEntries(Object.entries(keep).filter(([, v]) => v)), 'wipe', now, guard);
    });
  }

  // ---------- revisão espaçada das anotações ----------
  // Cada anotação volta para revisão 1, 7 e 30 dias depois de escrita.
  const REVIEW_DAYS = [1, 7, 30];

  // Chave estável de uma anotação (anotações muito antigas podem não ter id).
  function noteKey(videoId, item) {
    return item && item.id ? String(item.id) : `${videoId}:${(item && item.at) || 0}`;
  }

  // Dias de calendário entre duas datas (pelo fuso local).
  function daysBetween(fromMs, toMs) {
    const a = new Date(fromMs);
    const b = new Date(toMs);
    const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((db - da) / DAY_MS);
  }

  // Quantas etapas já venceram para uma anotação com esta idade em dias.
  function stagesElapsed(ageDays) {
    return REVIEW_DAYS.filter((d) => ageDays >= d).length;
  }

  function reviewLabel(stage) {
    const d = REVIEW_DAYS[stage];
    return d === 1 ? '1 dia depois' : `${d} dias depois`;
  }

  // Anotações para revisar hoje, das mais antigas para as mais novas.
  function dueReviews(notes, reviews, now = Date.now()) {
    const out = [];
    for (const [videoId, n] of Object.entries(notes || {})) {
      for (const item of (n && n.items) || []) {
        if (!item || !item.at || !String(item.text || '').trim()) continue;
        const key = noteKey(videoId, item);
        const stage = Number((reviews && reviews[key] && reviews[key].stage) || 0);
        if (stage >= REVIEW_DAYS.length) continue;
        const age = daysBetween(item.at, now);
        // O rótulo mostra a etapa mais longa que já venceu (anotação de 40 dias: "30 dias depois").
        if (age >= REVIEW_DAYS[stage]) out.push({ videoId, item, key, stage, age, label: reviewLabel(Math.max(stage, stagesElapsed(age) - 1)) });
      }
    }
    return out.sort((a, b) => a.item.at - b.item.at);
  }

  // Em quantos dias vence a próxima revisão (null se não há nenhuma pela frente).
  function nextReviewIn(notes, reviews, now = Date.now()) {
    let best = null;
    for (const [videoId, n] of Object.entries(notes || {})) {
      for (const item of (n && n.items) || []) {
        if (!item || !item.at || !String(item.text || '').trim()) continue;
        const r = reviews && reviews[noteKey(videoId, item)];
        const stage = Number((r && r.stage) || 0);
        if (stage >= REVIEW_DAYS.length) continue;
        const wait = Math.max(0, REVIEW_DAYS[stage] - daysBetween(item.at, now));
        if (best === null || wait < best) best = wait;
      }
    }
    return best;
  }

  // Revisar avança para a próxima etapa que ainda não venceu: uma anotação antiga
  // revisada uma vez não volta três vezes seguidas.
  function reviewedStage(item, current, now = Date.now()) {
    const age = daysBetween(item.at, now);
    return Math.min(REVIEW_DAYS.length, Math.max(Number(current || 0) + 1, stagesElapsed(age)));
  }

  function markReviewed(entries, now = Date.now()) {
    return withLock('ytk-data', async (guard) => {
      const { reviews } = await store.get('reviews');
      const next = reviews && typeof reviews === 'object' ? { ...reviews } : {};
      for (const e of entries) {
        const cur = Number((next[e.key] && next[e.key].stage) || 0);
        // já marcada em outra aba, ou por outro clique, depois que esta lista foi montada: não pula uma etapa
        if (e.stage !== undefined && cur !== e.stage) continue;
        next[e.key] = { stage: reviewedStage(e.item, cur, now), at: now };
      }
      guard();
      await store.set({ reviews: next });
      return next;
    });
  }

  // ---------- trava entre abas ----------
  // Web Locks (navigator.locks) é compartilhado pelas abas da mesma origem; uma fila local por nome
  // cobre o caso sem a API (testes, navegadores antigos). Só que a página do YouTube e a extensão (service
  // worker, opções, ícone) são origens diferentes: as travas que os dois lados usam são pedidas também ao
  // service worker, por uma porta aberta enquanto a gravação durar.
  // Quem precisa de mais de uma pede nesta ordem, para duas nunca esperarem uma pela outra.
  const SHARED_LOCKS = ['ytk-data', 'ytk-modules', 'ytk-notes', 'ytk-motiva'];
  // A de backupInfo fica de fora de withAllLocks: a troca dos dados não mexe nele.
  const REMOTE_LOCKS = [...SHARED_LOCKS, 'ytk-backup'];
  const LOCK_PORT = 'ytk-lock:';
  const LOCK_HELLO_MS = 2000;  // sem resposta do service worker: segue só com a trava da página
  const LOCK_WAIT_MS = 30000;  // vez de outro que não acaba: desiste com erro, sem gravar por cima
  const LOCK_HOLD_MS = 20000;  // o service worker solta a vez de quem travou no meio
  const LOCK_USE_MS = 15000;   // e, antes disso, a própria página já não grava mais (guard)
  // fn recebe guard(): chamar logo antes de gravar; dá erro se a vez já venceu.
  const lockQueues = {};
  function withLock(name, fn) {
    const prev = lockQueues[name] || Promise.resolve();
    const inner = () => (REMOTE_LOCKS.includes(name) && inWebPage() ? withRemoteLock(name, fn) : fn(() => {}));
    const run = prev.then(() => {
      const locks = typeof navigator !== 'undefined' && navigator.locks;
      return locks && typeof locks.request === 'function' ? locks.request(name, inner) : inner();
    });
    lockQueues[name] = run.catch(() => {});
    return run;
  }

  // Todas as travas dos dados, na ordem.
  function withAllLocks(fn) {
    const guards = [];
    const guard = () => guards.forEach((g) => g());
    return SHARED_LOCKS.reduceRight((run, name) => () => withLock(name, (g) => {
      guards.push(g);
      return run();
    }), () => fn(guard))();
  }

  function inWebPage() {
    return typeof location !== 'undefined' && /^https?:$/.test(location.protocol)
      && typeof chrome !== 'undefined' && !!chrome.runtime && typeof chrome.runtime.connect === 'function';
  }

  async function withRemoteLock(name, fn) {
    const port = await askLock(name);
    const until = Date.now() + LOCK_USE_MS;
    try {
      return await fn(() => {
        if (port && Date.now() > until) throw new Error('a gravação demorou demais. Tente de novo');
      });
    } finally {
      if (port) port.disconnect();
    }
  }

  // Porta com a vez concedida, ou null se o service worker não atender (versão antiga, extensão recarregando).
  // Se atendeu e a vez não chegou, dá erro: gravar assim mesmo poderia apagar o que o outro está gravando.
  function askLock(name) {
    return new Promise((resolve, reject) => {
      let port = null;
      let timer = null;
      let heard = false; // o service worker atendeu: daqui em diante, sem a vez não se grava
      const end = (ok) => {
        clearTimeout(timer);
        if (!ok && port) {
          try { port.disconnect(); } catch {}
        }
        resolve(ok ? port : null);
      };
      try {
        port = chrome.runtime.connect({ name: LOCK_PORT + name });
      } catch {
        return end(false);
      }
      timer = setTimeout(() => end(false), LOCK_HELLO_MS);
      port.onMessage.addListener((msg) => {
        heard = true;
        if (msg === 'go') return end(true);
        clearTimeout(timer);
        timer = setTimeout(() => {
          reject(new Error('outra aba está gravando. Tente de novo'));
          end(false);
        }, LOCK_WAIT_MS);
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError; // sem quem atenda: não é erro
        if (heard) reject(new Error('a extensão parou no meio da gravação. Tente de novo'));
        end(false);
      });
    });
  }

  // Lado do service worker: guarda a vez até a página fechar a porta.
  function serveLock(port) {
    const name = String((port && port.name) || '').startsWith(LOCK_PORT) ? port.name.slice(LOCK_PORT.length) : '';
    if (!REMOTE_LOCKS.includes(name)) return;
    let release;
    let gone = false;
    const held = new Promise((r) => (release = r));
    port.onDisconnect.addListener(() => {
      gone = true;
      release();
    });
    port.postMessage('wait');
    withLock(name, () => {
      if (gone) return null;
      port.postMessage('go');
      const timer = setTimeout(release, LOCK_HOLD_MS);
      return held.then(() => clearTimeout(timer));
    }).catch(() => {});
  }

  // ---------- só 10 minutos ----------
  // Chave "sprint": { day, studied, goal, startedAt, state: 'active'|'done'|'off', doneAt, total, owner, ownerAt }.
  // O tempo é somado dentro do combinado, por uma aba de cada vez (owner): duas aulas tocando em abas
  // diferentes não contam em dobro. Só aulas contam (o flush do content.js só roda em aula).
  // Ao chegar na meta, a mesma gravação marca 'done': só a aba que fez essa passagem mostra o aviso.
  // `total` = quantas vezes o combinado foi cumprido.
  const SPRINT_MINUTES = 10;
  const SPRINT_MAX_MS = 3 * 3600000; // combinado esquecido aberto há mais de 3 h deixa de valer
  const SPRINT_LEASE_MS = 15000;     // aba que parou de contar há 15 s passa a vez para outra

  function cleanSprint(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const goal = Math.max(60, Number(r.goal) || SPRINT_MINUTES * 60);
    return {
      day: typeof r.day === 'string' ? r.day : '',
      studied: Math.min(goal, Math.max(0, Number(r.studied) || 0)),
      goal,
      startedAt: Number(r.startedAt) || 0,
      state: ['active', 'done', 'off'].includes(r.state) ? r.state : 'off',
      doneAt: Number(r.doneAt) || 0,
      total: Math.max(0, Math.floor(Number(r.total) || 0)),
      owner: typeof r.owner === 'string' ? r.owner : '',
      ownerAt: Number(r.ownerAt) || 0
    };
  }

  // Ainda vale? Do dia de hoje e, se em andamento, aberto há menos de 3 h.
  function sprintLive(sp, now) {
    if (sp.state === 'off' || sp.day !== todayKey(new Date(now))) return false;
    return !(sp.state === 'active' && now - sp.startedAt > SPRINT_MAX_MS);
  }

  function sprintStart(raw, now = Date.now(), minutes = SPRINT_MINUTES) {
    const prev = cleanSprint(raw);
    return { day: todayKey(new Date(now)), studied: 0, goal: minutes * 60, startedAt: now, state: 'active', doneAt: 0, total: prev.total, owner: '', ownerAt: 0 };
  }

  // Como está o combinado agora. null quando não há combinado de hoje (ou ele foi encerrado).
  function sprintStatus(raw, now = Date.now()) {
    const sp = cleanSprint(raw);
    if (!sprintLive(sp, now)) return null;
    return { state: sp.state, studied: sp.studied, goal: sp.goal, left: Math.max(0, sp.goal - sp.studied), pct: Math.min(100, (sp.studied / sp.goal) * 100), total: sp.total, startedAt: sp.startedAt };
  }

  // Soma segundos de aula vindos da aba `tabId`. { sprint, changed, finished }.
  function sprintAdd(raw, tabId, seconds, now = Date.now()) {
    const sp = cleanSprint(raw);
    // só vale o tempo depois do início do combinado (uma soma atrasada do combinado anterior não entra)
    const sec = Math.min(Math.max(0, Number(seconds) || 0), Math.max(0, (now - sp.startedAt) / 1000));
    if (sp.state !== 'active' || !sprintLive(sp, now) || !sec) return { sprint: sp, changed: false, finished: false };
    if (sp.owner && sp.owner !== tabId && now - sp.ownerAt < SPRINT_LEASE_MS) return { sprint: sp, changed: false, finished: false };
    const studied = Math.min(sp.goal, sp.studied + sec);
    const next = { ...sp, studied, owner: tabId, ownerAt: now };
    if (studied >= sp.goal) return { sprint: { ...next, state: 'done', doneAt: now, total: sp.total + 1, owner: '', ownerAt: 0 }, changed: true, finished: true };
    return { sprint: next, changed: true, finished: false };
  }

  // A aba vai trocar de página (próxima aula): solta a vez para a página nova contar logo.
  function sprintRelease(raw, tabId) {
    const sp = cleanSprint(raw);
    return sp.owner === tabId ? { ...sp, owner: '', ownerAt: 0 } : sp;
  }

  // Quando a linha "faltam N min" deixa de valer sozinha: 3 h depois do início ou à meia-noite.
  function sprintExpiresAt(raw) {
    const sp = cleanSprint(raw);
    if (sp.state !== 'active') return 0;
    const d = new Date(sp.startedAt);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    return Math.min(sp.startedAt + SPRINT_MAX_MS + 1, midnight);
  }

  function sprintEnd(raw) {
    return { ...cleanSprint(raw), state: 'off', owner: '', ownerAt: 0 };
  }

  function sprintLeftText(left) {
    const raw = Math.max(0, Number(left) || 0);
    if (raw <= 0) return 'combinado cumprido';
    const sec = Math.round(raw);
    if (sec < 60) return 'falta menos de 1 min';
    const min = Math.ceil(sec / 60);
    return min === 1 ? 'falta 1 min' : `faltam ${min} min`;
  }

  // Mensagem do aviso: conta quantas vezes você já cumpriu o combinado.
  function sprintDoneText(total) {
    const n = Math.max(1, Math.floor(Number(total) || 1));
    if (n === 1) return 'É a primeira vez que você cumpre o combinado. Começar era a parte difícil.';
    return `É a ${n}ª vez que você cumpre o combinado. Começar era a parte difícil.`;
  }

  async function getSprint() {
    const { sprint } = await store.get('sprint');
    return cleanSprint(sprint);
  }

  // Lê e grava o combinado com a trava entre abas; fn recebe o estado atual e devolve o novo.
  function updateSprint(fn) {
    return withLock('ytk-sprint', async () => {
      const { sprint } = await store.get('sprint');
      const next = fn(cleanSprint(sprint));
      await store.set({ sprint: next });
      return next;
    });
  }

  // Solta a vez desta aba (com a trava), antes de trocar de página.
  function releaseSprint(tabId) {
    return withLock('ytk-sprint', async () => {
      const { sprint } = await store.get('sprint');
      const sp = cleanSprint(sprint);
      if (sp.owner === tabId) await store.set({ sprint: sprintRelease(sp, tabId) });
    });
  }

  // Soma o tempo de aula no combinado (com a trava). Só grava se mudou.
  function addSprintSeconds(tabId, seconds, now = Date.now()) {
    return withLock('ytk-sprint', async () => {
      const { sprint } = await store.get('sprint');
      const r = sprintAdd(sprint, tabId, seconds, now);
      if (r.changed) await store.set({ sprint: r.sprint });
      return r;
    });
  }

  // ---------- identidade da aba ----------
  // A vez no combinado (owner) é da aba, não da página: recarregar (F5) ou abrir a próxima aula na
  // mesma aba continua com a mesma identidade, e a página nova conta na hora, mesmo que a antiga não
  // tenha conseguido soltar a vez. O service worker responde com sender.tab.id.
  const TAB_ID_MSG = 'ytk-tab-id';
  const TAB_ID_TIMEOUT_MS = 2000;

  // 'tab:<id>' para um id de aba válido (inteiro >= 0); '' para qualquer outra coisa.
  function tabOwnerId(id) {
    return Number.isInteger(id) && id >= 0 ? 'tab:' + id : '';
  }

  // Pergunta a identidade da aba com `ask()` (devolve uma promessa da resposta { id }).
  // Sem resposta válida (erro, service worker fora do ar, demora) devolve `fallback`.
  async function resolveTabId(ask, fallback, timeoutMs = TAB_ID_TIMEOUT_MS) {
    let timer = null;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    try {
      const r = await Promise.race([Promise.resolve().then(ask), late]);
      const id = r && typeof r.id === 'string' ? r.id : '';
      return /^tab:\d+$/.test(id) ? id : fallback;
    } catch {
      return fallback;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- vídeos novos dos canais ----------
  // Chave "news": { channels: { <canal>: { id, checkedAt, known: [videoId], fails } }, items: [...], dismissed: [videoId] }.
  // Cada canal é lido pelo feed público (feeds/videos.xml), sem conta. Na primeira leitura de um canal
  // os vídeos que já existem só ficam conhecidos; os que aparecerem depois viram aviso.
  const NEWS_CHECK_MS = 6 * 3600000;   // cada canal no máximo a cada 6 h
  const NEWS_MAX_AGE_MS = 30 * 86400000; // vídeo publicado há mais de 30 dias não é novidade
  const NEWS_MAX_ITEMS = 30;
  const NEWS_KNOWN = 60;
  const NEWS_DISMISSED = 300;
  const NEWS_PER_RUN = 4;
  const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

  // Chave de um canal: o link normalizado, sem diferença de maiúsculas.
  function channelKey(url) {
    return normalizeChannelUrl(url).toLowerCase();
  }

  function channelIdFromUrl(url) {
    const m = /\/channel\/(UC[A-Za-z0-9_-]{22})(?:[/?#]|$)/.exec(normalizeChannelUrl(url));
    return m ? m[1] : '';
  }

  // Acha o id (UC...) no HTML da página de um canal.
  // Só olha o que identifica o dono da página (link canônico, og:url, metadados do canal), nunca ids
  // soltos no meio do HTML (canais recomendados). Se as fontes discordarem, não arrisca: devolve ''.
  function extractChannelId(html) {
    const t = String(html || '');
    const pats = [
      /<link[^>]+rel="canonical"[^>]+href="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/g,
      /<meta[^>]+property="og:url"[^>]+content="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/g,
      /<meta[^>]+itemprop="(?:identifier|channelId)"[^>]+content="(UC[A-Za-z0-9_-]{22})"/g
    ];
    const found = new Set();
    for (const re of pats) for (const m of t.matchAll(re)) found.add(m[1]);
    for (const obj of jsonObjectsAfter(t, '"channelMetadataRenderer"')) {
      const own = topLevelString(obj, 'externalId');
      if (own) {
        if (!CHANNEL_ID_RE.test(own)) return '';
        found.add(own);
      }
    }
    return found.size === 1 ? [...found][0] : '';
  }

  // Textos dos objetos JSON logo depois de cada `"chave":` no HTML, com chaves balanceadas
  // e respeitando strings (sem eval nem JSON.parse do HTML inteiro).
  function jsonObjectsAfter(text, keyLiteral) {
    const out = [];
    let from = 0;
    for (;;) {
      const at = text.indexOf(keyLiteral, from);
      if (at < 0) break;
      from = at + keyLiteral.length;
      const open = /^\s*:\s*\{/.exec(text.slice(from, from + 40));
      if (!open) continue;
      const start = from + open[0].length - 1;
      let depth = 0;
      let inStr = false;
      let end = -1;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inStr) {
          if (ch === '\\') i++;
          else if (ch === '"') inStr = false;
        } else if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) {
          end = i;
          break;
        }
      }
      if (end > 0) out.push(text.slice(start, end + 1));
    }
    return out;
  }

  // Valor de texto de uma chave no primeiro nível de um objeto JSON (ignora objetos aninhados).
  function topLevelString(obj, key) {
    let depth = 0;
    for (let i = 0; i < obj.length; i++) {
      const ch = obj[i];
      if (ch === '"') {
        let j = i + 1;
        while (j < obj.length && obj[j] !== '"') j += obj[j] === '\\' ? 2 : 1;
        const str = obj.slice(i + 1, j);
        if (depth === 1 && str === key) {
          const v = /^\s*:\s*"([^"\\]*)"/.exec(obj.slice(j + 1, j + 200));
          if (v) return v[1];
        }
        i = j;
      } else if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') depth--;
    }
    return '';
  }

  function decodeXml(text) {
    return String(text || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }

  // Lê o feed Atom de um canal: [{ videoId, title, published, short }], na ordem do feed.
  // Devolve null se a resposta não for um feed Atom completo (página de erro, HTML, corte no meio):
  // isso conta como falha, e não como "o canal não tem vídeos".
  function parseChannelFeed(xml) {
    const text = String(xml || '');
    if (!/<feed[\s>]/.test(text) || !/<\/feed>\s*$/.test(text)) return null;
    if ((text.match(/<entry[\s>]/g) || []).length !== (text.match(/<\/entry>/g) || []).length) return null;
    const out = [];
    const entries = text.match(/<entry[\s>][\s\S]*?<\/entry>/g) || [];
    for (const e of entries) {
      const id = /<yt:videoId>\s*([^<\s]+)\s*<\/yt:videoId>/.exec(e);
      if (!id || !VIDEO_ID_RE.test(id[1])) continue;
      const title = /<title[^>]*>([\s\S]*?)<\/title>/.exec(e);
      const pub = /<published>\s*([^<]+?)\s*<\/published>/.exec(e);
      const link = /<link[^>]+rel="alternate"[^>]+href="([^"]+)"/.exec(e) || /<link[^>]+href="([^"]+)"[^>]+rel="alternate"/.exec(e);
      const published = pub ? Date.parse(pub[1]) : NaN;
      out.push({
        videoId: id[1],
        title: decodeXml(title ? title[1] : '').replace(/\s+/g, ' ').trim(),
        published: Number.isFinite(published) ? published : 0,
        short: !!(link && /\/shorts\//.test(link[1]))
      });
    }
    return out;
  }

  function cleanNews(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const channels = {};
    for (const [k, v] of Object.entries(r.channels && typeof r.channels === 'object' ? r.channels : {})) {
      if (!v || typeof v !== 'object') continue;
      channels[k] = {
        id: CHANNEL_ID_RE.test(v.id) ? v.id : '',
        // último id confirmado, guardado quando o id é esquecido para ser procurado de novo
        ...(CHANNEL_ID_RE.test(v.lastId) ? { lastId: v.lastId } : {}),
        checkedAt: Number(v.checkedAt) || 0,
        known: Array.isArray(v.known) ? v.known.filter((x) => VIDEO_ID_RE.test(x)).slice(-NEWS_KNOWN) : null,
        fails: Number(v.fails) || 0
      };
    }
    const items = (Array.isArray(r.items) ? r.items : [])
      .filter((x) => x && VIDEO_ID_RE.test(x.videoId) && typeof x.channel === 'string')
      .map((x) => ({ videoId: x.videoId, title: String(x.title || ''), published: Number(x.published) || 0, channel: x.channel, foundAt: Number(x.foundAt) || 0 }));
    const dismissed = (Array.isArray(r.dismissed) ? r.dismissed : []).filter((x) => VIDEO_ID_RE.test(x)).slice(-NEWS_DISMISSED);
    return { channels, items, dismissed };
  }

  // Canais dos módulos ativos (não arquivados): { <chave>: { url, name, avatar, moduleIds } }.
  function newsChannels(modules) {
    const out = {};
    for (const m of modules || []) {
      if (!m || m.archived || !m.channelUrl) continue;
      const key = channelKey(m.channelUrl);
      if (!key) continue;
      if (!out[key]) out[key] = { url: normalizeChannelUrl(m.channelUrl), name: m.channelName || '', avatar: m.channelAvatar || '', moduleIds: [] };
      if (!out[key].name && m.channelName) out[key].name = m.channelName;
      if (!out[key].avatar && m.channelAvatar) out[key].avatar = m.channelAvatar;
      out[key].moduleIds.push(m.id);
    }
    return out;
  }

  // Quais canais ler agora: os que nunca foram lidos primeiro, depois os mais antigos; no máximo `limit`.
  // Canal que falhou várias vezes espera mais (6 h, 12 h, 24 h...).
  function newsDue(channels, raw, now = Date.now(), limit = NEWS_PER_RUN) {
    const st = cleanNews(raw);
    return Object.keys(channels || {})
      .filter((k) => {
        const c = st.channels[k];
        if (!c) return true;
        const wait = NEWS_CHECK_MS * Math.pow(2, Math.min(c.fails, 3));
        return now - c.checkedAt >= wait;
      })
      .sort((a, b) => ((st.channels[a] || {}).checkedAt || 0) - ((st.channels[b] || {}).checkedAt || 0))
      .slice(0, limit);
  }

  function moduleVideoIds(modules) {
    const ids = new Set();
    for (const m of modules || []) for (const l of (m && m.lessons) || []) if (l && l.videoId) ids.add(l.videoId);
    return ids;
  }

  // Outras chaves (links) que já foram resolvidas para o mesmo id de canal: o mesmo canal com @nome
  // antigo, @nome novo ou /channel/UC...
  function channelAliases(st, id, except) {
    if (!id) return [];
    return Object.keys(st.channels).filter((k) => k !== except && st.channels[k].id === id);
  }

  // Corta a lista de avisos guardando primeiro os que ainda podem aparecer (canal com módulo ativo).
  function trimNewsItems(st, modules, now) {
    const active = newsActiveKeys(st, newsChannels(modules));
    const inModules = moduleVideoIds(modules);
    st.items = st.items
      .filter((x) => !inModules.has(x.videoId) && now - x.published <= NEWS_MAX_AGE_MS)
      .sort((a, b) => (active(a.channel).length ? 0 : 1) - (active(b.channel).length ? 0 : 1) || b.published - a.published)
      .slice(0, NEWS_MAX_ITEMS);
  }

  // Junta o que veio do feed de um canal. entries = null quando a leitura falhou.
  function newsMerge(raw, key, channelId, entries, modules, now = Date.now(), opts = {}) {
    const st = cleanNews(raw);
    let prev = st.channels[key] || { id: '', checkedAt: 0, known: null, fails: 0 };
    if (!entries) {
      const fails = prev.fails + 1;
      const id = channelId || prev.id;
      // depois de 3 falhas seguidas, esquece o id achado na página do canal (na próxima vez procura de novo),
      // mas guarda o último id que já valia antes (nunca um id novo que ainda não teve leitura boa)
      // para saber se o canal mudou de dono
      st.channels[key] = fails >= 3
        ? { ...prev, id: '', lastId: prev.lastId || prev.id, checkedAt: now, fails }
        : { ...prev, id, checkedAt: now, fails };
      if (!st.channels[key].lastId) delete st.channels[key].lastId;
      return { state: st, added: 0 };
    }
    // o link agora leva a outro canal: o histórico e os avisos do canal antigo não valem para o novo
    const oldId = prev.id || prev.lastId || '';
    if (channelId && oldId && channelId !== oldId) {
      prev = { id: '', checkedAt: prev.checkedAt, known: null, fails: 0 };
      st.items = st.items.filter((x) => x.channel !== key);
    }
    // o mesmo canal já lido por outros links (troca de @nome, ou @nome e /channel/ em módulos diferentes):
    // junta os vídeos conhecidos de todos, para não perder nem repetir avisos
    const aliases = channelAliases(st, channelId, key);
    let baseKnown = prev.known;
    for (const k of aliases) {
      const kk = st.channels[k].known;
      if (Array.isArray(kk)) baseKnown = [...new Set([...(baseKnown || []), ...kk])];
    }
    const firstTime = !Array.isArray(baseKnown);
    const known = new Set(baseKnown || []);
    const inModules = moduleVideoIds(modules);
    const dismissed = new Set(st.dismissed);
    const listed = new Set(st.items.map((x) => x.videoId));
    let added = 0;
    for (const e of entries) {
      if (firstTime || known.has(e.videoId) || e.short) continue;
      if (inModules.has(e.videoId) || dismissed.has(e.videoId) || listed.has(e.videoId)) continue;
      if (!e.published || now - e.published > NEWS_MAX_AGE_MS) continue;
      st.items.push({ videoId: e.videoId, title: e.title, published: e.published, channel: key, foundAt: now });
      listed.add(e.videoId);
      added++;
    }
    const nextKnown = [...(baseKnown || [])];
    for (const e of entries.slice().reverse()) if (!known.has(e.videoId)) nextKnown.push(e.videoId);
    const done = { id: channelId || prev.id, checkedAt: now, known: nextKnown.slice(-NEWS_KNOWN), fails: 0 };
    st.channels[key] = done;
    // os outros links do mesmo canal ficam em dia junto (não gastam outra leitura no mesmo lote)
    for (const k of aliases) st.channels[k] = { ...done, known: done.known.slice() };
    if (opts.trim !== false) trimNewsItems(st, modules, now);
    return { state: st, added };
  }

  // Aplica várias leituras ([{ key, id, entries }]) sobre o estado atual, na hora de gravar.
  function newsApply(raw, results, modules, now = Date.now()) {
    let st = cleanNews(raw);
    let added = 0;
    for (const r of results || []) {
      const m = newsMerge(st, r.key, r.id, r.entries, modules, now, { trim: false });
      st = m.state;
      added += m.added;
    }
    // corta uma vez só, depois de todas as leituras do lote (com todos os apelidos já resolvidos)
    trimNewsItems(st, modules, now);
    return { state: st, added };
  }

  // Para cada chave de aviso, as chaves de canais ativos que são o mesmo canal (pela chave ou pelo id).
  function newsActiveKeys(st, chans) {
    const byId = {};
    for (const k of Object.keys(chans)) {
      const id = (st.channels[k] && st.channels[k].id) || channelIdFromUrl(chans[k].url);
      if (id) (byId[id] = byId[id] || []).push(k);
    }
    return (key) => {
      const out = new Set();
      if (chans[key]) out.add(key);
      const id = st.channels[key] && st.channels[key].id;
      for (const k of (id && byId[id]) || []) out.add(k);
      return [...out];
    };
  }

  // O que mostrar: vídeos de canais que ainda têm módulo ativo, que não entraram num módulo,
  // não foram dispensados e têm menos de 30 dias. Cada um com o canal e os módulos possíveis.
  function newsVisible(raw, modules, now = Date.now()) {
    const st = cleanNews(raw);
    const chans = newsChannels(modules);
    const active = newsActiveKeys(st, chans);
    const inModules = moduleVideoIds(modules);
    const dismissed = new Set(st.dismissed);
    const out = [];
    for (const x of st.items.slice().sort((a, b) => b.published - a.published)) {
      if (inModules.has(x.videoId) || dismissed.has(x.videoId) || now - x.published > NEWS_MAX_AGE_MS) continue;
      const keys = active(x.channel);
      if (!keys.length) continue;
      const main = chans[keys[0]];
      const moduleIds = [...new Set(keys.flatMap((k) => chans[k].moduleIds))];
      out.push({ ...x, channelName: keys.map((k) => chans[k].name).find(Boolean) || '', channelUrl: main.url, moduleIds });
    }
    return out;
  }

  function newsDismiss(raw, videoIds) {
    const st = cleanNews(raw);
    const ids = new Set(videoIds || []);
    st.items = st.items.filter((x) => !ids.has(x.videoId));
    st.dismissed = [...st.dismissed.filter((x) => !ids.has(x)), ...ids].filter((x) => VIDEO_ID_RE.test(x)).slice(-NEWS_DISMISSED);
    return st;
  }

  // "hoje", "ontem", "há 3 dias"
  function newsAgoText(published, now = Date.now()) {
    const day = (t) => {
      const d = new Date(t);
      return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    };
    const days = Math.max(0, Math.round((day(now) - day(published)) / 86400000));
    if (days === 0) return 'hoje';
    if (days === 1) return 'ontem';
    return `há ${days} dias`;
  }

  // Coloca um vídeo como aula no fim do módulo (na seção da última aula). Marca a aula com `added`
  // para ela continuar no módulo quando um pacote pronto for atualizado.
  function addVideoLesson(modules, moduleId, video, now = Date.now()) {
    let target = null;
    const list = (modules || []).map((m) => {
      if (!m || m.id !== moduleId) return m;
      const lessons = Array.isArray(m.lessons) ? m.lessons.slice() : [];
      if (!lessons.some((l) => l.videoId === video.videoId)) {
        const last = lessons[lessons.length - 1];
        lessons.push({ id: uid(), videoId: video.videoId, title: video.title || '', section: last ? last.section || '' : '', d: Number(video.d) || 0, added: now });
      }
      target = { ...m, lessons, updatedAt: now };
      return target;
    });
    return { modules: list, module: target };
  }

  // A leitura também precisa estar dentro da trava, inclusive nas alterações do painel.
  function updateModules(fn, quickAddLast) {
    return withLock('ytk-modules', async (guard) => {
      const list = await getModules();
      const modules = fn(list);
      if (!modules) return list;
      guard();
      if (quickAddLast) await store.set({ modules, quickAddLast });
      else await saveModules(modules);
      return modules;
    });
  }

  function quickAddGroups(modules, lastId, query) {
    const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = fold(query).trim();
    const matches = modules.filter((m) => !m.archived && fold([m.title, m.titlePt, m.track, m.channelName].join(' ')).includes(q));
    const last = matches.find((m) => m.id === lastId);
    const { groups } = groupModulesByTrack(matches.filter((m) => m !== last));
    if (last) groups.unshift({ name: 'Último usado', modules: [last] });
    return groups;
  }

  // Isola a lista para não importar recomendações nem seguir a continuação de outra seção.
  function playlistPage(data) {
    function find(node, key) {
      if (!node || typeof node !== 'object') return;
      if (node[key]) return node[key];
      for (const child of Object.values(node)) {
        const match = find(child, key);
        if (match) return match;
      }
    }
    // Lista em que os vídeos estão, no formato antigo (playlistVideoRenderer) ou novo (lockupViewModel).
    // A continuação só vale se for vizinha dos vídeos: a página também tem uma de recomendações.
    const isVideo = (x) => x && (x.playlistVideoRenderer || x.lockupViewModel);
    function videoList(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node) && node.some(isVideo)) return node;
      for (const child of Object.values(node)) {
        const match = videoList(child);
        if (match) return match;
      }
    }
    const list = find(data, 'playlistVideoListRenderer') || find(data, 'playlistVideoListContinuation');
    const items = list?.contents || videoList(data) || find(data, 'continuationItems') || [];
    const last = items.find?.((x) => x && (x.continuationItemRenderer || x.continuationItemViewModel));
    const more = last && (last.continuationItemRenderer || last.continuationItemViewModel);
    const token = find(find(more, 'continuationCommand'), 'token') || find(list?.continuations, 'nextContinuationData')?.continuation;
    const owner = find(data?.sidebar, 'videoOwnerRenderer')?.title || find(data?.header, 'ownerText')
      || find(items, 'playlistVideoRenderer')?.shortBylineText;
    const endpoint = owner?.runs?.[0]?.navigationEndpoint?.browseEndpoint;
    const path = endpoint?.canonicalBaseUrl || (endpoint?.browseId ? '/channel/' + endpoint.browseId : '');
    return { items, token, incomplete: !!more && !token, owner, channelUrl: path ? normalizeChannelUrl('https://www.youtube.com' + path) : '' };
  }

  function quickModule(title, playlist = {}, now = Date.now()) {
    return {
      id: uid(), title, createdAt: now, updatedAt: now,
      channelName: playlist.channelName || '', channelUrl: normalizeChannelUrl(playlist.channelUrl), channelAvatar: '',
      lessons: (playlist.videos || []).map((v) => ({
        id: uid(), videoId: v.videoId, title: v.title || '', d: Number(v.length) || 0, section: '', added: now
      }))
    };
  }

  async function quickAddLesson(video, moduleId, newTitle) {
    const created = moduleId ? null : quickModule(newTitle);
    const id = created ? created.id : moduleId;
    let result = null;
    await updateModules((list) => {
      const target = created || list.find((m) => m.id === id && !m.archived);
      if (!target) return;
      if (target.lessons?.some((l) => l.videoId === video.videoId)) {
        result = { title: target.title, duplicate: true };
        return;
      }
      const added = addVideoLesson(created ? [created, ...list] : list, id, video);
      result = { id, title: target.title, lessonId: added.module.lessons.at(-1).id, created: !!created };
      return added.modules;
    }, id);
    return result;
  }

  // Só desfaz a aula criada por este clique, preservando edições posteriores de outras abas.
  function undoQuickAdd(list, { id, lessonId, title, created }, now = Date.now()) {
    const m = list.find((x) => x.id === id);
    if (!m?.lessons?.some((l) => l.id === lessonId)) return null;
    const lessons = m.lessons.filter((l) => l.id !== lessonId);
    if (created && !lessons.length && m.title === title && !m.track && !m.channelUrl && !m.archived) {
      return list.filter((x) => x !== m);
    }
    return list.map((x) => x === m ? { ...m, lessons, updatedAt: now } : x);
  }

  async function getNews() {
    const { news } = await store.get('news');
    return cleanNews(news);
  }

  // Uma gravação por vez nesta aba: dois cliques rápidos em "Dispensar" não se atropelam.
  // Entre abas do YouTube, a trava do navegador (Web Locks, compartilhada pela origem) faz uma aba
  // esperar a outra terminar de ler e gravar.
  function updateNews(fn) {
    return withLock('ytk-news', async () => {
      const { news } = await store.get('news');
      const next = fn(cleanNews(news));
      await store.set({ news: next });
      return next;
    });
  }

  // ---------- modo foco ----------
  // Chave "focus": { day, seconds, nextAt, muted }. Conta o tempo de vídeo tocando fora dos módulos, por dia.
  const FOCUS_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60];
  const FOCUS_SNOOZE_MIN = 10;

  function focusLabel(min) {
    return min > 0 ? goalLabel(min) : 'Desligado';
  }

  // Estado do dia: em outro dia, recomeça do zero.
  function focusState(raw, now = Date.now()) {
    const day = todayKey(new Date(now));
    if (!raw || typeof raw !== 'object' || raw.day !== day) return { day, seconds: 0, nextAt: 0, muted: false };
    return {
      day,
      seconds: Math.max(0, Number(raw.seconds) || 0),
      nextAt: Math.max(0, Number(raw.nextAt) || 0),
      muted: !!raw.muted
    };
  }

  function focusAdd(raw, seconds, now = Date.now()) {
    const st = focusState(raw, now);
    st.seconds = Math.round(st.seconds + Math.max(0, Number(seconds) || 0));
    return st;
  }

  // Hora de avisar? Depois do limite, ou depois do "mais 10 min".
  function focusDue(raw, limitMin, now = Date.now()) {
    const st = focusState(raw, now);
    const limit = Math.max(0, Number(limitMin) || 0) * 60;
    if (!limit || st.muted) return false;
    return st.seconds >= Math.max(limit, st.nextAt);
  }

  function focusSnooze(raw, now = Date.now(), minutes = FOCUS_SNOOZE_MIN) {
    const st = focusState(raw, now);
    st.nextAt = st.seconds + minutes * 60;
    return st;
  }

  function focusMute(raw, now = Date.now()) {
    return { ...focusState(raw, now), muted: true };
  }

  function focusMessage(seconds) {
    const min = Math.max(1, Math.floor((Number(seconds) || 0) / 60));
    const t = min < 60 ? `${min} min` : formatDuration(min * 60);
    return `Hoje você já passou ${t} em vídeos fora dos seus módulos.`;
  }

  async function addFocusSeconds(seconds, now = Date.now()) {
    const { focus } = await store.get('focus');
    const next = focusAdd(focus, seconds, now);
    await store.set({ focus: next });
    return next;
  }

  async function updateFocus(fn, now = Date.now()) {
    const { focus } = await store.get('focus');
    const next = fn(focus, now);
    await store.set({ focus: next });
    return next;
  }

  // ---------- anotar com a legenda ----------
  // A legenda vem do que o player mostra na tela (as legendas precisam estar ligadas).
  const CAPTION_RECENT_MS = 4000;  // depois que a frase some, ainda dá para pegá-la por alguns segundos
  const CAPTION_BUFFER = 12;

  // Limpa o texto de uma legenda: espaços, marcações como [Música] e ♪, e o ">>" de troca de quem fala.
  function cleanCaption(text) {
    return String(text || '')
      .replace(/\[[^\]\d]{1,30}\]/g, ' ')
      .replace(/[♪♫]+/g, ' ')
      .replace(/^\s*(>>\s*|-\s+)/, '')
      .replace(/\s+>>\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Junta as linhas visíveis (a legenda automática mostra duas linhas que vão rolando).
  function captionFromLines(lines) {
    return cleanCaption((lines || []).map((l) => cleanCaption(l)).filter(Boolean).join(' '));
  }

  // Guarda as últimas frases vistas. A legenda automática cresce palavra por palavra:
  // quando a nova começa com a anterior, só atualiza a anterior.
  function pushCaption(buf, text, now) {
    const t = cleanCaption(text);
    const list = Array.isArray(buf) ? buf.slice() : [];
    if (!t) return list;
    const last = list[list.length - 1];
    if (last && (t === last.text || t.startsWith(last.text))) {
      list[list.length - 1] = { text: t, at: now };
      return list;
    }
    if (last && last.text.startsWith(t)) {
      list[list.length - 1] = { text: last.text, at: now };
      return list;
    }
    list.push({ text: t, at: now });
    return list.slice(-CAPTION_BUFFER);
  }

  // A frase para anotar: a que está na tela ou, se nada aparece agora, a última de poucos segundos atrás.
  function pickCaption(visible, buf, now, maxAgeMs = CAPTION_RECENT_MS) {
    const v = cleanCaption(visible);
    if (v) return v;
    const last = Array.isArray(buf) && buf.length ? buf[buf.length - 1] : null;
    return last && now - last.at <= maxAgeMs ? last.text : '';
  }

  // Coloca a frase entre aspas no texto da anotação, sem repetir a mesma frase.
  function insertCaption(current, caption) {
    const cap = cleanCaption(caption);
    const cur = String(current || '');
    if (!cap) return cur;
    const quoted = '“' + cap + '”';
    if (cur.includes(cap)) return cur;
    const base = cur.replace(/\s+$/, '');
    return base ? base + '\n' + quoted + ' ' : quoted + ' ';
  }

  // ---------- atalhos de teclado ----------
  // Escolhidos para não brigar com os do YouTube: ele usa Shift+N (próximo vídeo), mas não N sozinho;
  // Alt+→ e Alt+C não são dele. As letras vêm por e.code para funcionar também com Option no Mac.
  const SHORTCUTS = [
    { keys: 'N', action: 'note', label: 'Anotar no minuto atual' },
    { keys: 'Alt+→', action: 'next', label: 'Próxima aula do módulo' },
    { keys: 'Alt+C', action: 'done', label: 'Concluir a aula (ou desmarcar)' },
    { keys: 'Esc', action: 'leave', label: 'Sair da anotação e voltar ao vídeo' }
  ];

  // ev: { key, code, altKey, ctrlKey, metaKey, shiftKey, isComposing, editable }
  // ctx: { watch: está na página de um vídeo, lesson: o vídeo é aula de um módulo }
  // Devolve 'note' | 'next' | 'done' ou null (deixa a tecla para o YouTube e o navegador).
  function shortcutAction(ev, ctx) {
    if (!ev || !ctx || !ctx.watch) return null;
    if (ev.isComposing || ev.editable || ev.ctrlKey || ev.metaKey) return null;
    if (ev.altKey) {
      if (ev.shiftKey || !ctx.lesson) return null;
      if (ev.key === 'ArrowRight') return 'next';
      if (ev.code === 'KeyC') return 'done';
      return null;
    }
    if (!ev.shiftKey && (ev.key === 'n' || ev.key === 'N')) return 'note';
    return null;
  }

  // ---------- velocidade por módulo ----------
  // Chave "speeds": { [id do módulo]: velocidade }. Velocidade normal (1×) não fica salva.
  const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const SPEED_GUARD_MS = 6000;

  function normalizeSpeed(x) {
    const n = Number(x);
    if (!isFinite(n) || n < 0.25 || n > 4) return null;
    return Math.round(n * 100) / 100;
  }

  function cleanSpeeds(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    for (const [k, v] of Object.entries(obj)) {
      const r = normalizeSpeed(v);
      if (k && r !== null && r !== 1) out[k] = r;
    }
    return out;
  }

  function speedLabel(rate) {
    const r = normalizeSpeed(rate);
    if (r === null || r === 1) return 'Normal';
    return String(r).replace('.', ',') + '×';
  }

  // Novo objeto de velocidades com a do módulo trocada (1× ou inválida tira o módulo).
  function withModuleSpeed(speeds, moduleId, rate) {
    const next = cleanSpeeds(speeds);
    const r = normalizeSpeed(rate);
    if (!moduleId) return next;
    if (r === null || r === 1) delete next[moduleId];
    else next[moduleId] = r;
    return next;
  }

  // Passo de controle da velocidade numa aula, chamado a cada segundo.
  // state: { target, until, tries, known } (known = última velocidade vista no player).
  // Nos primeiros segundos o player do YouTube pode voltar a velocidade para 1×: reaplica até 3 vezes.
  // Depois disso, uma mudança no player é escolha da pessoa e vira a nova velocidade do módulo.
  function speedStep(state, current, now) {
    const cur = normalizeSpeed(current);
    const st = { ...state };
    if (cur === null) return { state: st, apply: null, save: null };
    if (st.until && now < st.until) {
      if (cur !== st.target) {
        if (cur === 1 && st.tries < 3) {
          st.tries++;
          return { state: st, apply: st.target, save: null };
        }
        st.until = 0;
        if (cur === 1) {
          // o player insistiu em 1×: desiste nesta aula, sem apagar a velocidade do módulo
          st.known = 1;
          return { state: st, apply: null, save: null };
        }
        st.known = cur;
        return { state: st, apply: null, save: cur };
      }
      st.known = cur;
      return { state: st, apply: null, save: null };
    }
    st.until = 0;
    if (st.known == null) {
      st.known = cur;
      return { state: st, apply: null, save: null };
    }
    if (cur !== st.known) {
      st.known = cur;
      return { state: st, apply: null, save: cur };
    }
    return { state: st, apply: null, save: null };
  }

  // Estado inicial ao abrir um vídeo. saved: velocidade do módulo (null fora de módulo).
  // carried: velocidade que a extensão aplicou no vídeo anterior; o player do YouTube a mantém
  // de um vídeo para o outro, então sem velocidade salva ela volta para 1× (não vaza para outro módulo).
  function speedStart(saved, current, now, carried = null) {
    const target = normalizeSpeed(saved);
    const cur = normalizeSpeed(current);
    if (target === null || target === 1) {
      const leak = carried != null && carried !== 1 && cur === normalizeSpeed(carried);
      return { state: { target: 1, until: 0, tries: 0, known: leak ? 1 : cur }, apply: leak ? 1 : null };
    }
    return { state: { target, until: now + SPEED_GUARD_MS, tries: 0, known: target }, apply: cur === target ? null : target };
  }

  async function getSpeeds() {
    const { speeds } = await store.get('speeds');
    return cleanSpeeds(speeds);
  }

  async function saveModuleSpeed(moduleId, rate) {
    const next = withModuleSpeed(await getSpeeds(), moduleId, rate);
    await store.set({ speeds: next });
    return next;
  }

  // ---------- previsão de término ----------
  // Mede o ritmo pelas aulas concluídas nas últimas 4 semanas e projeta o que falta.
  // Quando as aulas têm duração, o ritmo é em minutos de aula; senão, em número de aulas.
  const FORECAST_WINDOW_DAYS = 28;
  const FORECAST_MIN_SPAN = 3;

  function lessonLength(l, progress) {
    if (l && l.d > 0) return Number(l.d);
    const p = l && progress ? progress[l.videoId] : null;
    return p && p.d > 0 ? Number(p.d) : 0;
  }

  function moduleForecast(m, progress, now = Date.now(), windowDays = FORECAST_WINDOW_DAYS) {
    const lessons = (m && Array.isArray(m.lessons)) ? m.lessons : [];
    const prog = progress || {};
    if (!lessons.length) return { state: 'empty' };
    const lengths = lessons.map((l) => lessonLength(l, prog));
    const known = lengths.filter((x) => x > 0);
    const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;
    const weight = (i) => (avg ? (lengths[i] || avg) : 1);

    let remaining = 0;
    let remainingWork = 0;
    let doneCount = 0;
    let recentCount = 0;
    let recentWork = 0;
    let firstRecent = Infinity;
    lessons.forEach((l, i) => {
      const p = prog[l.videoId];
      if (p && p.done) {
        doneCount++;
        const at = Number(p.doneAt) || 0;
        if (at > 0 && at <= now) {
          const age = daysBetween(at, now);
          if (age >= 0 && age < windowDays) {
            recentCount++;
            recentWork += weight(i);
            if (at < firstRecent) firstRecent = at;
          }
        }
        return;
      }
      remaining++;
      const frac = p && p.d > 0 && p.t > 0 ? Math.min(1, p.t / p.d) : 0;
      remainingWork += weight(i) * (1 - frac);
    });

    if (!remaining) return { state: 'done', total: lessons.length };
    if (!recentCount) return { state: doneCount ? 'paused' : 'notStarted', remaining };
    if (recentCount < 2) return { state: 'few', remaining };

    const activeDays = daysBetween(firstRecent, now) + 1;
    const span = Math.min(windowDays, Math.max(FORECAST_MIN_SPAN, activeDays));
    const rate = recentWork / span;
    const days = Math.max(1, Math.ceil(remainingWork / rate));
    const start = startOfDay(now);
    const finishAt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days).getTime();
    return { state: 'ok', remaining, days, finishAt, recentCount, activeDays, perWeek: (recentCount / span) * 7 };
  }

  function forecastSpanText(days) {
    if (days <= 1) return '1 dia';
    if (days <= 30) return `${days} dias`;
    if (days <= 90) return `${Math.round(days / 7)} semanas`;
    const months = Math.round(days / 30);
    return months >= 24 ? 'mais de 2 anos' : `${months} meses`;
  }

  function forecastDateText(ms, now = Date.now()) {
    const d = new Date(ms);
    const base = `${d.getDate()} de ${MONTHS_PT[d.getMonth()]}.`;
    return d.getFullYear() === new Date(now).getFullYear() ? base : `${base} de ${d.getFullYear()}`;
  }

  // Texto curto para o cartão do módulo (só quando há previsão).
  function forecastShort(f) {
    return f && f.state === 'ok' ? `≈ ${forecastSpanText(f.days)}` : '';
  }

  // Frase completa e detalhe do ritmo, para a página do módulo.
  function forecastText(f, now = Date.now()) {
    if (!f) return null;
    switch (f.state) {
      case 'ok': {
        const aulas = f.recentCount === 1 ? '1 aula' : `${f.recentCount} aulas`;
        const when = f.activeDays <= 1 ? 'hoje' : `nos últimos ${f.activeDays} dias`;
        return {
          text: `No seu ritmo, termina em ${forecastSpanText(f.days)}, por volta de ${forecastDateText(f.finishAt, now)}`,
          detail: `Você concluiu ${aulas} ${when}. ${f.remaining === 1 ? 'Falta 1 aula' : `Faltam ${f.remaining} aulas`}.`
        };
      }
      case 'few':
        return { text: 'Conclua mais uma aula para ver quando termina', detail: '' };
      case 'paused':
        return { text: 'Sem aulas concluídas nas últimas 4 semanas', detail: 'Conclua uma aula para ver a nova previsão.' };
      case 'notStarted':
        return { text: 'Comece o módulo para ver quando termina', detail: '' };
      default:
        return null;
    }
  }

  // ---------- calendário e meta diária ----------
  const GOAL_OPTIONS = [0, 10, 15, 20, 30, 45, 60, 90, 120];
  const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function goalLabel(min) {
    if (!min) return 'Sem meta';
    if (min < 60) return `${min} min`;
    return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
  }

  // Cor do dia no calendário: 0 (nada) a 4. Com meta, mede pela meta; sem meta, por minutos.
  function dayLevel(seconds, goalMin) {
    const sec = Number(seconds) || 0;
    if (sec < 60) return 0;
    if (goalMin > 0) {
      const r = sec / (goalMin * 60);
      return r >= 1.5 ? 4 : r >= 1 ? 3 : r >= 0.5 ? 2 : 1;
    }
    const min = sec / 60;
    return min >= 60 ? 4 : min >= 30 ? 3 : min >= 15 ? 2 : 1;
  }

  function startOfDay(ms) {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  // Semanas do calendário (colunas de domingo a sábado), a última com o dia de hoje.
  function calendarWeeks(days, now = Date.now(), weeks = 53) {
    const end = startOfDay(now);
    const first = new Date(end.getFullYear(), end.getMonth(), end.getDate() - end.getDay() - (weeks - 1) * 7);
    const out = [];
    for (let w = 0; w < weeks; w++) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + w * 7 + d);
        const key = todayKey(date);
        const future = date > end;
        col.push({ key, time: date.getTime(), seconds: future ? 0 : Number((days || {})[key]) || 0, future });
      }
      out.push(col);
    }
    return out;
  }

  // Rótulos dos meses em cima das colunas em que o mês começa (sem colar um no outro).
  function monthLabels(weeks) {
    const out = [];
    let lastMonth = -1;
    let lastCol = -9;
    weeks.forEach((col, i) => {
      const firstOfMonth = col.find((c) => new Date(c.time).getDate() === 1);
      const month = new Date((firstOfMonth || col[0]).time).getMonth();
      if (i === 0) {
        lastMonth = month;
        if (new Date(col[0].time).getDate() <= 7) {
          out.push({ col: 0, label: MONTHS_PT[month] });
          lastCol = 0;
        }
        return;
      }
      if (firstOfMonth && month !== lastMonth) {
        lastMonth = month;
        if (i - lastCol >= 3) {
          out.push({ col: i, label: MONTHS_PT[month] });
          lastCol = i;
        }
      }
    });
    return out;
  }

  function activitySummary(weeks) {
    let activeDays = 0;
    let totalSeconds = 0;
    for (const col of weeks) for (const c of col) {
      if (c.seconds >= 60) activeDays++;
      totalSeconds += c.seconds;
    }
    return { activeDays, totalSeconds };
  }

  // Meta de hoje: segundos estudados, % da meta (até 100) e se bateu.
  function goalToday(days, goalMin, now = Date.now()) {
    const seconds = Number((days || {})[todayKey(new Date(now))]) || 0;
    const goal = Math.max(0, Number(goalMin) || 0) * 60;
    const pct = goal ? Math.min(100, Math.round((seconds / goal) * 100)) : 0;
    return { seconds, goal, pct, met: goal > 0 && seconds >= goal, left: Math.max(0, goal - seconds) };
  }

  // Dias seguidos batendo a meta (conta hoje se já bateu, senão começa de ontem).
  function goalStreak(days, goalMin, now = Date.now()) {
    const goal = (Number(goalMin) || 0) * 60;
    if (!goal) return 0;
    const d = startOfDay(now);
    const hit = (date) => (Number((days || {})[todayKey(date)]) || 0) >= goal;
    if (!hit(d)) d.setDate(d.getDate() - 1);
    let count = 0;
    while (hit(d) && count < 3660) {
      count++;
      d.setDate(d.getDate() - 1);
    }
    return count;
  }

  // ---------- sequência que perdoa ----------
  // Dia de estudo = pelo menos 1 min. Um dia sem estudo no meio da sequência é uma folga e não a quebra,
  // desde que a folga anterior tenha sido 7 dias antes ou mais (uma folga a cada 7 dias). Folga não soma dia.
  const STREAK_MILESTONES = [3, 7, 30, 100];
  const STREAK_REST_GAP = 7;

  function streakInfo(days, now = Date.now()) {
    const today = startOfDay(now);
    const dayAt = (o) => { // o dias antes de hoje, pelo calendário local
      const x = new Date(today);
      x.setDate(x.getDate() - o);
      return x;
    };
    const studied = (o) => (Number((days || {})[todayKey(dayAt(o))]) || 0) >= 60;
    const todayDone = studied(0);
    // Dois dias fechados seguidos sem estudo sempre quebram: a sequência só pode começar depois do último par.
    let start = 1;
    while (start < 4000 && (studied(start) || studied(start + 1))) start++;
    start--; // dia mais antigo que pode entrar
    // Do mais antigo para hoje, como os dias aconteceram. Hoje só entra se já estudou (o dia não acabou).
    let count = 0;
    let rests = []; // folgas, em dias antes de hoje (da mais antiga para a mais recente)
    for (let o = start; o >= (todayDone ? 0 : 1); o--) {
      if (studied(o)) count++;
      else if (count > 0) {
        const last = rests.length ? rests[rests.length - 1] : null;
        if (last !== null && last - o < STREAK_REST_GAP) {
          count = 0; // falta sem direito a folga: zera, e a próxima sequência começa no próximo dia estudado
          rests = [];
        } else rests.push(o);
      }
    }
    if (!count) rests = [];
    const lastRest = rests.length ? rests[rests.length - 1] : null;
    // próximo dia que ainda pode ficar sem estudo: hoje (se não estudou) ou amanhã
    const next = todayDone ? -1 : 0;
    return {
      count,
      todayDone,
      restDays: rests.slice().reverse().map((o) => todayKey(dayAt(o))), // da mais recente para a mais antiga
      restYesterday: !todayDone && lastRest === 1,
      restLeft: count > 0 && (lastRest === null || lastRest - STREAK_REST_GAP >= next),
      restIn: lastRest === null ? 0 : Math.max(0, STREAK_REST_GAP - lastRest) // dias até poder folgar de novo
    };
  }

  // Linha curta embaixo do número de dias de sequência.
  function streakNote(info) {
    if (!info || !info.count) return '';
    if (info.restYesterday) return 'ontem foi a folga: estude hoje';
    if (info.restLeft) return '1 folga disponível';
    const n = info.restIn;
    return n <= 1 ? 'folga liberada amanhã' : `folga liberada em ${n} dias`;
  }

  // ---------- bloco "Hoje" do painel ----------

  // Primeira aula não concluída do módulo depois de `fromIndex` (dá a volta até o começo); null se acabou.
  function nextUndone(m, progress, fromIndex = -1) {
    const lessons = (m && m.lessons) || [];
    const prog = progress || {};
    const undone = (l) => l && !(prog[l.videoId] && prog[l.videoId].done);
    for (let i = fromIndex + 1; i < lessons.length; i++) if (undone(lessons[i])) return lessons[i];
    for (let i = 0; i <= fromIndex && i < lessons.length; i++) if (undone(lessons[i])) return lessons[i];
    return null;
  }

  // A aula que o painel propõe agora: a mais recente, se não acabou; senão a próxima do mesmo módulo;
  // se esse módulo acabou, a primeira por fazer de outro módulo ativo. Sem histórico, a primeira aula.
  // Devolve { m, l, p, label } (p = progresso da aula ou null) ou null quando não há o que estudar.
  // Com módulos em foco (`focus`: ids), a aula sai deles enquanto houver o que fazer lá.
  function nextLesson(modules, progress, focus = []) {
    const list = (modules || []).filter((m) => m && !m.archived && Array.isArray(m.lessons));
    const chosen = (focus || []).map((id) => list.find((m) => m.id === id)).filter(Boolean);
    const inFocus = chosen.length ? nextLessonIn(chosen, progress) : null;
    // módulo em foco ainda por começar, mas você já estudou outros: não é o começo de tudo
    if (inFocus && inFocus.label === 'Comece por aqui' && nextLessonIn(list, progress).label !== 'Comece por aqui') inFocus.label = 'Próxima aula';
    return inFocus || nextLessonIn(list, progress);
  }

  function nextLessonIn(active, progress) {
    const prog = progress || {};
    const pick = (m, l, label) => ({ m, l, p: prog[l.videoId] || null, label });
    let best = null;
    for (const m of active) {
      m.lessons.forEach((l, i) => {
        const p = l && prog[l.videoId];
        if (p && p.at && (!best || p.at > best.p.at)) best = { m, i, p };
      });
    }
    if (best) {
      if (!best.p.done) return pick(best.m, best.m.lessons[best.i], 'Continuar de onde parou');
      const next = nextUndone(best.m, prog, best.i);
      if (next) return pick(best.m, next, 'Próxima aula');
    }
    for (const m of active) {
      const l = nextUndone(m, prog);
      if (l) return pick(m, l, best ? 'Próxima aula' : 'Comece por aqui');
    }
    return null;
  }

  // ---------- aulas abertas pelo ícone ----------
  const TAB_STATE_MSG = 'ytk-tab-state';
  // O player está fora do ponto de retomada `r` ({ target, exact, at: quando foi posto lá })? Com `exact` (dados
  // restaurados), passar do ponto também conta, descontando o que já tocou desde então.
  function offResume(t, r, now, rate = 1) {
    if (t < r.target - 3) return true;
    if (!r.exact) return false;
    return t > r.target + 2 + (r.at ? ((now - r.at) / 1000) * Math.max(1, rate || 1) : 0);
  }

  const NOTE_MSG = 'ytk-note'; // frase do fim de aula com a página fechando: quem grava é o service worker
  const PING_MSG = 'ytk-ping'; // o ícone confere se o service worker é desta versão

  function lessonUrl(videoId, moduleId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}` + (moduleId ? '#ytk-m=' + encodeURIComponent(moduleId) : '');
  }

  // Qual aba do YouTube usar para abrir `videoId` (ou a página inicial, sem videoId). tabs: as que responderam,
  // [{ id, windowId, active (na janela atual), lastAccessed, home, videoId, playing }]. Devolve { tab, ready }
  // (ready = já está no lugar certo, basta mostrar) ou null para abrir uma aba nova. A página inicial não
  // interrompe um vídeo tocando.
  function pickYouTubeTab(tabs, videoId = '') {
    const score = (t) => (t.active ? 2 : 0) + (t.playing ? 0 : 1);
    const list = (tabs || []).slice().sort((a, b) => score(b) - score(a) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
    const there = list.find((t) => (videoId ? t.videoId === videoId : t.home));
    if (there) return { tab: there, ready: true };
    const free = videoId ? list[0] : list.find((t) => !t.playing);
    return free ? { tab: free, ready: false } : null;
  }

  // Linha embaixo do título da próxima aula: o módulo e, se você já começou, onde parou.
  function nextLessonMeta(target) {
    if (!target) return '';
    const parts = [(target.m && target.m.title) || ''];
    const p = target.p;
    if (p && p.t > 0 && !p.done) parts.push(`Parou em ${formatTime(p.t)}${p.d ? ' de ' + formatTime(p.d) : ''}`);
    return parts.filter(Boolean).join(' · ');
  }

  // Linha de "Seu ano de estudo": dias e tempo nos últimos 12 meses, o total de sempre (só se for maior)
  // e as aulas concluídas.
  function activityLine({ activeDays = 0, yearSeconds = 0, totalSeconds = 0, done = 0, lessons = 0 } = {}) {
    const parts = [`${activeDays} ${activeDays === 1 ? 'dia' : 'dias'} com estudo`, `${formatDuration(yearSeconds)} nos últimos 12 meses`];
    if (totalSeconds - yearSeconds >= 60) parts.push(`${formatDuration(totalSeconds)} no total`);
    if (lessons > 0) parts.push(`${done} de ${lessons} ${lessons === 1 ? 'aula concluída' : 'aulas concluídas'}`);
    return parts.join(' · ');
  }

  // Marco atingido com `count` dias: 3, 7, 30, 100 e depois a cada 100.
  function streakMilestone(count) {
    count = Math.floor(Number(count) || 0);
    if (STREAK_MILESTONES.includes(count)) return count;
    return count > 100 && count % 100 === 0 ? count : 0;
  }

  function milestoneText(m) {
    if (m === 3) return 'Três dias de estudo na sequência. O hábito está começando a pegar.';
    if (m === 7) return 'Sete dias de estudo na sequência. Uma semana assim não é pouca coisa.';
    if (m === 30) return 'Um mês de estudo. Isso já virou hábito.';
    if (m === 100) return 'Cem dias. Pouca gente chega aqui, e você chegou.';
    return `${m} dias de constância. Continue no seu ritmo.`;
  }

  // ---------- resumo da semana ----------
  // Semana de segunda a domingo, pelo calendário local. O resumo é da semana que acabou.
  const WEEK_SHOW_DAYS = 3; // aparece de segunda a quarta, até você fechar

  function weekBounds(now = Date.now(), back = 1) {
    const today = startOfDay(now);
    const monday = new Date(today);
    monday.setDate(monday.getDate() - ((today.getDay() + 6) % 7) - 7 * back);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      days.push(d);
    }
    const end = new Date(monday);
    end.setDate(end.getDate() + 7);
    const first = days[0];
    const last = days[6];
    const label = first.getMonth() === last.getMonth()
      ? `${first.getDate()} a ${last.getDate()}/${last.getMonth() + 1}`
      : `${first.getDate()}/${first.getMonth() + 1} a ${last.getDate()}/${last.getMonth() + 1}`;
    return { key: todayKey(monday), start: monday.getTime(), end: end.getTime(), days: days.map((d) => todayKey(d)), label };
  }

  function smallHash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

  // Resumo da semana passada a partir de getAll(): minutos, dias, aulas concluídas, anotações,
  // módulo que mais andou e uma anotação da semana para relembrar (a mesma a semana toda).
  function weekSummary(data, now = Date.now()) {
    const w = weekBounds(now, 1);
    const days = (data && data.stats && data.stats.days) || {};
    const secs = (key) => Math.max(0, Number(days[key]) || 0);
    let seconds = 0;
    let activeDays = 0;
    let best = null;
    w.days.forEach((key, i) => {
      const s = secs(key);
      seconds += s;
      if (s >= 60) activeDays++;
      if (s >= 60 && (!best || s > best.seconds)) best = { key, seconds: s, weekday: WEEKDAYS[(i + 1) % 7] };
    });
    const prevSeconds = weekBounds(now, 2).days.reduce((a, k) => a + secs(k), 0);
    const inWeek = (at) => {
      at = Number(at) || 0;
      return at >= w.start && at < w.end;
    };

    // aulas concluídas na semana, e em qual módulo (o primeiro não arquivado que tem a aula)
    const modules = Array.isArray(data && data.modules) ? data.modules : [];
    const progress = (data && data.progress) || {};
    const byModule = new Map();
    let lessons = 0;
    for (const [vid, p] of Object.entries(progress)) {
      if (!p || !p.done || !inWeek(p.doneAt)) continue;
      lessons++;
      const m = modules.find((x) => !x.archived && Array.isArray(x.lessons) && x.lessons.some((l) => l && l.videoId === vid));
      if (m) byModule.set(m.id, (byModule.get(m.id) || 0) + 1);
    }
    let top = null;
    for (const m of modules) {
      const n = byModule.get(m.id) || 0;
      if (n && (!top || n > top.count)) {
        const list = Array.isArray(m.lessons) ? m.lessons : [];
        const done = list.filter((l) => l && progress[l.videoId] && progress[l.videoId].done).length;
        top = { id: m.id, title: m.title || 'Módulo', count: n, done, total: list.length };
      }
    }

    // anotações escritas na semana; uma delas para relembrar
    const notes = (data && data.notes) || {};
    const items = [];
    for (const [vid, n] of Object.entries(notes)) {
      if (!n || !Array.isArray(n.items)) continue;
      for (const it of n.items) {
        if (it && typeof it.text === 'string' && it.text.trim() && inWeek(it.at)) {
          items.push({ videoId: vid, id: it.id, t: Math.max(0, Number(it.t) || 0), at: Number(it.at) || 0, text: it.text.trim(), title: n.title || '' });
        }
      }
    }
    items.sort((a, b) => a.at - b.at || String(a.id).localeCompare(String(b.id)));
    const note = items.length ? items[smallHash(w.key) % items.length] : null;

    // estudou alguma vez antes dessa semana? (para não mostrar "semana parada" a quem está começando)
    const before = Object.entries(days).some(([k, v]) => k < w.days[0] && Number(v) >= 60);
    return {
      key: w.key,
      label: w.label,
      seconds,
      activeDays,
      best,
      prevSeconds,
      lessons,
      notes: items.length,
      top,
      note,
      empty: seconds < 60 && !lessons && !items.length,
      before
    };
  }

  // Mostrar o resumo agora? De segunda a quarta, até fechar; semana parada só para quem já estudou antes.
  function weekSummaryDue(sum, seenKey, now = Date.now()) {
    if (!sum || sum.key === seenKey) return false;
    const day = (startOfDay(now).getDay() + 6) % 7; // 0 = segunda
    if (day >= WEEK_SHOW_DAYS) return false;
    return !sum.empty || sum.before;
  }

  // Comparação com a semana anterior, sempre no tom de incentivo.
  function weekCompareText(sum) {
    if (!sum || sum.seconds < 60) return '';
    const diff = sum.seconds - sum.prevSeconds;
    if (sum.prevSeconds < 60) return 'Mais que na semana anterior, que ficou parada.';
    if (diff >= 60) return `${formatDuration(diff)} a mais que na semana anterior.`;
    if (diff <= -60) return `Na semana anterior foram ${formatDuration(sum.prevSeconds)}. Toda semana conta.`;
    return 'Quase igual à semana anterior: constância é isso.';
  }

  async function getView() {
    const { view } = await store.get('view');
    const v = view && typeof view === 'object' ? view : {};
    return {
      collapsed: Array.isArray(v.collapsed) ? v.collapsed : [],
      expanded: Array.isArray(v.expanded) ? v.expanded : [],
      showArchived: !!v.showArchived,
      // Recolhido até você abrir. Versões antigas gravavam calendarOpen: true sozinhas, ao fechar qualquer
      // aviso; por isso só vale o que foi escolhido no botão (calendarSet).
      calendarOpen: !!v.calendarSet && v.calendarOpen !== false,
      calendarSet: !!v.calendarSet,
      milestone: typeof v.milestone === 'string' ? v.milestone.slice(0, 40) : '',
      weekSeen: typeof v.weekSeen === 'string' ? v.weekSeen.slice(0, 20) : ''
    };
  }

  // Duas abas mexendo na tela inicial ao mesmo tempo não apagam a mudança uma da outra.
  function setView(patch) {
    return withLock('ytk-view', async () => {
      const next = { ...(await getView()), ...patch };
      if ('calendarOpen' in patch) next.calendarSet = true;
      await store.set({ view: next });
      return next;
    });
  }

  // ---------- modo estudo: painel no espaço vazio ao lado do vídeo ----------
  // No modo teatro o player ocupa a largura toda e o vídeo fica no meio, com faixas vazias dos lados.
  // Recebe as medidas do player (px), a proporção do vídeo e quanto os controles ocupam embaixo;
  // devolve a posição do painel dentro do player, ou null se a faixa for estreita demais.
  // O painel começa a uns 10% da altura do player (entre 16 e 96 px), um pouco abaixo do topo,
  // e sobe de volta até 16 px se o player for baixo demais para caber.
  const DOCK = { min: 300, max: 440, margin: 24, top: 16, topShare: 0.1, topMax: 96, minHeight: 260 };

  function studyDock({ width, height, aspect, side, controls } = {}) {
    width = Number(width);
    height = Number(height);
    if (!(width > 0 && height > 0)) return null;
    const a = Number(aspect) > 0 && Number.isFinite(Number(aspect)) ? Number(aspect) : 16 / 9;
    const videoWidth = Math.min(width, height * a);
    const gap = (width - videoWidth) / 2;
    const panel = Math.floor(Math.min(DOCK.max, gap - DOCK.margin * 2));
    if (panel < DOCK.min) return null;
    const below = Math.max(0, Number(controls) || 0) + 12;
    const preferred = Math.min(DOCK.topMax, Math.max(DOCK.top, Math.round(height * DOCK.topShare)));
    const top = Math.max(DOCK.top, Math.min(preferred, Math.floor(height - below - DOCK.minHeight)));
    const panelHeight = Math.floor(height - top - below);
    if (panelHeight < DOCK.minHeight) return null;
    const inGap = Math.floor((gap - panel) / 2);
    const right = side === 'right';
    return {
      side: right ? 'right' : 'left',
      left: right ? Math.floor(width - gap + inGap) : inGap,
      top,
      width: panel,
      height: panelHeight
    };
  }

  // ---------- plano de hoje ----------
  // Chave "plan": { day: 'AAAA-MM-DD', items: [{ videoId, moduleId, at }], skipped }.
  // Guarda só o plano do dia em que foi feito; um plano de outro dia não vale hoje, mas o que ficou
  // por fazer nele (até 7 dias atrás) volta como sugestão. Feito = aula concluída (progresso), então
  // concluir a aula em qualquer lugar risca o item. skipped = "Agora não" (o convite some até amanhã).
  const PLAN_MAX = 3;
  const PLAN_SUGGEST = 6;
  const PLAN_CARRY_DAYS = 7;

  function cleanPlan(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const items = [];
    for (const it of Array.isArray(r.items) ? r.items : []) {
      if (!it || typeof it.videoId !== 'string' || !VIDEO_ID_RE.test(it.videoId)) continue;
      if (items.some((x) => x.videoId === it.videoId)) continue;
      items.push({ videoId: it.videoId, moduleId: typeof it.moduleId === 'string' ? it.moduleId : '', at: Number(it.at) || 0 });
      if (items.length >= PLAN_MAX) break;
    }
    return { day: typeof r.day === 'string' ? r.day : '', items, skipped: !!r.skipped };
  }

  // O plano de hoje (vazio se o salvo é de outro dia).
  function planToday(raw, now = Date.now()) {
    const today = todayKey(new Date(now));
    const p = cleanPlan(raw);
    return p.day === today ? p : { day: today, items: [], skipped: false };
  }

  // Põe uma aula no plano de hoje. { plan, added, reason: 'dup' | 'full' | '' }.
  function planAdd(raw, videoId, moduleId, now = Date.now()) {
    const p = planToday(raw, now);
    if (!VIDEO_ID_RE.test(String(videoId || ''))) return { plan: p, added: false, reason: 'invalid' };
    if (p.items.some((x) => x.videoId === videoId)) return { plan: p, added: false, reason: 'dup' };
    if (p.items.length >= PLAN_MAX) return { plan: p, added: false, reason: 'full' };
    const items = [...p.items, { videoId, moduleId: String(moduleId || ''), at: now }];
    return { plan: { ...p, items, skipped: false }, added: true, reason: '' };
  }

  function planRemove(raw, videoId, now = Date.now()) {
    const p = planToday(raw, now);
    return { ...p, items: p.items.filter((x) => x.videoId !== videoId) };
  }

  // Troca o plano de hoje pela escolha [{ videoId, moduleId }] (mantém a ordem e a hora de quem já estava).
  function planSet(raw, chosen, now = Date.now()) {
    const p = planToday(raw, now);
    const items = (Array.isArray(chosen) ? chosen : []).map((c) => {
      const old = p.items.find((x) => c && x.videoId === c.videoId);
      return { videoId: c && c.videoId, moduleId: String((c && c.moduleId) || (old && old.moduleId) || ''), at: old ? old.at : now };
    });
    const next = cleanPlan({ day: p.day, items });
    return { ...next, skipped: next.items.length ? false : p.skipped };
  }

  // "Agora não": esconde o convite até amanhã (só quando o plano de hoje está vazio).
  function planSkip(raw, now = Date.now()) {
    const p = planToday(raw, now);
    return p.items.length ? p : { ...p, skipped: true };
  }

  function planDone(progress, videoId) {
    const pr = progress && progress[videoId];
    return !!(pr && pr.done);
  }

  // Acha a aula: primeiro no módulo guardado, depois em outro módulo ativo, por último num arquivado.
  function planFind(modules, videoId, moduleId) {
    const list = Array.isArray(modules) ? modules : [];
    const has = (m) => m && Array.isArray(m.lessons) && m.lessons.some((l) => l && l.videoId === videoId);
    const m = list.find((x) => x && x.id === moduleId && has(x)) ||
      list.find((x) => !(x && x.archived) && has(x)) ||
      list.find(has);
    if (!m) return null;
    return { module: m, lesson: m.lessons.find((l) => l && l.videoId === videoId) };
  }

  // O que o painel mostra: aulas do plano de hoje (some a que saiu dos módulos), feitas ou não.
  function planView(raw, modules, progress, now = Date.now()) {
    const p = planToday(raw, now);
    const items = [];
    for (const it of p.items) {
      const f = planFind(modules, it.videoId, it.moduleId);
      if (!f) continue;
      items.push({ videoId: it.videoId, moduleId: f.module.id, moduleTitle: f.module.title || '', lesson: f.lesson, done: planDone(progress, it.videoId) });
    }
    const done = items.filter((x) => x.done).length;
    return { day: p.day, items, done, total: items.length, complete: items.length > 0 && done === items.length, skipped: p.skipped, full: p.items.length >= PLAN_MAX };
  }

  // Sugestões para montar o plano: o que ficou por fazer no último plano (até 7 dias) e, para cada
  // módulo ativo, a aula em que você parou ou a próxima não concluída (módulos mexidos por último primeiro).
  // Módulos em foco (`focus`: ids) vêm antes dos outros.
  function planSuggestions(modules, progress, raw, now = Date.now(), limit = PLAN_SUGGEST, focus = []) {
    const list = (Array.isArray(modules) ? modules : []).filter((m) => m && !m.archived && Array.isArray(m.lessons));
    const prog = progress || {};
    const out = [];
    const push = (m, l, from) => {
      if (!l || !l.videoId || planDone(prog, l.videoId) || out.some((x) => x.videoId === l.videoId)) return;
      out.push({ videoId: l.videoId, moduleId: m.id, moduleTitle: m.title || '', lesson: l, from });
    };

    const prev = cleanPlan(raw);
    const today = todayKey(new Date(now));
    if (prev.day && prev.day < today) {
      const [y, mo, d] = prev.day.split('-').map(Number);
      const age = daysBetween(new Date(y, mo - 1, d).getTime(), now);
      if (age >= 1 && age <= PLAN_CARRY_DAYS) {
        const from = age === 1 ? 'Ficou do plano de ontem' : `Ficou do plano de ${d}/${mo}`;
        for (const it of prev.items) {
          const f = planFind(list, it.videoId, it.moduleId);
          if (f) push(f.module, f.lesson, from);
        }
      }
    }

    const place = (m) => {
      const i = (focus || []).indexOf(m.id);
      return i < 0 ? FOCUS_MAX : i;
    };
    const ranked = list.map((m, i) => ({ m, i, next: moduleNext(m, prog), lastAt: moduleLast(m, prog).at }))
      .sort((a, b) => place(a.m) - place(b.m) || b.lastAt - a.lastAt || a.i - b.i);
    for (const r of ranked) {
      if (out.length >= limit) break;
      if (r.next) push(r.m, r.next.l, r.next.label);
    }
    return out.slice(0, limit);
  }

  // Última aula mexida do módulo: { i, at } (i = -1 quando ainda não começou).
  function moduleLast(m, progress) {
    let i = -1;
    let at = 0;
    ((m && m.lessons) || []).forEach((l, j) => {
      const pr = l && progress && progress[l.videoId];
      if (pr && pr.at && pr.at > at) {
        at = pr.at;
        i = j;
      }
    });
    return { i, at };
  }

  // A aula para seguir no módulo: a que você parou no meio ou a próxima por fazer depois dela
  // (dá a volta até o começo). { l, i, p, label } ou null quando está tudo concluído.
  function moduleNext(m, progress) {
    const ls = (m && Array.isArray(m.lessons)) ? m.lessons : [];
    const prog = progress || {};
    const last = moduleLast(m, prog).i;
    for (let k = 0; k < ls.length; k++) {
      const i = (Math.max(0, last) + k) % ls.length;
      const l = ls[i];
      if (!l || !l.videoId || planDone(prog, l.videoId)) continue;
      const p = prog[l.videoId] || null;
      const label = last < 0 ? 'Começar o módulo' : p && p.t > 5 ? 'Continuar de onde parou' : 'Próxima aula do módulo';
      return { l, i, p, label };
    }
    return null;
  }

  function planCountText(view) {
    if (!view || !view.total) return '';
    return `${view.done} de ${view.total} ${view.total === 1 ? 'aula feita' : 'aulas feitas'}`;
  }

  async function getPlan() {
    const { plan } = await store.get('plan');
    return cleanPlan(plan);
  }

  // Lê e grava o plano com a trava entre abas; fn recebe o plano guardado e devolve o novo.
  function updatePlan(fn) {
    return withLock('ytk-data', async (guard) => {
      const { plan } = await store.get('plan');
      const res = fn(cleanPlan(plan));
      const next = res && res.plan ? res.plan : res;
      guard();
      await store.set({ plan: next });
      return res;
    });
  }

  // ---------- motivação: foco atual, motivo e conquistas ----------
  // Chave "motiva": { focus: [ids de módulo, até 3], focusSkip: quando disse "Agora não" ao convite,
  //   why: { [módulo]: motivo }, done: [módulos concluídos já comemorados], wins: { [conquista]: { at, on } } }.
  // done e wins são null até a primeira vez que esta versão roda: o que já estava feito entra como visto,
  // sem comemorar tudo de uma vez. wins[..].at = quando a extensão viu a conquista (0 = já existia antes).
  const FOCUS_MAX = 3;
  const WHY_MAX = 140;
  const DONE_MIN_LESSONS = 3; // módulo de 1 ou 2 aulas não ganha comemoração nem conta para as conquistas

  function cleanMotiva(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const ids = (x) => [...new Set((Array.isArray(x) ? x : []).filter((v) => typeof v === 'string' && v))];
    const why = {};
    for (const [k, v] of Object.entries(r.why && typeof r.why === 'object' ? r.why : {})) {
      const t = cleanWhy(v);
      if (t) why[k] = t;
    }
    let wins = null;
    if (r.wins && typeof r.wins === 'object' && !Array.isArray(r.wins)) {
      wins = {};
      for (const [k, v] of Object.entries(r.wins)) {
        if (v && typeof v === 'object') wins[k] = { at: Number(v.at) || 0, on: /^\d{4}-\d{2}-\d{2}$/.test(v.on) ? v.on : '' };
      }
    }
    return {
      focus: ids(r.focus).slice(0, FOCUS_MAX),
      focusSkip: Number(r.focusSkip) || 0,
      why,
      done: Array.isArray(r.done) ? ids(r.done) : null,
      wins
    };
  }

  function cleanWhy(text) {
    return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, WHY_MAX) : '';
  }

  // Módulos em foco que ainda valem (some o que foi excluído ou arquivado), na ordem escolhida.
  function focusModules(motiva, modules) {
    return cleanMotiva(motiva).focus
      .map((id) => (modules || []).find((m) => m && m.id === id && !m.archived))
      .filter(Boolean);
  }

  function setFocusModules(motiva, ids) {
    const m = cleanMotiva(motiva);
    return { ...m, focus: cleanMotiva({ focus: ids }).focus };
  }

  function setModuleWhy(motiva, moduleId, text) {
    const m = cleanMotiva(motiva);
    const why = { ...m.why };
    const t = cleanWhy(text);
    if (t) why[moduleId] = t;
    else delete why[moduleId];
    return { ...m, why };
  }

  // Sugestões para o foco: o que você já começou e não terminou, o mais recente primeiro.
  function focusSuggestions(modules, progress, limit = FOCUS_MAX) {
    return (modules || [])
      .filter((m) => m && !m.archived && Array.isArray(m.lessons) && m.lessons.length)
      .map((m) => ({ m, at: moduleLast(m, progress).at, left: moduleLeft(m, progress) }))
      .filter((x) => x.at > 0 && x.left.left > 0)
      .sort((a, b) => b.at - a.at)
      .slice(0, limit);
  }

  // Quanto do módulo já foi e quanto falta. `seconds` desconta o que você já viu da aula começada;
  // é 0 quando nenhuma aula por fazer tem duração, e `exact` diz se todas têm.
  function moduleLeft(m, progress) {
    const lessons = ((m && m.lessons) || []).filter((l) => l && l.videoId);
    const prog = progress || {};
    let done = 0;
    let seconds = 0;
    let known = 0;
    for (const l of lessons) {
      const p = prog[l.videoId];
      if (p && p.done) {
        done++;
        continue;
      }
      const d = lessonLength(l, prog);
      if (!d) continue;
      known++;
      seconds += Math.max(0, d - (p && p.t > 0 ? Math.min(p.t, d) : 0));
    }
    const total = lessons.length;
    const left = total - done;
    return { done, total, left, seconds, exact: known === left, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  // "Faltam 7 aulas, 2 h 10 min" (sem o tempo quando alguma aula não tem duração conhecida).
  function moduleLeftText(info) {
    if (!info || !info.total) return '';
    if (!info.left) return 'Todas as aulas concluídas';
    const n = info.left === 1 ? 'Falta 1 aula' : `Faltam ${info.left} aulas`;
    return info.exact && info.seconds >= 60 ? `${n}, ${formatDuration(info.seconds)} de vídeo` : n;
  }

  function leftTimeText(seconds) {
    const t = formatDuration(seconds);
    return (t === '1 min' ? 'falta ' : 'faltam ') + t;
  }

  // Duração da próxima aula: "18 min", ou "faltam 6 min" se você parou no meio.
  function lessonTimeText(l, p) {
    const d = lessonLength(l, l ? { [l.videoId]: p } : {});
    if (!d) return '';
    const left = p && !p.done && p.t > 5 ? Math.max(0, d - p.t) : 0;
    if (left) return left < 60 ? 'falta menos de 1 min' : leftTimeText(left);
    return d < 60 ? 'menos de 1 min' : formatDuration(d);
  }

  // Dia parado: nada hoje nem ontem. É quando o motivo ajuda a recomeçar.
  function quietDay(days, now = Date.now()) {
    const d = startOfDay(now);
    const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    const has = (x) => (Number((days || {})[todayKey(x)]) || 0) >= 60;
    return !has(d) && !has(y);
  }

  // Linha do topo: o que já foi estudado nesta semana (de segunda até hoje).
  function weekSoFarText(days, now = Date.now()) {
    let seconds = 0;
    let n = 0;
    for (const key of weekBounds(now, 0).days) {
      const s = Number((days || {})[key]) || 0;
      seconds += s;
      if (s >= 60) n++;
    }
    if (n) return `Nesta semana: ${formatDuration(seconds)} de estudo em ${n} ${n === 1 ? 'dia' : 'dias'}.`;
    return 'Uma aula já é um bom começo.';
  }

  // ---------- módulos concluídos ----------
  function completeModules(modules, progress) {
    const out = [];
    for (const m of modules || []) {
      const ls = ((m && m.lessons) || []).filter((l) => l && l.videoId);
      if (ls.length < DONE_MIN_LESSONS) continue;
      const ps = ls.map((l) => (progress || {})[l.videoId]);
      if (!ps.every((p) => p && p.done)) continue;
      out.push({ m, at: Math.max(0, ...ps.map((p) => Number(p.doneAt) || 0)) });
    }
    return out;
  }

  // Módulo concluído que ainda não foi comemorado (só o mais recente; null se não há).
  function moduleToCelebrate(modules, progress, motiva) {
    const seen = cleanMotiva(motiva).done;
    if (!seen) return null;
    const list = completeModules(modules, progress).filter((x) => !x.m.archived && !seen.includes(x.m.id));
    return list.sort((a, b) => b.at - a.at)[0] || null;
  }

  function markCelebrated(motiva, ids) {
    const m = cleanMotiva(motiva);
    return { ...m, done: [...new Set([...(m.done || []), ...ids])] };
  }

  // O que ficou de um módulo concluído. Datas e tempo só entram quando são conhecidos para todas as aulas.
  function moduleStory(m, data) {
    const ls = ((m && m.lessons) || []).filter((l) => l && l.videoId);
    const prog = (data && data.progress) || {};
    const notes = (data && data.notes) || {};
    const lens = ls.map((l) => lessonLength(l, prog));
    const at = ls.map((l) => Number((prog[l.videoId] || {}).doneAt) || 0);
    const dated = at.length > 0 && at.every((x) => x > 0);
    return {
      lessons: ls.length,
      seconds: lens.every((x) => x > 0) ? lens.reduce((a, b) => a + b, 0) : 0,
      notes: ls.reduce((a, l) => a + ((notes[l.videoId] && notes[l.videoId].items) || []).length, 0),
      from: dated ? Math.min(...at) : 0,
      to: dated ? Math.max(...at) : 0
    };
  }

  function moduleStoryText(s) {
    if (!s) return '';
    const parts = [s.lessons === 1 ? '1 aula' : `${s.lessons} aulas`];
    if (s.seconds >= 60) parts.push(`${formatDuration(s.seconds)} de vídeo`);
    if (s.notes) parts.push(s.notes === 1 ? '1 anotação sua' : `${s.notes} anotações suas`);
    const days = s.from ? daysBetween(s.from, s.to) + 1 : 0;
    if (days > 1) parts.push(`em ${days} dias`);
    return parts.join(' · ');
  }

  // ---------- conquistas ----------
  // Calculadas dos dados que já existem (progresso, anotações, revisões e tempo por dia).
  // Datas: só quando os dados dizem com certeza; progresso antigo sem data de conclusão deixa sem data.
  const RETURN_DAYS = 7;
  const WIN_FRESH_MS = 2 * DAY_MS;

  function achievements(data, now = Date.now()) {
    const d = data || {};
    const prog = d.progress || {};
    const dayOf = (ms) => (ms > 0 ? todayKey(new Date(ms)) : '');
    const out = [];
    const add = (id, mark, title, desc, frac, on, left) => {
      const earned = frac >= 1;
      out.push({ id, mark, title, desc, earned, on: earned ? on || '' : '', frac: earned ? 1 : Math.max(0, frac), left: earned ? '' : left });
    };

    const doneList = Object.values(prog).filter((p) => p && p.done);
    const firstDone = doneList.length && doneList.every((p) => p.doneAt > 0) ? Math.min(...doneList.map((p) => p.doneAt)) : 0;
    add('aula-1', 'check', 'Primeira aula', 'Concluir uma aula até o fim.', doneList.length ? 1 : 0, dayOf(firstDone), 'conclua uma aula');

    const noteAts = [];
    for (const n of Object.values(d.notes || {})) for (const it of (n && n.items) || []) if (it && String(it.text || '').trim()) noteAts.push(Number(it.at) || 0);
    add('nota-1', 'edit', 'Primeira anotação', 'Escrever o que você entendeu, com o minuto do vídeo.', noteAts.length ? 1 : 0,
      noteAts.every((x) => x > 0) ? dayOf(Math.min(...noteAts)) : '', 'escreva uma anotação');

    const reviewed = Object.values(d.reviews || {}).filter((r) => r && r.stage > 0);
    add('revisao-1', 'today', 'Primeira revisão', 'Voltar a uma anotação dias depois de escrever.', reviewed.length ? 1 : 0, '', 'revise uma anotação na aba Revisar');

    // partes de um módulo: vale o módulo que está mais longe
    const mods = (d.modules || []).map((m) => {
      const ls = ((m && m.lessons) || []).filter((l) => l && l.videoId);
      const done = ls.map((l) => prog[l.videoId]).filter((p) => p && p.done);
      return { m, total: ls.length, done: done.length, ats: done.map((p) => Number(p.doneAt) || 0).sort((a, b) => a - b) };
    }).filter((x) => x.total >= DONE_MIN_LESSONS);
    for (const [pct, title, desc] of [
      [25, 'Um quarto de um módulo', 'Concluir 25% das aulas de um módulo.'],
      [50, 'Metade de um módulo', 'Concluir metade das aulas de um módulo.'],
      [75, 'Reta final', 'Concluir 75% das aulas de um módulo.'],
      [100, 'Módulo completo', 'Concluir todas as aulas de um módulo.']
    ]) {
      const need = (x) => Math.ceil((x.total * pct) / 100);
      const got = mods.filter((x) => x.done >= need(x));
      const best = mods.filter((x) => !x.m.archived).sort((a, b) => b.done / need(b) - a.done / need(a))[0];
      // a data é a da aula que completou a parte; sem data em alguma aula, não dá para saber
      const dates = got.map((x) => (x.ats[0] > 0 ? x.ats[need(x) - 1] : 0));
      const on = dates.length && dates.every((x) => x > 0) ? dayOf(Math.min(...dates)) : '';
      const n = best ? need(best) - best.done : 0;
      add('modulo-' + pct, pct + '%', title, desc, got.length ? 1 : best ? best.done / need(best) : 0, on,
        best ? `${n === 1 ? 'falta 1 aula' : `faltam ${n} aulas`} em ${best.m.title}` : 'comece um módulo');
    }

    const days = Object.entries((d.stats && d.stats.days) || {})
      .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number(v) > 0 && k <= todayKey(new Date(now)))
      .sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const total = days.reduce((a, [, v]) => a + Number(v), 0);
    for (const h of [1, 5, 10, 25]) {
      let sum = 0;
      let on = '';
      for (const [k, v] of days) {
        sum += Number(v);
        if (sum >= h * 3600) {
          on = k;
          break;
        }
      }
      add('horas-' + h, h + ' h', h === 1 ? '1 hora de estudo' : `${h} horas de estudo`, 'Somando todo o tempo de aula.', total / (h * 3600), on,
        leftTimeText(Math.max(60, h * 3600 - total)));
    }

    // voltar depois de uma pausa: a volta mais recente
    let back = '';
    let gap = 0;
    const active = days.filter(([, v]) => Number(v) >= 60).map(([k]) => k);
    const at = (k) => {
      const [y, m, x] = k.split('-').map(Number);
      return new Date(y, m - 1, x).getTime();
    };
    for (let i = 1; i < active.length; i++) {
      const n = daysBetween(at(active[i - 1]), at(active[i])) - 1;
      if (n >= RETURN_DAYS) {
        back = active[i];
        gap = n;
      }
    }
    add('volta', 'back', 'De volta aos estudos', back ? `Você retomou depois de ${gap} dias de pausa.` : 'Retomar depois de uma semana ou mais de pausa.', back ? 1 : 0, back, 'fica guardada para quando você precisar');
    return out;
  }

  // Atualiza o registro das conquistas vistas. Na primeira vez tudo entra como antigo (at: 0).
  // Uma conquista registrada fica, mesmo que o módulo cresça ou saia; só sai se os dados deixarem de
  // confirmá-la em menos de um dia (aula marcada sem querer).
  function winsSync(list, stored, now = Date.now()) {
    const first = !stored;
    const wins = {};
    const earned = new Map((list || []).filter((x) => x.earned).map((x) => [x.id, x]));
    let changed = first;
    for (const [id, w] of Object.entries(stored || {})) {
      if (!earned.has(id) && w.at && now - w.at < DAY_MS) changed = true;
      else wins[id] = w;
    }
    for (const [id, x] of earned) {
      if (wins[id]) continue;
      wins[id] = { at: first ? 0 : now, on: x.on || (first ? '' : todayKey(new Date(now))) };
      changed = true;
    }
    return { wins, changed };
  }

  // O que o painel mostra: a lista, quantas já vieram, a mais nova (até 2 dias) e a mais perto.
  function achievementsView(data, wins, now = Date.now()) {
    const seen = wins || {};
    const items = achievements(data, now).map((x) => {
      const w = seen[x.id];
      if (!x.earned && !w) return x;
      return { ...x, earned: true, frac: 1, left: '', on: x.on || (w && w.on) || '' };
    });
    const fresh = items.filter((x) => x.earned && seen[x.id] && seen[x.id].at && now - seen[x.id].at < WIN_FRESH_MS)
      // vindas juntas (a última aula de um módulo traz várias), vale a maior: a que está mais adiante na lista
      .reduce((a, x) => (!a || seen[x.id].at >= seen[a.id].at ? x : a), null);
    const next = items.filter((x) => !x.earned && x.id !== 'volta')
      .reduce((a, x) => (!a || x.frac > a.frac ? x : a), null);
    return { items, earned: items.filter((x) => x.earned).length, total: items.length, fresh, next };
  }

  function winDateText(on, now = Date.now()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on || '')) return '';
    const [y, m, d] = on.split('-').map(Number);
    const n = daysBetween(new Date(y, m - 1, d).getTime(), now);
    if (n === 0) return 'hoje';
    if (n === 1) return 'ontem';
    return forecastDateText(new Date(y, m - 1, d).getTime(), now).replace('.', '');
  }

  // Primeira vez desta versão (ou backup antigo restaurado): registra como visto o que já estava feito.
  // Depois, só acrescenta as conquistas novas. Devolve { motiva, changed }.
  function motivaSync(raw, data, now = Date.now()) {
    const m = cleanMotiva(raw);
    const w = winsSync(achievements(data, now), m.wins, now);
    const done = m.done || completeModules(data && data.modules, data && data.progress).map((x) => x.m.id);
    return { motiva: { ...m, wins: w.wins, done }, changed: w.changed || !m.done };
  }

  async function getMotiva() {
    const { motiva } = await store.get('motiva');
    return cleanMotiva(motiva);
  }

  // Lê e grava com a trava entre abas; fn recebe o estado atual e devolve o novo (ou null para não gravar).
  function updateMotiva(fn) {
    return withLock('ytk-motiva', async (guard) => {
      const cur = await getMotiva();
      const next = fn(cur);
      if (!next) return cur;
      guard();
      await store.set({ motiva: next });
      return cleanMotiva(next);
    });
  }

  // ---------- um aviso por vez ----------
  // Do que vence primeiro ao que pode esperar: módulo concluído e marco (do dia), resumo da semana
  // (até quarta), backup e, por fim, os convites. Só o primeiro aparece.
  const NOTICE_ORDER = ['modulo', 'marco', 'semana', 'backup', 'foco', 'plano'];

  // due: { tipo: chave do aviso ou '' }. quiet: chaves que já esperavam quando você fechou um aviso
  // nesta visita; elas voltam na próxima vez que o painel abrir, em vez de pular uma atrás da outra.
  function pickNotice(due, quiet = []) {
    return NOTICE_ORDER.find((k) => due && due[k] && !quiet.includes(k + ':' + due[k])) || '';
  }

  function noticeKeys(due) {
    return NOTICE_ORDER.filter((k) => due && due[k]).map((k) => k + ':' + due[k]);
  }

  // ---------- busca geral ----------
  // Sem diferença de acentos nem de maiúsculas.
  function foldText(text) {
    return String(text == null ? '' : text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  // Índice de módulos e aulas; monta uma vez e serve para todas as letras digitadas.
  function buildSearchIndex(modules) {
    const out = { modules: [], lessons: [] };
    const seen = new Set();
    // os arquivados entram por último
    for (const m of [...(modules || [])].sort((a, b) => (a && a.archived ? 1 : 0) - (b && b.archived ? 1 : 0))) {
      if (!m || !m.id) continue;
      out.modules.push({ m, text: foldText(m.title) });
      (m.lessons || []).forEach((l, i) => {
        if (!l || !l.videoId || seen.has(l.videoId)) return;
        seen.add(l.videoId);
        out.lessons.push({ m, l, i, text: foldText((l.title || '') + ' ' + (l.titlePt || '')) });
      });
    }
    return out;
  }

  // Todas as palavras precisam aparecer. Primeiro o que começa com a busca, depois começo de palavra.
  function searchLibrary(index, query, limits = {}) {
    const q = foldText(query).trim().replace(/\s+/g, ' ');
    const maxM = limits.modules || 4;
    const maxL = limits.lessons || 8;
    if (!q || !index) return { modules: [], lessons: [], totalModules: 0, totalLessons: 0 };
    const words = q.split(' ');
    const rank = (text) => (text.startsWith(q) ? 0 : (' ' + text).replace(/[^a-z0-9]+/g, ' ').includes(' ' + q) ? 1 : 2);
    const find = (list) => list.filter((x) => words.every((w) => x.text.includes(w)))
      .map((x, i) => ({ x, i, r: rank(x.text) + (x.m.archived ? 3 : 0) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map((y) => y.x);
    const ms = find(index.modules);
    const ls = find(index.lessons);
    return { modules: ms.slice(0, maxM), lessons: ls.slice(0, maxL), totalModules: ms.length, totalLessons: ls.length };
  }

  // A tecla "/" abre a busca só no painel, fora de campos de texto. ev: { key, ctrlKey, altKey, metaKey,
  // altGraph, isComposing, editable }; ctx: { panel: o painel está na tela, busy: há uma janela aberta }.
  function searchKey(ev, ctx) {
    if (!ev || !ctx || !ctx.panel || ctx.busy || ev.key !== '/') return false;
    if (ev.isComposing || ev.editable || ev.metaKey) return false;
    return !!ev.altGraph || !(ev.ctrlKey || ev.altKey); // em alguns teclados a barra sai com AltGr
  }

  return {
    DEFAULT_SETTINGS,
    SETTINGS_META,
    SETTINGS_GROUPS,
    settingsGroups,
    getSettings,
    setSettings,
    getModules,
    saveModules,
    getProgress,
    setProgress,
    readProgress,
    getNotes,
    setNotes,
    updateNotes,
    addNote,
    editNote,
    removeNote,
    undoRemoveNote,
    getAll,
    addStudySeconds,
    uid,
    todayKey,
    streak,
    formatTime,
    formatDuration,
    parseVideoId,
    parsePlaylistId,
    normalizeChannelUrl,
    parseLessonsText,
    lessonsToText,
    editorLinks,
    editorDuration,
    editorLesson,
    mergeEditorModule,
    thumb,
    trackOf,
    lessonChannel,
    moduleChannels,
    moduleChannelsText,
    moduleCardSub,
    avatarText,
    groupModulesByTrack,
    listTracks,
    moveModule,
    mergeModules,
    getView,
    setView,
    hashString,
    packModuleHash,
    syncPackModules,
    isOurApp,
    safeAvatar,
    devReloadDecision,
    buildBackup,
    backupFileName,
    hasUserData,
    backupStatus,
    backupAgoText,
    getBackupInfo,
    markBackupDone,
    snoozeBackup,
    makeBackup,
    DOWNLOAD_STATE_MSG,
    downloadState,
    autoBackupPlace,
    BACKUP_EVERY_DAYS,
    AUTO_BACKUP_MSG,
    AUTO_KEY_RE,
    backupSummary,
    autoBackupHash,
    autoBackupDue,
    autoBackupPlan,
    saveAutoBackup,
    backupWhenText,
    backupLine,
    autoBackupHelp,
    parseBackup,
    parseModules,
    serveLock,
    replaceData,
    getUndo,
    undoReplace,
    undoText,
    wipeData,
    REVIEW_DAYS,
    noteKey,
    daysBetween,
    dueReviews,
    nextReviewIn,
    reviewedStage,
    markReviewed,
    GOAL_OPTIONS,
    goalLabel,
    dayLevel,
    calendarWeeks,
    monthLabels,
    activitySummary,
    goalToday,
    goalStreak,
    STREAK_MILESTONES,
    streakInfo,
    streakNote,
    nextUndone,
    nextLesson,
    nextLessonMeta,
    TAB_STATE_MSG,
    PING_MSG,
    NOTE_MSG,
    offResume,
    lessonUrl,
    pickYouTubeTab,
    activityLine,
    streakMilestone,
    milestoneText,
    weekBounds,
    weekSummary,
    weekSummaryDue,
    weekCompareText,
    SPRINT_MINUTES,
    cleanSprint,
    sprintStart,
    sprintStatus,
    sprintAdd,
    sprintRelease,
    sprintExpiresAt,
    sprintEnd,
    sprintLeftText,
    sprintDoneText,
    getSprint,
    updateSprint,
    addSprintSeconds,
    releaseSprint,
    TAB_ID_MSG,
    tabOwnerId,
    resolveTabId,
    channelKey,
    channelIdFromUrl,
    extractChannelId,
    parseChannelFeed,
    cleanNews,
    newsChannels,
    newsDue,
    newsMerge,
    newsApply,
    newsVisible,
    newsDismiss,
    newsAgoText,
    addVideoLesson,
    updateModules,
    quickAddGroups,
    playlistPage,
    quickModule,
    quickAddLesson,
    undoQuickAdd,
    getNews,
    updateNews,
    FOCUS_OPTIONS,
    studyDock,
    focusLabel,
    focusState,
    focusAdd,
    focusDue,
    focusSnooze,
    focusMute,
    focusMessage,
    addFocusSeconds,
    updateFocus,
    cleanCaption,
    captionFromLines,
    pushCaption,
    pickCaption,
    insertCaption,
    SHORTCUTS,
    shortcutAction,
    SPEED_OPTIONS,
    normalizeSpeed,
    cleanSpeeds,
    speedLabel,
    withModuleSpeed,
    speedStep,
    speedStart,
    getSpeeds,
    saveModuleSpeed,
    FORECAST_WINDOW_DAYS,
    moduleForecast,
    forecastSpanText,
    forecastDateText,
    forecastShort,
    forecastText,
    PLAN_MAX,
    cleanPlan,
    planToday,
    planAdd,
    planRemove,
    planSet,
    planSkip,
    planView,
    planSuggestions,
    planCountText,
    getPlan,
    updatePlan,
    withLock,
    needsWelcome,
    changeModules,
    undoModules,
    packMode,
    packCatalog,
    addPackTracks,
    FOCUS_MAX,
    WHY_MAX,
    cleanMotiva,
    cleanWhy,
    focusModules,
    setFocusModules,
    setModuleWhy,
    focusSuggestions,
    moduleNext,
    moduleLeft,
    moduleLeftText,
    lessonTimeText,
    quietDay,
    weekSoFarText,
    completeModules,
    moduleToCelebrate,
    markCelebrated,
    moduleStory,
    moduleStoryText,
    achievements,
    winsSync,
    achievementsView,
    winDateText,
    motivaSync,
    getMotiva,
    updateMotiva,
    NOTICE_ORDER,
    pickNotice,
    noticeKeys,
    foldText,
    buildSearchIndex,
    searchLibrary,
    searchKey
  };
})();

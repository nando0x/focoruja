// Dados de exemplo: só grava se o storage de teste estiver vazio. ?seed=pack usa todos os módulos de exemplo, ?reset=1 limpa,
// ?backup=old|never simula o lembrete de backup, ?notes=1 cria anotações antigas, ?days=1 cria histórico de estudo,
// ?pace=1 cria ritmo de aulas concluídas (previsão de término), ?novo=1 não grava nada (instalação nova).
(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('reset')) window.__mockReset();
  // ?backup=old: último backup há 10 dias. ?backup=never: nenhum backup, contando há 10 dias.
  const DAY = 86400000;
  if (q.get('backup') === 'old') localStorage.setItem('ytk-mock:backupInfo', JSON.stringify({ since: Date.now() - 20 * DAY, lastAt: Date.now() - 10 * DAY }));
  if (q.get('backup') === 'never') localStorage.setItem('ytk-mock:backupInfo', JSON.stringify({ since: Date.now() - 10 * DAY }));
  if (q.get('novo')) return;
  if (localStorage.getItem('ytk-mock:modules')) return;
  const req = new XMLHttpRequest();
  let files = ['/tests/harness/pacotes/exemplo.json'];
  if (q.get('seed') === 'pack') {
    req.open('GET', '/tests/harness/pacotes/index.json', false);
    req.send();
    files = JSON.parse(req.responseText).packs.map((f) => '/tests/harness/pacotes/' + f);
  }
  let modules = [];
  for (const f of files) {
    req.open('GET', f, false);
    req.send();
    modules = modules.concat(JSON.parse(req.responseText).modules);
  }
  if (q.get('notrack')) modules.forEach((m) => delete m.track);
  localStorage.setItem('ytk-mock:modules', JSON.stringify(modules));
  const v = modules[0].lessons;
  localStorage.setItem('ytk-mock:p:' + v[0].videoId, JSON.stringify({ t: 600, d: v[0].d, done: true, at: Date.now() - 5000 }));
  localStorage.setItem('ytk-mock:p:' + v[1].videoId, JSON.stringify({ t: 300, d: v[1].d, done: false, at: Date.now() }));
  // ?pace=1: 1º módulo com 5 aulas em 10 dias, 2º parado há 40 dias, 3º com só 1 aula recente.
  if (q.get('pace')) {
    const put = (l, daysAgo) => localStorage.setItem('ytk-mock:p:' + l.videoId,
      JSON.stringify({ t: l.d || 0, d: l.d || 0, done: true, doneAt: Date.now() - daysAgo * DAY }));
    [9, 7, 4, 2, 0].forEach((d, i) => put(v[i], d));
    if (modules[1]) { put(modules[1].lessons[0], 45); put(modules[1].lessons[1], 40); }
    if (modules[2]) put(modules[2].lessons[0], 1);
  }
  // ?days=1: histórico de estudo de ~9 meses (padrão fixo, sem aleatório), com 20 min hoje.
  if (q.get('days')) {
    const days = {};
    const pad = (n) => String(n).padStart(2, '0');
    const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date();
    for (let i = 1; i < 270; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const v = (i * 37) % 11;
      if (v > 2) days[keyOf(d)] = v * 6 * 60; // de 18 a 60 min
    }
    for (let i = 1; i <= 4; i++) days[keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i))] = 35 * 60;
    days[keyOf(now)] = 20 * 60;
    localStorage.setItem('ytk-mock:stats', JSON.stringify({ days }));
  }
  // ?notes=1: anotações escritas há 0, 1, 8, 12 e 40 dias (para a aba Revisar).
  if (q.get('notes')) {
    const DAY = 86400000;
    const at = (d) => Date.now() - d * DAY;
    const mk = (id, t, text, d) => ({ id, t, text, at: at(d) });
    localStorage.setItem('ytk-mock:n:' + v[0].videoId, JSON.stringify({ title: v[0].title, items: [
      mk('n1', 65, 'Recordar ativamente é melhor do que reler.', 1),
      mk('n2', 190, 'Mapa mental: ligar ideias novas às que eu já sei.', 8),
      mk('n3', 400, 'Anotação de hoje, ainda não revisa.', 0)
    ] }));
    localStorage.setItem('ytk-mock:n:' + v[1].videoId, JSON.stringify({ title: v[1].title, items: [
      mk('n4', 30, 'Estudar em blocos curtos e espaçados.', 12),
      mk('n5', 95, 'Testar a si mesmo antes de se sentir pronto.', 40)
    ] }));
  }
})();

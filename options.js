// Página de opções: a mesma tela da aba Ajustes do painel (src/settings-ui.js), com o total do que está salvo,
// um índice das seções e o "Sobre".
(() => {
  const $ = (id) => document.getElementById(id);
  const n = (value, one, many) => `${value.toLocaleString('pt-BR')} ${value === 1 ? one : many}`;

  $('brand').append(YTKCORUJA.brand(30));
  $('owl').append(YTKCORUJA.owl('foco', 56));
  $('version').textContent = chrome.runtime.getManifest().version;

  async function drawStats() {
    const s = YTK.backupSummary(await chrome.storage.local.get(null));
    $('stats').textContent = s.modules || s.done || s.notes
      ? [
          n(s.modules, 'módulo', 'módulos'),
          n(s.lessons, 'aula', 'aulas'),
          n(s.done, 'aula concluída', 'aulas concluídas'), // conta também as de módulos que você excluiu
          n(s.notes, 'anotação', 'anotações')
        ].join(' · ')
      : 'Nada salvo ainda. Seus módulos aparecem aqui quando você criar o primeiro.';
  }

  async function draw() {
    drawStats();
    // os ajustes e a linha do backup se atualizam sozinhos; aqui só falta o total
    $('settings').replaceChildren(YTKSET.render(await YTK.getSettings(), { onChange: () => YTKSET.say('Ajuste salvo'), onData: drawStats }));
    drawIndex();
  }

  // Índice: marca a seção que está no topo da tela.
  function drawIndex() {
    const groups = [...document.querySelectorAll('.ytk-set-group')];
    const links = groups.map((g) => YTKUI.h('a', { href: '#' + g.id }, g.querySelector('h2').textContent));
    $('index').replaceChildren(...links);
    const mark = () => {
      const end = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const at = end ? groups.length - 1 : Math.max(0, groups.findLastIndex((g) => g.getBoundingClientRect().top < 140));
      links.forEach((a, i) => (i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    };
    links.forEach((a, i) => a.addEventListener('click', () => { if (groups[i].tagName === 'DETAILS') groups[i].open = true; }));
    addEventListener('scroll', mark, { passive: true });
    mark();
  }

  // Estudou, anotou ou mexeu nos módulos com esta página aberta: o total acompanha.
  let timer = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    clearTimeout(timer);
    timer = setTimeout(drawStats, 400);
  });

  draw();
})();

// Tema do ícone (popup) e das opções: segue o claro/escuro do sistema com o mesmo html[dark] que o YouTube usa,
// para as cores --ytk-* do painel valerem aqui também. Roda no <head>, antes de a página aparecer.
(() => {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => document.documentElement.toggleAttribute('dark', dark.matches);
  apply();
  dark.addEventListener('change', apply);
})();

# Focoruja: guia de desenvolvimento

Quem está chegando agora começa pelo [CONTRIBUTING.md](CONTRIBUTING.md).

Extensão Manifest V3 para Brave e Chrome. Sem build, sem dependências: os arquivos da pasta são carregados direto em `brave://extensions` ou `chrome://extensions`.

## Regras de código
- O YouTube exige Trusted Types: **nunca** usar `innerHTML`, `outerHTML`, `insertAdjacentHTML` nem `eval`. Montar DOM com `h()` e `setKids()` de `src/ui.js` (não passar filho que pode ser `null` para `replaceChildren`/`append`: vira o texto "null"; `setKids` pula); SVG com `createElementNS`; estilo inline via `style` (vira `cssText`).
- `src/shared.js` expõe o global `YTK` (storage e utilitários puros). Lógica pura nova vai para lá, com teste em `tests/`.
- O YouTube é SPA: rotas mudam por `yt-navigate-finish`, `popstate` e checagem da URL a cada 500 ms. Na troca de vídeo a URL muda antes do `video.src`.
- Dados só em `chrome.storage.local`. Chaves: `settings`, `modules`, `stats`, `view`, `packState`, `backupInfo`, `undo` (cópia de 7 dias de antes de restaurar ou apagar), `dataGen` (muda quando os dados são trocados inteiros: quem leu antes não grava depois), `reviews`, `speeds`, `focus`, `news`, `sprint`, `plan`, `motiva`, `packChoice`, `p:<videoId>`, `n:<videoId>`. Módulo pode ter `track` e `archived`; aula adicionada por você tem `added` (continua no módulo quando o pacote pronto é atualizado); aula de módulo que junta vários canais tem `channel` com o nome do canal, e o módulo fica sem canal próprio. Mudou o formato? Manter compatível com dados antigos e com backups antigos.
- Scripts de conteúdo, na ordem: `src/ui.js` (global `YTKUI`: `h`, `setKids`, `icon`, `toast`…), `src/coruja.js` (global `YTKCORUJA`: a marca e o mascote), `src/yt.js` (global `YTKYT`: leitura de canal, playlist e títulos), `src/editor.js`, `src/quickadd.js`, `src/motiva.js`, `src/aba.js` (responde ao ícone), `src/settings-ui.js` (global `YTKSET`: Ajustes e backup, também nas opções e no ícone), `src/notas.js` (global `YTKNOTES`), `src/biblioteca.js` (global `YTKLIB`: menu, seleção e desfazer dos módulos) e `src/content.js`. Antes deles, em `document_start`, entram `src/shared.js` e `src/early.js`. Script novo entra no `manifest.json` e em `tests/harness/*.html`; se o ícone ou as opções também usarem, em `popup.html` e `options.html`.
- Gravação que lê, muda e grava passa por `YTK.withLock` (ou `updateModules`, `updateNotes`, `updateMotiva`): `ytk-data`, `ytk-modules`, `ytk-notes`, `ytk-motiva`, nesta ordem quando precisar de mais de uma, chamando `guard()` logo antes de gravar. A página do YouTube e a extensão são origens diferentes, então a vez é pedida ao service worker por uma porta. Troca completa dos dados só por `replaceData`, `wipeData` e `undoReplace`.
- Ajuste novo: valor em `DEFAULT_SETTINGS` e uma linha em `SETTINGS_META` com `group` (sem grupo, cai em "Outros ajustes"). Painel, opções e ícone leem dali.
- **Nunca apagar** da pasta `popup.js`, `options.js`, `pages.css` nem `src/settings-ui.js`: carregada sem compactação, a extensão compara os arquivos da pasta a cada 30 segundos e se recarrega quando eles mudam. A versão instalada procura exatamente esses nomes, que não estão no manifest; se um faltar, a leitura falha e ela nunca mais se atualiza sozinha. Pelo mesmo motivo, arquivo novo em `EXTRA_FILES` (`src/background.js`) fica para sempre.
- **Não pôr `key` no manifest.** Sem ela, o ID da extensão sai do caminho da pasta, e os dados de quem já instalou estão presos a esse ID.
- Requisições só para o YouTube. Permissão ou requisição nova precisa entrar no [PRIVACY.md](PRIVACY.md).
- A extensão já teve outro nome. Backups e módulos daquela época continuam valendo: não tire a compatibilidade de `isOurApp`, em `src/shared.js`.
- Textos da interface em português do Brasil, com acentos. Tom de colega animado: frases curtas, sem bronca nem culpa.
- CSS dentro de `.ytk`, com as variáveis `--ytk-*` (claro e escuro via `html[dark]`).

## Antes de cada commit
```
npm test          # testes rápidos (node --test)
npm run check     # sintaxe de todos os .js, manifest e pacotes de módulos
```

## Testar a interface sem o YouTube
`python tests/harness/serve.py 8766` e abrir `http://127.0.0.1:8766/?seed=pack&reset=1`. Os módulos de exemplo são fictícios e ficam em `tests/harness/pacotes`; `?novo=1` mostra uma instalação nova. As outras opções estão no começo de `tests/harness/seed.js`.
A página imita a home do YouTube com `chrome.storage` simulado no localStorage; `/watch?v=ID` imita a página de um vídeo (só o player).
Ponta a ponta na página de teste (Chromium headless, auxiliares em `tests/e2e/lib.mjs`): `npm run e2e:velocidade`, `npm run e2e:atalhos`, `npm run e2e:legenda`, `npm run e2e:foco`, `npm run e2e:canais`, `npm run e2e:quickadd`, `npm run e2e:editor`, `npm run e2e:sprint`, `npm run e2e:sequencia`, `npm run e2e:semana`, `npm run e2e:estudo`, `npm run e2e:plano`, `npm run e2e:varios-canais`, `npm run e2e:painel`, `npm run e2e:biblioteca`, `npm run e2e:motiva`, `npm run e2e:aula-segura`, `npm run e2e:anotacoes` e `npm run e2e:popup`. Com a extensão de verdade: `npm run e2e` (recarga sozinha) e `npm run e2e:backup` (backup automático e atualização com a permissão de downloads). Precisam do Python 3 e do Chromium do Playwright; `CHROME_PATH` aponta para outro executável.

Não usar o navegador nem a conta de ninguém para testes: os dados de estudo da pessoa estão lá. No máximo 3 testes de ponta a ponta ao mesmo tempo: com mais, as esperas fixas estouram e eles falham à toa.

## Git e pastas
- Não desenvolva na pasta que você usa para estudar: a extensão se recarrega a cada arquivo salvo. Use outra pasta (um `git worktree` serve) e outro perfil do navegador.
- Um branch por assunto (`feat/...`, `fix/...`), a partir da `main`. Commits pequenos, em português, no padrão Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- Mudança que a pessoa percebe entra no `CHANGELOG.md`. Item concluído sai do `ROADMAP.md`.
- Notas da sua máquina ficam em um arquivo `.local.md`, que o git ignora.

## Publicar uma versão
1. Suba a versão no `manifest.json` e no `package.json`: *minor* para recurso novo, *patch* para correção.
2. Escreva a seção `## X.Y.Z (AAAA-MM-DD)` no `CHANGELOG.md`. Ela vira o texto da release.
3. Rode `npm run empacotar` e confira o `dist/focoruja-X.Y.Z.zip`. Arquivo novo na raiz só entra no zip se estiver na lista de `scripts/empacotar.mjs`.
4. Com tudo na `main`, crie e envie a tag `vX.Y.Z`. O GitHub confere a tag, testa, empacota e publica.

## Pacotes de módulos
As trilhas prontas ficam em `modulos/`, um `.json` por trilha, e só entram quando a pessoa escolhe. O formato e as regras estão em [modulos/LEIAME.md](modulos/LEIAME.md).

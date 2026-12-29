# Privacidade

O Focoruja guarda tudo no seu navegador. Não há conta, servidor do projeto, anúncio nem telemetria: quem mantém a extensão não recebe nada do que você faz nela.

## O que ele guarda

Em `chrome.storage.local`, no perfil do navegador:

- seus módulos: títulos, links, canais, trilhas e ordem das aulas
- o progresso de cada aula e o tempo de estudo por dia
- suas anotações e as datas de revisão
- o tempo do dia em vídeos fora dos módulos, usado pelo modo foco
- plano do dia, conquistas, velocidades, ajustes e avisos de vídeos novos
- depois de restaurar um backup ou apagar tudo, uma cópia dos dados anteriores por 7 dias, para desfazer

Rascunhos de anotação ficam no `sessionStorage` da aba do YouTube e somem quando ela fecha.

O painel é desenhado dentro da página do YouTube. Por isso, o código do próprio YouTube tem como ver o que está na tela, como em qualquer extensão que muda uma página. Isso vale também para o arquivo, quando você faz ou restaura um backup pelo painel. Pelo ícone ou pela página de opções da extensão, tudo acontece fora do YouTube.

## Onde vão os backups

Em arquivos `.json` na sua pasta Downloads. O automático grava em `Downloads/Focoruja`, até uma cópia por dia. Os arquivos **não são criptografados** e contêm as suas anotações, então cuidado ao compartilhar.

**Apagar meus dados**, nos Ajustes, limpa módulos, progresso e anotações. Remover a extensão apaga tudo o que ela guardou no navegador. Nos dois casos, os arquivos em Downloads continuam lá até você apagar.

## Permissões

| Permissão | Para quê |
|---|---|
| Acesso a `https://www.youtube.com/*` | Mostrar o painel, esconder distrações e acompanhar a aula. A extensão não roda em outros sites. |
| `storage` | Guardar módulos, progresso, anotações e ajustes. |
| `unlimitedStorage` | Não perder anotações por causa do limite padrão de espaço. |
| `alarms` | Conferir a cada 30 segundos se os arquivos da extensão mudaram, para ela se recarregar. Só quando foi carregada sem compactação. |
| `downloads` | Gravar os backups e conferir se o arquivo chegou ao disco. A extensão só consulta e tira do histórico o download que ela mesma criou. |
| `downloads.ui` | Esconder o aviso de downloads do navegador por cerca de 1 segundo, enquanto o backup automático é gravado. |

O ícone da extensão pergunta às abas abertas se são do YouTube, para reaproveitar uma delas. Só as do YouTube respondem. A extensão não tem permissão para ler o endereço das outras.

## Requisições de rede

Todas vão para o YouTube ou para os servidores de imagem do Google:

| Quando | O que é lido | Usa a sua sessão do YouTube? |
|---|---|---|
| Você adiciona um vídeo sem título | `/oembed`: o título do vídeo | Sim |
| Você importa uma playlist | `/playlist` e, nas longas, `/youtubei/v1/browse`: a lista de vídeos | Sim |
| Você usa o link de um canal ou importa uma playlist | A página do canal: nome, foto e, no caso do link, os vídeos | Sim |
| Aviso de vídeos novos, no máximo a cada 6 horas por canal | A página do canal, quando falta o id dele, e o feed público `/feeds/videos.xml` | Não |
| O painel aparece | Miniaturas em `i.ytimg.com` e fotos dos canais | Imagens comuns |

"Usa a sua sessão" quer dizer que o pedido leva os cookies do YouTube, como quando você abre a página. O YouTube vê esses acessos e os trata pela [política de privacidade do Google](https://policies.google.com/privacy). O aviso de vídeos novos pode ser desligado nos Ajustes.

As outras leituras no código são de arquivos da própria extensão.

A foto de um canal só é carregada dos servidores do YouTube e do Google. Um arquivo de módulos feito por outra pessoa não consegue apontar para outro site.

## Confira você mesmo

```
grep -rnE "fetch\(|XMLHttpRequest|sendBeacon|WebSocket" src popup.js options.js
```

Encontrou algo diferente do que está aqui? [Abra uma issue](https://github.com/nando0x/focoruja/issues/new/choose) ou, se for sério, siga o [SECURITY.md](SECURITY.md).

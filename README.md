<div align="center">

<img src="docs/img/banner.png" alt="Focoruja: estude pelo YouTube sem se perder no YouTube" width="100%">

<br><br>

**Uma extensão de navegador que põe as suas aulas no lugar do feed.**

[![Licença](https://img.shields.io/github/license/nando0x/focoruja?label=licen%C3%A7a&color=FFB31A&labelColor=1E2547)](LICENSE)
[![Versão](https://img.shields.io/github/v/release/nando0x/focoruja?label=vers%C3%A3o&color=FFB31A&labelColor=1E2547)](https://github.com/nando0x/focoruja/releases/latest)
[![CI](https://github.com/nando0x/focoruja/actions/workflows/ci.yml/badge.svg)](https://github.com/nando0x/focoruja/actions/workflows/ci.yml)

[Instalar](#instalar) · [Começar](#comece-em-1-minuto) · [Privacidade](#privacidade) · [Contribuir](#contribuir) · [English](README.en.md)

<br>

<img src="docs/img/painel.png" alt="Página inicial do YouTube com o painel do Focoruja: a aula de agora, a meta do dia e os módulos" width="880">

</div>

## Por que

O YouTube tem ótimas aulas. Também tem tudo o que faz você esquecer que abriu o site para estudar.

O Focoruja troca o feed da página inicial pelos seus módulos, lembra onde você parou e guarda as suas anotações no minuto certo do vídeo. Você continua no YouTube, com os mesmos vídeos.

Você escolhe trilhas prontas (programação, web, Git e GitHub, matemática e estatística) ou monta as suas, com os vídeos e playlists que quiser. Nenhuma entra sem você pedir.

## O que ele faz

**No painel**

- Mostra a aula de agora, a meta do dia e a sequência de estudo
- Junta vídeos e playlists em módulos, e módulos em trilhas
- Edita, arquiva e exclui um módulo ou vários de uma vez, com Desfazer
- Prevê quando você termina cada módulo, no seu ritmo
- Avisa quando os canais dos seus módulos publicam vídeo novo
- Esconde Shorts, comentários, recomendações e telas finais; cada item liga e desliga

**Na aula**

- Continua de onde você parou e lembra a velocidade de cada módulo
- Marca a aula como concluída e abre a próxima
- Limpa a página do vídeo, com o painel da aula ao lado
- Depois de um tempo em vídeos fora dos módulos, pausa e pergunta se você quer voltar

<p align="center"><img src="docs/img/aula.png" alt="Página de um vídeo com o painel da aula: lista de aulas, progresso e anotações" width="760"></p>

**Nas anotações**

- Guarda cada anotação no minuto do vídeo; clicar no tempo volta para lá
- Copia a frase da legenda que está na tela
- Traz cada anotação de volta em 1, 7 e 30 dias, para revisar
- Exporta tudo em Markdown

<p align="center"><img src="docs/img/anotacoes.png" alt="Aba Anotações, com busca e o minuto de cada anotação" width="760"></p>

**No ritmo**

- **Só 10 minutos**, para os dias sem vontade
- Uma folga a cada 7 dias não quebra a sequência
- Calendário do ano e 12 conquistas, todas ligadas a estudo de verdade

<p align="center"><img src="docs/img/conquistas.png" alt="Conquistas de estudo: aulas, módulos, horas, anotações e revisões" width="760"></p>

## Instalar

Funciona no Brave, no Chrome e em navegadores baseados no Chromium, no computador. Ainda não está na Chrome Web Store.

1. Baixe o `focoruja-<versão>.zip` da [versão mais recente](https://github.com/nando0x/focoruja/releases/latest)
2. Descompacte numa pasta que vá ficar no lugar, como `Documentos/focoruja`
3. Abra `brave://extensions` ou `chrome://extensions` e ligue o **Modo do desenvolvedor**
4. Clique em **Carregar sem compactação** e escolha a pasta (a que tem o `manifest.json`)
5. Abra ou recarregue o [youtube.com](https://www.youtube.com/)

> [!IMPORTANT]
> **Não apague a pasta nem mude ela de lugar.** O navegador reconhece a extensão pelo caminho da pasta, e os seus dados ficam presos a ele. Em outro caminho, o Focoruja abre vazio. Remover a extensão apaga os dados.

**Backup.** No painel, abra **Ajustes** e clique em **Fazer backup**. Para recuperar, use **Restaurar backup** na mesma tela. Faça isso antes de mudar a pasta de lugar ou trocar de computador.

O Focoruja também salva uma cópia sozinho nos dias em que algo mudou, em `Downloads/Focoruja`. No Brave falta um passo: desligue "Perguntar onde salvar cada arquivo antes de fazer download" em `brave://settings/downloads` e clique em **Ligar agora** nos Ajustes.

**Atualizar.** Descompacte a versão nova por cima, na mesma pasta. A extensão se recarrega sozinha em cerca de 1 minuto, e os dados continuam lá.

## Comece em 1 minuto

1. Ache no YouTube uma playlist que você quer estudar
2. Clique em **Transformar em módulo**. Em vídeos soltos, use o botão **+ Estudos**
3. Volte para a página inicial do YouTube e clique na aula

Prefere colar links? Clique em **Novo módulo** no painel e cole vídeos, playlists ou canais.

Na aula, `N` anota, `Alt+→` vai para a próxima e `Alt+C` conclui.

## Privacidade

- Módulos, progresso e anotações ficam no seu navegador. Não há conta, servidor nosso nem telemetria.
- A extensão só conversa com o YouTube e com os servidores de imagem do Google, para ler títulos, playlists, canais, capas e fotos.
- O código é aberto. A lista de permissões e de requisições está em [PRIVACY.md](PRIVACY.md).

## Contribuir

Achou um erro ou tem uma ideia? [Abra uma issue](https://github.com/nando0x/focoruja/issues/new/choose). Para mexer no código, comece pelo [CONTRIBUTING.md](CONTRIBUTING.md): não há build nem dependências para instalar. O que vem por aí está no [ROADMAP.md](ROADMAP.md).

## Licença

[GPL-3.0 ou posterior](LICENSE). Você pode usar, estudar, mudar e distribuir. Se distribuir uma versão modificada, ela também precisa ser aberta, com a mesma licença.

O Focoruja é um projeto independente. Não é afiliado ao YouTube nem ao Google, nem é patrocinado ou endossado por eles. YouTube é uma marca do Google LLC.

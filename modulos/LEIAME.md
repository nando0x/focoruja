# Pacotes de módulos

Aqui ficam as trilhas prontas da extensão, uma por arquivo. Quem quer montar uma versão com as próprias também usa esta pasta.

Só quer passar um módulo para alguém? Não precisa mexer aqui: mande um arquivo no formato abaixo, e a pessoa importa em **Ajustes**, **Importar módulos**.

## Como adicionar um pacote

1. Crie um arquivo `.json` nesta pasta
2. Liste o nome dele em `index.json`: `{ "packs": ["exemplo.json"] }`
3. Rode `npm run check`

A pessoa escolhe quais trilhas entram, nas boas-vindas ou em **Trilhas prontas**. Trilha nova nunca entra sozinha. Depois da escolha, mudanças nos módulos dela chegam sozinhas, sem apagar progresso, anotações ou aulas que a pessoa adicionou. Módulo excluído não volta.

## Formato

```json
{
  "app": "focoruja",
  "version": 1,
  "modules": [
    {
      "id": "violao-01",
      "title": "Violão: primeiros acordes",
      "description": "Para quem nunca tocou.",
      "track": "Violão",
      "channelName": "Nome do canal",
      "channelUrl": "https://www.youtube.com/@canal",
      "channelAvatar": "",
      "lessons": [
        {
          "id": "violao-01-1",
          "videoId": "XXXXXXXXXXX",
          "title": "How to hold the guitar",
          "titlePt": "Como segurar o violão",
          "section": "Começo",
          "d": 420
        }
      ]
    }
  ]
}
```

| Campo | O que é |
|---|---|
| `app` | Sempre `focoruja` |
| `modules[].id` | Obrigatório e único entre todos os pacotes. Não mude depois: é por ele que o módulo se atualiza |
| `modules[].title` | Obrigatório |
| `modules[].track` | Trilha em que o módulo aparece |
| `modules[].channelName`, `channelUrl`, `channelAvatar` | Canal do módulo. Deixe vazio quando ele junta vários |
| `lessons[].id` | Único no módulo |
| `lessons[].videoId` | Obrigatório: os 11 caracteres do vídeo no YouTube. Não pode repetir no mesmo pacote |
| `lessons[].title` | Obrigatório |
| `lessons[].titlePt` | Tradução do título, mostrada ao lado |
| `lessons[].section` | Seção dentro do módulo |
| `lessons[].d` | Duração em segundos |
| `lessons[].channel` | Canal da aula, em módulos que juntam vários |

`scripts/check.mjs` só lê os arquivos `.json` desta pasta. Há exemplos com dados fictícios em [`tests/harness/pacotes`](../tests/harness/pacotes).

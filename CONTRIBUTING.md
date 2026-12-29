# Como contribuir

Obrigado por querer ajudar. Relatar um erro, sugerir uma ideia ou melhorar um texto já conta. Aqui vale o [Código de Conduta](CODE_OF_CONDUCT.md).

## Antes de começar

- **Erro ou ideia:** [abra uma issue](https://github.com/nando0x/focoruja/issues/new/choose).
- **Mudança pequena:** pode mandar o pull request direto.
- **Recurso novo:** converse numa issue antes, para ninguém trabalhar à toa. O [ROADMAP.md](ROADMAP.md) mostra o que já está nos planos.
- **Falha de segurança:** siga o [SECURITY.md](SECURITY.md), sem issue pública.

## Rodar

Não há build nem `npm install`.

```
git clone https://github.com/nando0x/focoruja.git
```

Em `brave://extensions` ou `chrome://extensions`, ligue o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha a pasta. Quando você salva um arquivo, a extensão se recarrega em cerca de 1 minuto.

Já usa o Focoruja para estudar? Desenvolva em outra pasta e em outro perfil do navegador. Assim os seus dados ficam fora dos testes.

Para mexer na interface sem abrir o YouTube, use a página de teste (precisa do Python 3):

```
python tests/harness/serve.py 8766
```

e abra `http://127.0.0.1:8766/?seed=pack&reset=1`.

## Testar

Com o Node 22 ou mais novo:

```
npm test          # testes rápidos
npm run check     # sintaxe, manifest e pacotes de módulos
```

Os dois rodam no CI de cada pull request. Se você mudou a interface, rode também o teste de ponta a ponta da parte que mexeu, como `npm run e2e:painel`. A lista está no `package.json`. Eles precisam do Python 3 e do Chromium do Playwright; fora do Windows, aponte `CHROME_PATH` para o executável.

## Regras de código

- JavaScript puro, sem dependências e sem passo de build.
- Nada de `innerHTML` ou `eval`: monte a tela com `h()` e `setKids()`, de `src/ui.js`.
- Lógica nova sem tela vai para `src/shared.js`, com teste em `tests/`.
- Dados e backups antigos precisam continuar abrindo.
- Nenhuma requisição para fora do YouTube e nenhuma permissão nova sem conversar antes.
- Textos da interface em português do Brasil, curtos e gentis: o Focoruja convida, não cobra.

O guia completo está em [DESENVOLVIMENTO.md](DESENVOLVIMENTO.md).

## Mandar o pull request

1. Crie um branch a partir da `main` (`feat/...` ou `fix/...`)
2. Faça commits pequenos, em português, no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/): `fix: ...`, `feat: ...`
3. Explique o que mudou e como testou. Se mudou a tela, junte um print

Usou IA para escrever? Tudo bem. Leia, teste e entenda o que está enviando.

Ao contribuir, você concorda que o seu código seja distribuído sob a [GPL-3.0 ou posterior](LICENSE).

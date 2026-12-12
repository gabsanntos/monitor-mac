---
name: instalar-monitor-mac
description: Publica o Monitor Mac (widget de barra de menus que mostra RAM, CPU, disco e temperatura e limpa caches) como artifact do Claude na conta da pessoa, pronto para instalar como app no Mac. Use quando a pessoa pedir para instalar, publicar, atualizar ou configurar o Monitor Mac a partir deste repositório.
---

# Instalar o Monitor Mac

O Monitor Mac é uma página HTML com módulos JS que roda como app instalado pelo
Claude desktop, usando a capacidade `desktop` dos artifacts. Ele precisa ser
publicado **na conta da própria pessoa**: o acesso total só é liberado para
artifacts da organização de quem usa. Por isso cada pessoa publica a sua cópia.

## Antes de publicar

1. Confirme que está em um Mac (`uname -s` = `Darwin`). Em outro sistema, diga
   que o app só funciona no macOS e pare.
2. Leia todos os arquivos que serão publicados: `index.html` e `js/*.js`.
   Não altere o código, a não ser que a pessoa peça.
3. Se `node` existir, rode `node --test` na raiz do repositório e confira que
   não há falhas. Sem Node, pule e diga que os testes não rodaram.
4. Explique em uma linha o que o app pede: acesso total (ler o sistema e apagar
   só o que a pessoa marcar), barra de menus, notificações e sobreposição
   (abrir como widget no topo). Diga que o código está todo neste repositório
   para revisão.

## Publicar

Use a ferramenta de artifacts desta sessão que publica a partir de arquivos
(por exemplo `publish_files` do servidor de artifacts, ou a ferramenta
`Artifact` com `files`). Se for a primeira vez nesta sessão, leia o guia de
páginas que a ferramenta oferecer.

- Título: `Monitor Mac`. Ícone: `chart`.
- Arquivos, com estes caminhos publicados:
  - `index.html`
  - `js/app.js`, `js/config.js`, `js/parse.js`, `js/rules.js`, `js/system.js`, `js/ui.js`
- Não publique `tests/` nem `.claude/`.
- Depois de publicar, declare as capacidades com exatamente `{"desktop": {}}`
  (ferramenta `declare_capabilities`, ou o campo `capabilities` da ferramenta
  `Artifact`). O manifesto de permissões já está dentro do `index.html`.

**Atualizar** uma cópia já publicada: liste os artifacts da pessoa, ache o
"Monitor Mac", leia a versão atual e republique os mesmos arquivos com o slug
e a versão base dele, em vez de criar outro.

## Depois de publicar

Passe o link e estes passos:

1. Abrir o link no app Claude desktop e escolher **Install as app** no menu do
   artifact.
2. Abrir o app e clicar em **Ativar monitor**; aceitar as permissões. Com a
   permissão de sobreposição ele recarrega como widget no topo direito, que
   abre e fecha pelo item `RAM xx%` na barra de menus.
3. Para temperatura em °C: instalar o Homebrew (https://brew.sh) e depois
   `brew tap narugit/tap && brew install narugit/tap/smctemp`. Sem isso o app
   mostra só o nível térmico.
4. Para abrir junto com o Mac: Ajustes > Geral > Itens de Início.

Não instale o Homebrew nem o smctemp pela pessoa: o instalador pede a senha de
administrador, então ela roda os comandos no Terminal.

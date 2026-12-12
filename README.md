# Monitor Mac

Widget de barra de menus para Mac que mostra RAM, swap, pressão de memória, CPU,
disco e temperatura ao vivo, avisa antes de o Mac travar e limpa caches com
segurança. Visual em vidro, preto e branco, seguindo o tema claro ou escuro do
sistema.

Roda como um **artifact do Claude instalado como app** pelo Claude desktop.

## O que ele faz

- **Barra de menus:** mostra `RAM 72% · 52°`. O clique abre o widget no topo
  direito; clicar fora ou apertar Esc fecha.
- **Alertas:** notifica quando a memória entra em pressão de aviso ou crítica,
  quando o disco tem menos de 5 GB livres e quando o swap passa de 6 GB. Manda
  no máximo um aviso por condição a cada 30 min.
- **Varredura:** lista caches (`~/Library/Caches`, `~/.cache`, npm, pnpm),
  temporários com mais de 24 h, downloads maiores que 500 MB e os apps abertos
  que mais usam memória.
- **Limpeza com lista marcada:** caches e temporários vêm marcados. Downloads,
  apps e caches de apps abertos vêm desmarcados. Antes de apagar, mostra o total
  e pede confirmação. Downloads vão para a Lixeira. "Fechar" pede para o app sair
  como o ⌘Q, então ele ainda pergunta se você quer salvar.

O app **nunca** apaga nada fora das pastas acima, não força o fechamento de
processos e não mexe em Docker, `Application Support` nem nos seus documentos.

## Instalar

O app precisa ser publicado **na sua própria conta do Claude**. O acesso total
ao sistema só é liberado para artifacts da sua organização, então um link de
outra pessoa não funciona para você.

### Jeito fácil (Claude Code)

1. Clone este repositório e abra a pasta no Claude Code (app desktop, aba Code).
2. Peça: **"instala o Monitor Mac"**. A skill `instalar-monitor-mac`, que vem no
   repositório, publica o app na sua conta e te passa o link.
3. Abra o link no Claude desktop e escolha **Install as app** no menu do artifact.
4. Abra o app, clique em **Ativar monitor** e aceite as permissões.

### Jeito manual

Publique `index.html` e `js/*.js` como um artifact, mantendo os mesmos caminhos.
Depois declare a capacidade `{"desktop": {}}` e instale como app.

## Permissões

| Permissão | Para quê |
|---|---|
| Acesso total | Rodar `top`, `vm_stat`, `df`, `du`, `ps` e apagar só o que você marcar |
| Barra de menus | Mostrar o item `RAM xx%` |
| Notificações | Avisar antes do travamento |
| Sobreposição | Abrir como widget sem moldura no topo |

Sem a sobreposição, o app abre como janela comum. Leia o código em `js/` antes
de instalar. É curto e é ele que roda no seu Mac.

## Temperatura em °C (opcional)

O macOS não mostra a temperatura do chip sem uma ferramenta extra. Instale o
[Homebrew](https://brew.sh) e depois rode:

```bash
brew tap narugit/tap && brew install narugit/tap/smctemp
```

Sem isso, o app mostra o nível térmico (normal, moderado ou alto).

## Abrir junto com o Mac

Vá em Ajustes > Geral > Itens de Início e adicione o Monitor Mac. O app precisa
estar aberto para monitorar e avisar.

## Desenvolvimento

- `js/parse.js` e `js/rules.js`: lógica pura (parsers e regras de alerta e de varredura).
- `js/system.js`: comandos e chamadas ao `desktop` (amostra, varredura, limpeza).
- `js/ui.js` e `js/app.js`: interface, barra de menus, widget e laço de atualização.
- `js/config.js`: limites, intervalos e pastas de limpeza.

Para rodar os testes, use Node 20 ou mais novo, sem dependências:

```bash
node --test
```

## Licença

MIT. Veja `LICENSE`.

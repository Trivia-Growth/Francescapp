# Teste manual em loopback

Use o build local do SHA que deseja conferir, Node 22 e as dependências do lockfile. O servidor só escuta em `127.0.0.1`. Ele prepara uma sessão fictícia e serve as respostas sintéticas por HTTP. Abra o endereço impresso em um navegador do mesmo computador. Cada execução representa um perfil.

```sh
mkdir -p tmp
prova=$(mktemp -d "$PWD/tmp/francescato-manual.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato-manual.mjs \
  "$prova/build" profissional resumo-lento
```

## Profissional fictício

1. Abra a URL que termina em `/_francescato`. A fila de **Seu dia** fica disponível enquanto o resumo aguarda. O atraso é de 1 segundo no GET `/api/pacientes/resumo`. Para repetir com a Agenda, reinicie com `profissional agenda-lenta`.
2. Abra **Casos**. Abra **Filtros**, selecione **Com pendência em aberto** e avance para a **Página 2**. Use a busca `de Prova 1` e abra **Ângela Ficcional de Prova 1**. O resumo profissional conserva **25** casos e **22** casos com pendência aberta. A busca atua na página. A distribuição administrativa fica oculta.
3. Escolha **Voltar para a lista**. Confira filtro, busca, página e foco na mesma linha. Se o navegador mostrar a aba Rede, a mudança de filtro e o avanço usam um GET da lista cada. Repita pelo atalho da mesma pessoa em **Casos que exigem atenção** e confira o foco no atalho. Em `agenda-lenta`, confira novamente a posição após os compromissos aparecerem.
4. Reabra a mesma ficha, passe para outra aba e digite `revogar-vinculo` no terminal do servidor. Volte à aba da ficha. Aguarde a revalidação. A rota de vínculo retorna 403, a ficha é retirada e a lista deixa de exibir o caso revogado. O resumo se ajusta a **24** casos e **21** com pendências abertas.
5. Passe novamente para outra aba, digite `expirar-sessao` no terminal e retorne. A consulta da sessão recebe 401 e a aplicação apresenta a tela de acesso. Use Ctrl+C para encerrar e reinicie o servidor para repor a massa fictícia.

## Administrador fictício

1. Repita o último comando de inicialização com `administrador resumo-falha`. Abra a URL de entrada. A fila permanece ativa enquanto os destaques mostram o erro 503. Em **Tentar novamente**, confira que somente o resumo é consultado.
2. Abra **Casos**. Veja **21** casos ativos e **26** casos na distribuição, com as categorias visíveis. A sessão técnica fictícia não tem o total de retorno de encaminhamento.
3. Abra, na mesma aba, o endereço de **Caso sem vínculo** impresso no terminal. A leitura direta recebe 403, a ficha permanece oculta e a interface volta a Casos com a mensagem de recusa.

## Família fictícia

1. Reinicie com `familia normal`. Abra a URL de entrada. **Meu acompanhamento** abre os dados de **Ângela Souza Ficcional** após confirmar o vínculo único. A ficha traz o atalho **Ver plano**. O navegador usa as rotas familiares de sessão, carteira e dados do caso para essa abertura.
2. Abra, na mesma aba, o endereço de **Caso sem vínculo** impresso no terminal. A consulta familiar recebe 403 e volta à lista autorizada.
3. Reinicie com `familia familia-sem-vinculo`. A entrada orienta a procurar a equipe. Confira que não há ficha, painel de resumo ou destinos administrativos.

Os comandos no terminal alteram a massa em memória da demonstração. O roteiro mede o comportamento do navegador diante dessas respostas. A prova conectada de autorização pertence ao servidor e ao banco locais.

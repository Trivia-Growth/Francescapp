# Acolhimento institucional · R2/R3

A faixa de apresentação, as etapas do acompanhamento e a galeria estão em **Como funciona**, acessível pela equipe e pela família autenticadas. Os indicadores e comandos operacionais da referência são atendidos em **Seu dia**. **Como funciona** conserva o acesso direto às regras e aos canais de ajuda.

| Recorte | Referência × build | Build |
|---|---|---|
| Desktop · 1440 px | [Comparativo](comparativo-r2-r3-1440.webp) | [Captura](build-1440.webp) |
| Celular · 390 px | [Comparativo](comparativo-r2-r3-390.webp) | [Captura](build-390.webp) |

R2 e R3 são idênticas no gabarito. A coluna de referência no comparativo desktop é a prancha [R2/R3 inteira](../referencias/R2.png), reduzida proporcionalmente. A comparação móvel usa recortes dos três blocos institucionais de R2/R3, que são originalmente de desktop. A captura conserva a navegação inferior da primeira dobra. As etapas se leem de cima para baixo e a galeria quebra em duas colunas. Em tela ampla, as etapas ficam à esquerda da galeria e o texto da faixa se funde com a foto por uma transição suave. A fotografia da poltrona já pertence ao design aprovado da Home. Os quatro retratos de demonstração vêm da prancha e os nomes e textos são fictícios.

## Reproduzir no servidor

Use Node 22.23.5, Chromium e a pilha descartável do repositório. Os comparativos vêm do build Vite com conteúdo fictício interceptado no Playwright. A imagem é recortada e recodificada pelo navegador no roteiro de Configuração.

```sh
export FFCM_CAPTURAS_ACOLHIMENTO=/tmp/ffcm-acolhimento-capturas
mkdir -p "$FFCM_CAPTURAS_ACOLHIMENTO"
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh sh -c '
  pnpm run build:web &&
  pnpm exec playwright test --config playwright.config.ts scripts/prova-celular/acolhimento.pw.ts
'
scripts/local/com-trava.sh banco scripts/local/pg.sh scripts/testar-acolhimento-local.sh
scripts/prova-celular/acolhimento-conectado.sh
```

A prova de banco usa as RPCs reais, um retrato WebP fictício e sessões de Administrador, Profissional e Familiar. Cobre publicação sem autorização, imagem inválida, acesso direto, marcador editorial, autoria, auditoria e retirada. A prova conectada usa os handlers HTTP da Netlify, o Auth e o PostgREST locais sobre o esquema versionado. A projeção legada continua sem a galeria. A resposta com opt-in é `private, no-store`. A leitura seguinte à retirada omite os dados do integrante. Uma aba que permanece continuamente visível só atualiza a projeção ao recarregar ou voltar a ganhar visibilidade.

## Resultados

O PostgreSQL nativo passou com uma suíte focal e a aplicação das migrations sobre a restauração descartável do esquema versionado. O gate em `e40a4c32` registrou 1.468 Vitest afetados, 259 cenários Chromium e typecheck Deno. O ensaio conectado confirmou leitura Familiar com sessão dedicada, recusa de sessão ausente e escrita negada a Família (401) e Profissional (403). A entrada fora do formato recebeu 422. Publicar e retirar um retrato WebP fictício como Administrador deu 200, com autoria, resposta legada preservada, resposta sem cache e retrato ausente na próxima consulta. A pilha de prova foi encerrada.

## Roteiro manual

1. Entre como Administrador fictício e abra **Administração → Configuração**. Confira os campos **A preencher**. Edite a faixa e ao menos uma etapa.
2. Preencha nome, função e ordem e envie um retrato fictício. Tente publicar sem confirmar a autorização. Confira que a ficha fica pendente.
3. Confirme a autorização obtida fora do aplicativo e publique. Abra **Como funciona** como Familiar fictício e confira a faixa, a etapa, a ficha e o caminho para ajuda. Tente gravar o ajuste com a conta Familiar e confira a recusa.
4. Retire a publicação como Administrador e retorne à tela de leitura como Familiar. O nome, a função e o retrato devem desaparecer. Em Auditoria, consulte `api.acolhimento_publicar_integrante` e `api.acolhimento_retirar_integrante`.

# Prova do redesign integrado em f0418e7

Build `f0418e7c818e80e7a98069ea168043d217485d50`. A série usa as mesmas fixtures e o mesmo tratamento de sessão da [linha de base pós-#146](../base-407d641/README.md) (`278ea19`) e da rodada `ad6440a`. Os dados da rodada `ad6440a` continuam no histórico deste diretório, no commit de evidências `f3330e2`. Node 22.23.5, Chromium 159.0.8154.6 e Vite preview em loopback. A carga inicial de um minuto foi 13,9 na VM, frente a 16,9 em `ad6440a` e 14,4 na base. A API fictícia roda por interceptação na matriz. Cada partida fria usa novo contexto, com cache HTTP desativado e Service Worker bloqueado.

```sh
mkdir -p tmp
prova=$(mktemp -d "$PWD/tmp/francescato.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/matriz"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/interacoes" --interacoes
```

## Tempos frios, quentes e retorno

Faixas em ms desde navegação ou acionamento, com três amostras por combinação. As duplas da Ficha marcam Voltar e primeiro objetivo.

| Largura | Atraso por API | Pintura fria | Fila fria | Lista fria | Ficha direta | Home → Casos | Ficha pela lista | Retorno quente |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 | 0 | 76–236 | 339–499 | 349–398 | 347–429 / 364–462 | 60–70 | 62–79 / 95–144 | 45–62 |
| 390 | 300 | 84–156 | 656–667 | 630–837 | 647–749 / 963–1.065 | 62–77 | 61–91 / 395–425 | 45–63 |
| 390 | 1.200 | 80–220 | 1.670–1.708 | 1.566–1.648 | 1.586–1.787 / 2.819–3.070 | 58–92 | 59–76 / 1.295–1.310 | 45–61 |
| 1440 | 0 | 104–136 | 397–500 | 370–421 | 393–426 / 427–476 | 58–73 | 53–61 / 94–136 | 40–61 |
| 1440 | 300 | 104–168 | 648–706 | 652–768 | 695–720 / 1.012–1.053 | 43–58 | 42–90 / 392–424 | 30–56 |
| 1440 | 1.200 | 84–136 | 1.549–1.588 | 1.548–1.606 | 1.548–1.579 / 2.764–2.796 | 44–60 | 45–46 / 1.278–1.279 | 29–43 |

| Observação, 390 / 1440 px quando aplicável | Base `278ea19` | `ad6440a` | `f0418e7` |
| --- | --- | --- | --- |
| Primeira linha fria em 390 px | y=430–785, centro livre em 3/9 | y=279–281, centro livre em 9/9 | y=279–281, centro livre em 9/9 |
| Fila da Home com resumo lento | 1.590 / 1.612 ms | 689 / 648 ms | 725 / 642 ms |
| Linha em Casos com agenda lenta | 628 / 691 ms | 662 / 677 ms | 842 / 637 ms |
| Lista fria com 300 ms por API | 641–651 / 644–675 ms | 680–883 / 625–645 ms | 630–837 / 652–768 ms |
| Retorno quente com 300 ms por API | 44–45 / 26–28 ms | 39–93 / 29–54 ms | 45–63 / 30–56 ms |

A fila saiu antes do resumo lento, que respondeu aos **1.619 / 1.560 ms**, e a primeira linha saiu antes da agenda lenta, que respondeu aos **2.427 / 2.213 ms**. Com as duas sondagens administrativas lentas, a linha apareceu aos **770 / 645 ms**, antes das últimas sondagens aos **2.059 / 1.902 ms**. Com sessão lenta, os recortes de Carteira chegaram primeiro e a fila aguardou a confirmação. O 503 do resumo permitiu uma recuperação com exatamente um GET geral.

### Amostras acima da meta de publicação

Em Casos frios de **Profissional** na matriz normal, **2/9 em 390 px e 2/9 em 1440 px** excederam 100 ms, tanto a partir dos cabeçalhos como do fim do transporte da Carteira. Os intervalos a partir dos cabeçalhos foram **63,1–139,2 ms** e **68,1–104,1 ms**. Em `ad6440a`, a contagem a partir dos cabeçalhos foi 2/9 e 1/9. Em `278ea19`, foi 0/9 e 2/9.

| Largura | Atraso / amostra | Fim da sessão | Carteira, cabeçalhos / fim | Linha | Após fim da Carteira | Agenda, cabeçalhos |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 | 300 / 3 | 698,5 | 697,5 / 698,5 | 836,7 | 138,2 | 1.411,8 |
| 390 | 1.200 / 1 | 1.462,2 | 1.463,0 / 1.463,7 | 1.566,1 | 102,4 | 3.944,8 |
| 1440 | 0 / 1 | 314,3 | 317,8 / 318,6 | 421,2 | 102,6 | 412,2 |
| 1440 | 1.200 / 1 | 1.504,5 | 1.502,2 / 1.503,7 | 1.606,3 | 102,6 | 3.970,9 |

Todos os marcos da tabela estão em ms desde a abertura. Houve zero sondagens nas quatro amostras. Na prova seletiva de agenda lenta em 390 px, o fim da Carteira foi 719,2 ms, o fim da sessão foi 718,2 ms e a linha apareceu aos 842,4 ms. A agenda respondeu aos 2.427,4 ms. Na Home com resumo lento em 390 px, o fim de abertas foi 621,6 ms e a fila apareceu aos 724,9 ms. As sondagens lentas de Administrador ficaram abaixo de 100 ms do fim da Carteira até a linha em ambas as larguras. Os registros do Chromium medem cabeçalhos, fim do transporte e primeiro quadro acionável. A hora exata da validação interna do cliente não foi instrumentada.

## Consumo e interações

| Entrada | API em `278ea19` | API em `ad6440a` e `f0418e7` |
| --- | ---: | ---: |
| Home fria | 9–10 | 7 |
| Casos frios | 8–9 | 6 |
| Ficha direta fria | 13–14 | 9 |
| Home → Casos | 0 | 1 |
| Ficha pela linha | 4 | 4 |
| Retorno quente | 0 | 3 |

A Home mantém dois recortes de Carteira e um GET de compromissos para a agenda elegível. A Ficha pela linha usa a identidade da Carteira e faz quatro leituras da Visão. A volta revalida a página, a conexão da agenda e os compromissos. Após 61 s na Home, uma releitura geral liberou a linha em **328 / 325 ms**. A [trilha da matriz](medicoes.jsonl) guarda todas as amostras, estados, sequências e bytes. [Ambiente da matriz](ambiente.json)

- **Abandono e toque.** A sequência continua **503 → cancelado → 200** nas duas larguras. Sair do foco cancela a intenção abandonada. O toque seguinte usa um único GET de sucesso. Home → Casos em voo usa um único GET geral, com ponteiro do tipo `touch` em 390 px.
- **Agenda retida.** A linha abriu a Ficha antes da resposta de compromissos, e a saída de Casos cancelou o pedido pendente.
- **Retorno.** As 18 voltas normais conservaram busca, página, foco e rolagem. A volta paginada preservou filtro, página 2, busca, 21 resultados e o foco na pessoa, com **0 px** de diferença após rolar a 3.135 / 1.028 px. [Celular](retorno-paginado-390.jpg) · [Desktop](retorno-paginado-1440.jpg)
- **Revogação e negativa.** O 401 da revalidação retirou Home e lista e cancelou o GET anterior. O 403 direto deixou a Ficha oculta e trouxe Casos com a mensagem de recusa. [Revogação móvel](revogacao-390.jpg) · [Revogação desktop](revogacao-1440.jpg) · [403 móvel](acesso-negado-390.jpg) · [403 desktop](acesso-negado-1440.jpg)
- **Documentos.** O botão Consultar documentos abriu o seletor e focou seu título. Houve um GET da Carteira e zero consultas por pessoa até escolher Bruno. A abertura chamou apenas a disponibilidade de Documentos e o GET de Documentos daquele caso. Voltar recuperou foco no botão da pessoa no seletor. Voltar ao Seu dia recuperou foco no atalho. Os dois retornos fizeram três GETs de Carteira e dois de agenda ao todo. O ensaio do navegador acrescentou uma única resposta HTTP de fixture para Documentos, com `documentos: []`. [Sequência em 390 e 1440](documentos.json)

O build, a matriz de **74 contextos e 148 fases** com **254 verificações de transporte**, as **13 execuções de interação** e a prova focal de Documentos passaram. Os seletores e as asserções do runner foram preservados. [Trilha de interações](interacoes.jsonl) · [Ambiente das interações](ambiente-interacoes.json)

## Capturas

| Tela | 390 × 844 | 1440 × 900 |
| --- | --- | --- |
| Home | [Celular](home-390.jpg) | [Desktop](home-1440.jpg) |
| Casos | [Celular](casos-390.jpg) | [Desktop](casos-1440.jpg) |
| Ficha | [Celular](ficha-390.jpg) | [Desktop](ficha-1440.jpg) |
| Retorno | [Celular](retorno-390.jpg) | [Desktop](retorno-1440.jpg) |
| Seletor de caso para Documentos | [Celular](seletor-documentos-390.jpg) | [Desktop](seletor-documentos-1440.jpg) |
| Ficha em Documentos | [Celular](ficha-documentos-390.jpg) | [Desktop](ficha-documentos-1440.jpg) |

O cabeçalho móvel permanece sem a quebra de “Pessoas acompanhadas” e a busca fica junto dos filtros. A Home conserva a poltrona, a marca e a fila. O novo atalho Documentos abre uma segunda fileira de atalhos no celular e mantém o primeiro item da fila na primeira dobra. Houve zero excesso horizontal na matriz e no equivalente a 200% de zoom em 720 × 450 CSS px. [Prévia Home](../../home.html) · [Prévia Casos](../../casos.html) · [Reflow a 720 px](casos-zoom-equivalente-720.jpg)

A prova usa dados fictícios para observar a interface e o transporte. A confirmação de autorização no servidor e no banco está na [evidência local separada](../autorizacao/README.md).

## Abrir e testar manualmente com dados fictícios

O runner da matriz injeta as respostas dentro do próprio Chromium. Para Lucas clicar no mesmo build com as mesmas fixtures, o modo manual serve a API fictícia e inicia o perfil escolhido por HTTP em `127.0.0.1`. O servidor só precisa de Node e pode rodar sem interface gráfica. Abra o endereço impresso em Chrome ou Chromium no computador em que for testar.

1. Na raiz do checkout desta branch, com Node 22, pnpm e as dependências do lockfile instaladas, gere o build e inicie a demonstração como **Profissional fictício**. O papel da conta vem da configuração local. Abra o endereço que começa com **Sessão fictícia (profissional)** e deixe o terminal rodando.

   ```sh
   mkdir -p tmp
   prova=$(mktemp -d "$PWD/tmp/francescato-manual.XXXXXX")
   export TMPDIR="$prova"
   scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
     pnpm run build:web --outDir "$prova/build"
   scripts/local/guarda-local.sh node --experimental-strip-types \
     scripts/prova-celular/francescato-manual.mjs "$prova/build" profissional
   ```

   Se o comando rodar por SSH em outro computador, encaminhe a porta exibida pelo terminal e abra o mesmo endereço `127.0.0.1` no seu navegador. Em um segundo terminal local, substitua `PORTA` pela porta impressa e `HOST` pelo host SSH que você já usa. Mantenha a mesma porta nos dois lados.

   ```sh
   ssh -N -L 127.0.0.1:PORTA:127.0.0.1:PORTA HOST
   ```

2. Em **Seu dia**, confira a fila e o cartão de compromissos fictícios. Clique em **Abrir casos**. Em **Casos**, busque por **Ângela**. O resultado deve mostrar **Gela**, o nome preferido da pessoa fictícia.
3. Abra a ficha de Gela pela linha. Confira que a **Visão do caso** está disponível. Clique em **Voltar para a lista**. A busca por Ângela e a linha correspondente devem reaparecer.
4. Para a negativa como Profissional, cole na mesma aba o endereço **Negativa na mesma aba** impresso no terminal. A aplicação deve voltar a Casos com **Não foi possível reabrir a ficha**. A pessoa simulada está fora da carteira autorizada.
5. Para repetir a negativa HTTP do roteiro, encerre com Ctrl+C e repita somente o comando que inicia o servidor, trocando `profissional` por `administrador`. Abra a nova **Sessão fictícia (administrador)** e cole **Negativa na mesma aba**. A fixture devolve 403. Casos permanece aberto, sem mostrar a Ficha, com a mensagem **Operação não permitida**. Encerre o servidor com Ctrl+C ao terminar.

A entrada prepara a sessão e o cookie fictícios pelo mesmo endereço local. A interface usa as permissões fictícias do perfil. A API do modo manual responde somente às leituras da fixture.

**Evidência específica.** Compilei o build sobre `aa60eff` e testei os endereços impressos com Chromium 159.0.8154.6 em modo headless neste host sem DISPLAY. O modo manual iniciou ambas as sessões e respondeu diretamente às requisições do navegador por HTTP. A jornada Home → Casos → Ficha → Voltar preservou a busca nos dois perfis. A negativa por carteira do Profissional e o 403 do Administrador mantiveram a Ficha oculta. Uma chamada à API sem a sessão fictícia retornou 401, e uma tentativa de escrita contra a fixture retornou 404. A navegação observada registrou zero requisições a outra origem e zero erros de execução na página. O modo automatizado `--rapida` também passou em 390 e 1440 px.

**Smoke em `f0418e7`.** O build abriu pelo endereço HTTP do modo manual. Os dois perfis concluíram Home → Casos → Ficha → Voltar, com busca preservada e suas negativas. A API retornou 401 sem sessão e 404 para escrita. O Chromium headless registrou zero requisições externas e zero erros de execução. [Traço do smoke](manual.json)

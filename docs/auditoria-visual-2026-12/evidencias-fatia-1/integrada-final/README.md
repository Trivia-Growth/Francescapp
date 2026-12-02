# Prova final do redesign integrado

Build `ad6440a074ef740141b31431f338bd03773b436c` em worktree própria. A execução repete a [linha de base pós-#146](../base-407d641/README.md) e a [primeira integração](../integrada/README.md) com o roteiro existente. O checkout preserva o código e as fixtures de `ad6440a`. Node 22.23.5, Chromium 159.0.8154.6, Vite preview em loopback, API fictícia interceptada, Service Worker bloqueado e arquivos temporários em disco. Foram usadas as travas `ffcm-build-web` e `ffcm-playwright`. As partidas frias usam novo contexto. A matriz usa três amostras a 0, 300 e 1.200 ms por chamada em 390 × 844 e 1440 × 900.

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

## Capturas após os ajustes

| Tela | 390 × 844 | 1440 × 900 | O que foi conferido |
| --- | --- | --- | --- |
| Home | [Celular](home-390.jpg) | [Desktop](home-1440.jpg) | O topo móvel mostra a marca textual e Avisos em uma linha, com Seu dia no hero. A poltrona, os atalhos e a fila permanecem na primeira dobra. Em desktop, a marca fica na lateral e a agenda ao lado da fila. |
| Casos | [Celular](casos-390.jpg) | [Desktop](casos-1440.jpg) | A quebra de “Pessoas acompanhadas” no topo móvel desapareceu. Em ambos os tamanhos a busca da página fica junto dos filtros. A busca duplicada da casca desktop saiu. Pessoa e motivo operacional têm ações distintas nas linhas elegíveis. |
| Ficha | [Celular](ficha-390.jpg) | [Desktop](ficha-1440.jpg) | No telefone a identidade cabe abaixo do topo sem a quebra anterior. Voltar está na primeira dobra. A composição da Visão existente continua a ser o destino da jornada. |
| Retorno | [Celular](retorno-390.jpg) | [Desktop](retorno-1440.jpg) | A busca anterior e a pessoa correspondente estão presentes no retorno à carteira. |

As capturas de Home e Casos foram comparadas com as [prévias aprovadas de Home](../../home.html) e [Casos](../../casos.html), com as mesmas escalas da rodada anterior. A Ficha continua no escopo da jornada existente. Alertas, conta e destinos têm a elegibilidade da fixture de equipe.

## Antes e depois

| Observação | Base `278ea19` | Primeira integração `ac98941` | Build final `ad6440a` |
| --- | --- | --- | --- |
| Primeira linha fria em 390 px | y=430–785 px, centro livre em 3/9 | y=292–320 px | **y=279–281 px**, com centro livre em 9/9 amostras |
| Fila da Home com resumo lento, 390 / 1440 px | 1.590 / 1.612 ms | 629 / 648 ms | **689 / 648 ms**, antes do resumo aos **1.609 / 1.576 ms** |
| Primeira linha com agenda lenta, 390 / 1440 px | 628 / 691 ms | 639 / 631 ms | **662 / 677 ms**, antes da agenda aos **2.253 / 2.238 ms** |
| Casos frios com 300 ms por API, 390 / 1440 px | 641–651 / 644–675 ms | 635–728 / 626–653 ms | **680–883 / 625–645 ms** |
| GETs gerais no roteiro com pré-leitura abandonada, 390 / 1440 px | — | 4 / 3 | **3 / 3** |

No ensaio de resumo lento, a resposta do recorte de abertas saiu aos 611 / 576 ms. As ações da Home ficaram visíveis com centro livre 78 / 72 ms depois. A primeira linha também ficou acionável com sondagens administrativas lentas, aos 747 / 751 ms, ante as últimas sondagens aos 2.033 / 2.047 ms. Com sessão lenta, os dois recortes responderam antecipadamente e a fila esperou a confirmação. Com 503 no resumo, repetir consulta fez somente o GET geral.

Na matriz normal, a publicação fria de Casos ocorreu 45–119 ms após a resposta em 390 px. Algumas amostras ultrapassaram 100 ms. Os tempos frios móveis oscilaram entre rodadas na VM compartilhada. Em todos os cenários principais, o documento ficou sem excesso horizontal nos dois tamanhos.

O consumo da jornada de equipe permaneceu em 7 / 6 / 9 pedidos de API nas entradas frias de Home / Casos / Ficha. A ida quente a Casos fez um GET, abrir a Ficha pela linha fez quatro leituras da seção, e voltar fez um GET da página e duas leituras da agenda. A [trilha da matriz](medicoes.jsonl) registra valores, sequência, cancelamento, erros, bytes de API e assets por amostra. [Ambiente](ambiente.json)

## Interações no build final

- **Abandono, foco e toque.** O 503 inicial deixa a página geral sem cache. O foco no atalho dispara um GET e sair do foco o cancela. O próximo toque em 390 px e o próximo clique em 1440 px fazem um único GET de sucesso. A sequência em ambos os casos é 503 → cancelado → 200. O `pointerout` natural do toque ainda precede `focusin` e `click`, com a leitura reaproveitada.
- **Navegação com pedido em voo.** Home → Casos aproveita o GET geral pendente nos dois tamanhos. A trilha móvel registra ponteiro do tipo `touch` e nenhum hover de mouse. Na prova da agenda lenta, a linha abriu a Ficha com o GET de compromissos pendente. A saída da lista cancelou o transporte da agenda.
- **Volta à página correta.** O percurso abriu uma pessoa na página 2 com filtro de pendências abertas e busca por “Ângela”. Ao voltar, manteve 21 resultados, filtro, cursor, busca e foco. A rolagem voltou a **3.135 px** no celular e **1.028 px** no desktop, com diferença de **0 px** nos dois. As voltas simples da matriz também preservaram o contexto. Após 61 s na Home, Casos iniciou um GET geral e publicou a primeira linha aos 327 / 328 ms. [Retorno paginado móvel](retorno-paginado-390.jpg) · [Retorno paginado desktop](retorno-paginado-1440.jpg)
- **Descarte após revogação.** A revalidação disparada pelo evento de retorno à aba recebeu 401. O GET anterior foi cancelado, os dados protegidos saíram da interface e a tela de acesso ficou visível. O link direto a outro caso voltou a Casos após o 403 da fixture, com a mensagem de recusa e a Ficha oculta. [Revogação móvel](revogacao-390.jpg) · [Revogação desktop](revogacao-1440.jpg) · [403 móvel](acesso-negado-390.jpg) · [403 desktop](acesso-negado-1440.jpg)
- **Reflow no equivalente a 200% de zoom.** A 720 × 450 CSS px a largura do documento foi 720 px. [Captura](casos-zoom-equivalente-720.jpg)

O build, a matriz de **74 contextos, 148 fases e 254 verificações de transporte** e as **13 execuções de interação** terminaram com código 0. O roteiro e as asserções de `ad6440a` foram preservados. Uma tentativa preliminar de interações foi interrompida por SIGTERM após sete execuções e substituída pela rodada completa. As trilhas finais não apresentam erros de execução, tráfego externo, pedidos sem fixture ou divergências de transporte. [Trilha de interações](interacoes.jsonl) · [Ambiente das interações](ambiente-interacoes.json)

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

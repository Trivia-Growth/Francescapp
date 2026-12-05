# Pilhas Supabase locais em paralelo

A VM sustenta até **3 pilhas Supabase locais ao mesmo tempo** (`FFCM_PILHAS_MAX`, padrão 3,
máximo 4), uma por worktree. Antes havia uma só (`ffcmapp`) e os workers faziam fila nela.
Roteiro: `scripts/local/pilha.sh` (`pnpm run pilha …`); o trabalho pesado continua em
`scripts/local/pilha-edge-local.sh`.

## Uso rápido

Para provas, use a pilha **descartável**: ela sobe num slot livre, roda o comando com o ambiente
da pilha já exportado e, ao sair (sucesso, falha, Ctrl-C ou `kill`), para a pilha e apaga os
temporários.

```sh
# paridade Netlify × Edge do lote sessão
pnpm run pilha rodar sessao -- sh -c \
  'scripts/local/pilha-edge-local.sh migrar && scripts/local/pilha-edge-local.sh servir auth FFCM_AUTH_ATIVADO=true && pnpm run -s pilha provar sessao'

# e2e conectado (Playwright) contra a agregadora
FFCM_PROVA_EDGE_FUNCAO=api pnpm run pilha rodar sessao -- sh -c \
  'scripts/local/pilha-edge-local.sh migrar && pnpm run -s pilha e2e sessao api FFCM_AUTH_ATIVADO=true'
```

A pilha restaura o esquema de produção (`supabase/referencia/producao`). Para que a prova enxergue
as migrations ainda não publicadas (acima de `versao-maxima.txt`), rode
`scripts/local/pilha-edge-local.sh migrar` dentro do comando, antes da suíte; o modo já usa a
trava e o projeto do slot. O lote `sessao` depende disso: sem `consultar_sessao_pedido_nativa`, os
negativos respondem 503.

Dentro do comando valem `FFCM_PILHA_SLOT`, `FFCM_PILHA_PROJETO`, `FFCM_PILHA_DIR`,
`FFCM_SUPABASE_URL`, `FFCM_EDGE_PORTA`, `FFCM_SERVIDOR_LOCAL_PORTA`, as chaves da pilha local e o
cofre fictício, além de `TMPDIR` em disco. `pnpm run pilha provar|e2e|resetar|servir` chamados ali
dentro já caem no slot certo.

A pilha **persistente** continua existindo para quem itera várias vezes sobre a mesma pilha:
`pnpm run pilha subir <lote>`, depois `resetar`, `servir`, `provar` e `e2e` quantas vezes quiser,
e `pnpm run pilha parar` no fim. Para usar a pilha persistente num shell, rode
`eval "$(pnpm run -s pilha ambiente)"`. Um worktree que já tem pilha persistente volta sempre ao
mesmo slot e não pode abrir um `rodar` ao mesmo tempo.

`pnpm run pilha estado` mostra os slots, os donos, o que está de pé e a memória.

## Slots

| Slot | project_id | API | Banco | Pooler¹ | Edge (Deno) | Servidor local | Stub de integrações | Trava |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `ffcmapp` (a pilha de sempre) | 55421 | 55422 | 55425 | 55426 | 55427 | 55428 | `ffcm-pilha` |
| 2 | `ffcmapp-<slug>-s2` | 55441 | 55442 | 55445 | 55446 | 55447 | 55448 | `ffcm-pilha-2` |
| 3 | `ffcmapp-<slug>-s3` | 55461 | 55462 | 55465 | 55466 | 55467 | 55468 | `ffcm-pilha-3` |
| 4 | `ffcmapp-<slug>-s4` | 55481 | 55482 | 55485 | 55486 | 55487 | 55488 | `ffcm-pilha-4` |

¹ Só com `FFCM_PILHA_SUPAVISOR=1`.

- Cada slot ocupa 20 portas (de 55429 a 55439, no slot 1, ficam livres para Edges extras). O `<slug>` é
  o nome do worktree seguido de 4 dígitos hexadecimais do caminho. Com o número do slot no
  project_id, cada pilha tem seus próprios contêineres, rede e volume
  (`supabase_db_ffcmapp-<slug>-s<k>`), inclusive duas pilhas do mesmo worktree.
- Studio, SMTP local (inbucket/mailpit), Realtime, Storage, imgproxy, postgres-meta, vector,
  logflare e edge-runtime não sobem. O pooler só sobe com `FFCM_PILHA_SUPAVISOR=1`. A pilha mínima
  (banco, Auth, PostgREST e Kong) ocupa cerca de 250 MB de contêineres.
- Diretório da pilha: o `rodar` usa `~/.cache/ffcm-tmp/<slug>/rodar.XXXX/pilha`, apagado no fim. O
  `subir` persistente usa `~/.cache/ffcm-tmp/<slug>/pilha-<k>` nos slots 2 a 4, apagado no `parar`. O
  slot 1 mantém o diretório antigo (`$XDG_RUNTIME_DIR/ffcm-pilha-edge`). O `/tmp` e o
  `$XDG_RUNTIME_DIR` ficam fora porque são tmpfs e gastam RAM.

### Como o slot é escolhido

1. O slot onde este worktree já tem pilha registrada.
2. Senão, o primeiro slot de 1 a `FFCM_PILHAS_MAX` que cumpra três condições: a trava esteja livre
   (`flock -n`), não haja dono alheio com pilha de pé (ou `rodar` vivo) e as portas do slot estejam
   livres. Slots com dono alheio parado só entram depois dos slots sem dono, para não atropelar a
   frente que está entre um `parar` e o próximo `subir`.
3. Uma pilha **nova** só sobe com `MemAvailable` ≥ `FFCM_PILHA_MEM_MIN_MB` (padrão 4096) e
   pressão de memória PSI (`/proc/pressure/memory`, `some avg10`) ≤ `FFCM_PILHA_PSI_MAX` (padrão
   10). O swap ocupado sozinho não bloqueia: em 05/12/2026 a VM passou mais de 15 minutos com swap
   em 94–95 % e 6 a 10 GB de `MemAvailable`, e o critério antigo (swap > 80 %) segurava todas as
   pilhas sem necessidade. O percentual de swap continua no log da decisão. Sem `/proc/pressure`,
   swap > `FFCM_PILHA_SWAP_MAX` % (80) só bloqueia junto com `MemAvailable` <
   `FFCM_PILHA_MEM_FOLGA_MB` (8192).
4. Sem slot ou sem memória, espera a vez, consultando a cada `FFCM_PILHA_INTERVALO` segundos
   (padrão 10), até `FFCM_TRAVA_ESPERA` (padrão 900), e sai com 75, como `com-trava.sh`.

Para um slot específico, use `FFCM_PILHA_SLOT=<k>`. Para assumir a pilha de outra frente, depois
de combinar com o dono, use `FFCM_PILHA_FORCAR=1 FFCM_PILHA_SLOT=<k>`: a pilha registrada é parada
pelo project_id dela, e a sua sobe no lugar.

Durante `rodar`, a trava do slot fica presa durante todo o comando, que roda numa sessão própria
(`setsid`). O dono é registrado antes de subir, com o pid do `rodar` e o do comando. Se o `rodar`
morrer sem trap (por exemplo `kill -9` ou reinício), o próximo processo que encontrar o pid morto,
inclusive no próprio worktree, limpa o slot e o reaproveita. A limpeza encerra os processos que
herdaram o `TMPDIR` exclusivo daquele `rodar` (o comando e os Deno com `nohup`; um pid reciclado
não tem esse ambiente), para os contêineres do projeto e apaga os temporários. Quando o `rodar`
termina normalmente, o trap encerra o grupo do comando. O `subir` registra o dono antes de subir,
então uma subida interrompida com contêineres de pé ainda é parada por `pnpm run pilha parar`, que
também para pelo project_id do slot. Uma subida que falha sem contêineres não deixa dono. O `parar` de `pilha-edge-local.sh` só para o projeto do
próprio slot, e uma pasta cujo `config.toml` é de outro project_id fica intocada.

Um roteiro legado que já segura `ffcm-pilha` num worktree com pilha em outro slot sai na hora
com 64, em vez de esperar o prazo. No `rodar`, `FFCM_EDGE_PORTA` e `FFCM_SERVIDOR_LOCAL_PORTA`
herdados do shell são ignorados: valem as portas do slot.

## Filas da VM

Entram em fila global o que usa banco ou navegador pesado:

- `ffcm-pilha*`: a pilha Supabase, por slot, como descrito acima.
- `ffcm-banco`: provas SQL (`verificar:banco`, `pg.sh`).
- `ffcm-testes`: gate completo de ativação e provas Chromium (`verificar:celular`, `verificar:pwa`,
  Playwright em `verificar:pr` e `pilha e2e`). Duas vagas por padrão, configuráveis com
  `FFCM_TESTES_MAX` (use o mesmo valor nos worktrees da VM). A primeira usa a trava histórica
  `ffcm-testes.lock`; as demais usam `ffcm-testes-<vaga>.lock`.

O gate só entra se houver vaga, PSI de CPU dentro de `FFCM_CPU_PSI_MAX` (40) e folga de memória
segundo a mesma guarda da pilha (4 GiB disponíveis e PSI de memória até 10 por padrão). A guarda
de CPU de `ffcm-testes` vale até a admissão. Se o prazo `FFCM_TRAVA_ESPERA` (900 s) expirar, o
comando sai com 75 sem entrar. As etapas aninhadas herdam a vaga. A prova de celular recebe as
portas 26001, 26002 etc. A demonstração recebe 27001, 27002 etc. O E2E conectado usa a porta da
sua pilha Supabase; os previews PWA e
Trusted Types recebem portas efêmeras do sistema operacional. Playwright guarda saídas,
incluindo o relatório axe do gate, em `test-results/slot-<vaga>` no próprio worktree.
O build em `web/dist`, os caches do Vite/Vitest em `node_modules` e o selo do PR também são
locais ao worktree. Use worktrees distintos para duas ativações.

O trabalho JS pesado (Vitest, `tsc`/typecheck e `deno check`) passa por um semáforo leve,
`scripts/local/com-vez-js.sh`. Ele foi criado depois de 05/12/2026: com o Vitest fora da fila, a
VM chegou a load ~100 em 16 núcleos, com vários workers rodando Vitest e `tsc` ao mesmo tempo, e
testes de Ficha e Casos falharam por tempo. O semáforo funciona assim:

- No máximo `FFCM_JS_MAX` comandos juntos (padrão 2), nas travas `ffcm-js-1..N`.
- Com pressão de CPU PSI (`/proc/pressure/cpu`, `some avg10`) acima de `FFCM_CPU_PSI_MAX` (padrão
  40), o comando ainda não começa. Essa guarda vale por até `FFCM_CPU_ESPERA_MAX` (120 s). Depois
  disso segue só o teto de lugares, para que pressão de outras frentes (Playwright, Docker) não
  reprove um pre-push. Sem `/proc/pressure`, vale só o teto de lugares.
- Espera a vez até `FFCM_TRAVA_ESPERA` (900 s) e sai com 75, sem rodar nada.
- Exporta `VITEST_MAX_WORKERS=4` se não houver valor. O Vitest 4 aplica a variável por cima do
  config e da linha de comando, então ela não é exportada quando o comando já escolhe workers
  (`--maxWorkers`, `--no-file-parallelism`, `--inspect`). `packages/cadastro`, que usava um worker
  por núcleo, também passou a ter teto 4.
- Passa direto na CI (`CI=true`), sem `flock` (macOS) e em comando aninhado
  (`FFCM_JS_VEZ_DETIDA=1`). Ficam fora as chamadas diretas de `vitest`/`tsc`, inclusive as das
  provas SQL `scripts/testar-*.sh` (que já rodam sob `ffcm-banco`).
- Em `verificar:pr`, um 75 do semáforo aparece como falha da etapa `vitest`, com `OCUPADO` no
  stderr; o selo não é gravado.

O semáforo já envolve `pnpm run typecheck` (portanto o pre-push), `typecheck:deno`,
`test:web|funcoes|proxy|configuracao|contratos|cadastro` e o Vitest do `verificar:pr`. Quem
chamar `pnpm exec vitest` ou `tsc` diretamente fica fora: para rodar um arquivo de teste, use
`scripts/local/com-vez-js.sh pnpm exec vitest run <arquivo>`.

## Compatibilidade

- O slot 1 é exatamente a pilha anterior: mesmo project_id, mesmas portas, mesma trava
  (`ffcm-pilha`), mesmo arquivo de dono (`$XDG_RUNTIME_DIR/ffcm-pilha.dono`). Worktrees com o
  roteiro antigo e com o novo convivem: os dois respeitam essa trava e esse dono.
- As provas legadas que seguram `ffcm-pilha` e falam com `supabase_db_ffcmapp` e com a 55425
  (`scripts/paridade-edge/lote4.sh`, `lote8.sh`, `clinico.sh`, `plano-rodar.sh`,
  `identidade-rodar.sh`, `barreiras-rodar.sh`, `scripts/prova-celular/*-conectado.sh`) continuam no
  slot 1: quem chama `pnpm run pilha subir` já detendo a trava de um slot fica naquele slot.
- As provas `casos/detalhe/portal-*-conectado.sh`, que copiam o `pilha-edge-local.sh` trocando
  textos (`banco=supabase_db_ffcmapp`, `554`→`568`), continuam aplicando o patch: o slot padrão
  dessas cópias é 1, e as linhas substituídas foram mantidas.
- Cofre em qualquer slot. As rotas da Edge que leem o banco (por exemplo `/api/agenda`, Agenda da
  operação, e a Agenda Google) usam o pooler do cofre. A Edge aceita sem TLS só o pooler local de um
  slot: portas 55425, 55445, 55465 e 55485, e só com host `127.0.0.1` ou `localhost`
  (`dependencias-edge.ts`). Qualquer outro destino continua exigindo o pooler hospedado na 6543
  com CA. Até 05/12/2026 só a 55425 era aceita, e por isso os slots 2 a 4 respondiam 503 nessas
  rotas.
- Para servir com o cofre pelo pooler do próprio slot, suba com `FFCM_PILHA_SUPAVISOR=1` e use
  `FFCM_PILHA_COFRE=pooler pnpm run pilha servir <funcao> ...`, que passa aos dois lados
  `FFCM_VAULT_DB_HOST=127.0.0.1`, a porta do pooler do slot, o usuário `ffcmapp_vault_login.pooler-dev`
  e CA vazia. Variáveis passadas depois da função prevalecem.
- A prova `scripts/local/prova-cofre-slot.sh [slot]` (padrão: slot 2) sobe a pilha descartável
  com o pooler, aplica as migrations, serve a `api` com o cofre pelo pooler do slot e chama
  `GET /api/agenda` como a pessoa 1 da fixture `sessao`. Sai com 0 só com 200.
- A CI não usa a pilha. As contraprovas da escolha de slot (`scripts/local/test-pilha-slots.mjs`,
  com docker/ss/supabase fictícios) entram em `pnpm run test:local`.

## Provas de 04 e 05/12/2026

Na VM, dois worktrees (`pilhas-paralelas` e uma cópia destacada `pilhas-paralelas-b`) rodaram cada
um um `rodar` com uma suíte diferente, ao mesmo tempo, enquanto outra frente ocupava o slot 1.

**Rodada final, commit `4d6827af`** (já com o merge da `main`, a guarda por PSI e
`pilha-edge-local.sh migrar`), em 05/12/2026 com a VM carregada:

| | Slot | Suíte | Resultado | Memória na decisão | Total |
| --- | --- | --- | --- | --- | --- |
| A | 2 (`…-s2`, API 55441) | paridade `sessao vigente` (Node × Deno) | 13 casos, 0 divergências | 6306 MB, swap 96 %, PSI 0,02 | 108,5 s |
| B | 3 (`…-s3`, API 55461) | e2e conectado (Chromium) | 8/8 passaram | 6712 MB, swap 96 %, PSI 0,02 | 298 s |

- As duas pilhas ficaram de pé juntas em ~89 s. O Playwright de B levou 5,4 s; o resto do tempo de
  B, depois da subida, passou na fila global `ffcm-testes` e no servidor local. Essa fila é
  compartilhada com outras frentes e não foi medida separadamente.
- Memória: `MemAvailable` oscilou entre 4,6 e 7,8 GB por carga alheia, e a PSI máxima amostrada foi
  2,39. O swap ficou em 96–99 % o tempo todo. Pelo critério antigo (swap > 80 %), nenhuma das duas
  teria subido.
- Limpeza: no fim, nenhum contêiner `ffcmapp-*`, nenhum dono dos slots 2 e 3 e nenhum `rodar.*`.

**Guarda em ação (critério antigo, de 23:53 de 04/12 a 00:08 de 05/12/2026).** Com swap em 94–95 % e 6 a 10 GB de
`MemAvailable`, as duas rodadas esperaram a vez por 900 s e saíram com 75 sem subir nada. Esse caso
motivou a troca para PSI.

**Rodada de 04/12/2026, commit `bcaa38e6`:** A no slot 2 (paridade 13/0, 108 s), B no slot 3 (e2e
7/7, 143,5 s), 147 s juntas. Isoladas no mesmo dia, A levou ~91 s e B ~104 s, cerca de 195 s em
série. `MemAvailable` caiu ~1,1 GB no pico, e os contêineres ocuparam ~250 MB por pilha
(`docker stats`).

Em nenhuma das rodadas o slot 1 da outra frente foi parado ou teve o dono reescrito.

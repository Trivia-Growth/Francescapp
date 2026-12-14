# Prova conectada da 3A · FR-072

Roteiro preparado para a tarefa 5 do PR draft #356. A execução depende da reserva do LittleDev. Use o checkout exclusivo da 3A na base `10cc7147` e confirme o HEAD antes da largada.

## Fixture e roteiro

O lote `plano` fornece U1 (Administradora) e U2 (CM). O adaptador opt-in reutiliza o runner, a sessão fictícia, a cifra do Vault e as barreiras reais da prova de [cadastro guiado](../../../scripts/e2e-conectado/cadastro-guiado.mjs). A [fixture da 3A](../../../scripts/e2e-conectado/aviso-vinculo-profissional.mjs) cria casos novos [TESTE] e usa e-mails `example.test`. Os UUIDs e recibos vêm das respostas e das reservas da bancada.

| Caso [TESTE] | Concessão | Leitura de abertura | Destino esperado |
| --- | --- | --- | --- |
| Repasse 3A | Cadastro guiado para U2, com replay do mesmo comando | Meus Casos por ID | Ver tarefas |
| Visão 3A com BFF | Concessão comum para U2, com replay | BFF da ficha por ID | Abrir caso |
| Visão 3A sem BFF | Concessão comum para U2, com replay | BFF 404 e Meus Casos por ID | Abrir caso |

1. Consulte os avisos v2 de U2. Para cada concessão, espere um item com o destinatário certo, a chave `vinculo:<id-da-concessão>` e o destino da tabela. Marque o aviso de repasse e confira que a atribuição continua em Minhas Tarefas.
2. Abra a Carteira e espere a linha do caso. Abra o sino e acione o link por teclado. A resposta real da leitura por ID deve autorizar a abertura, e a aba e o nome devem corresponder à fixture. Sem BFF, mantenha a resposta 404 real e confirme a reserva de leitura por Meus Casos.
3. Volte à Carteira no mesmo documento, espere a linha e reabra o sino. Revogue pela API e pela barreira de U1 enquanto a linha e o aviso continuam retidos na página de U2. Acione o link já carregado, sem pedir uma lista de avisos nova antes do clique.
4. Com BFF, espere 403 `sem_permissao` sem dados. Sem BFF, espere Meus Casos 200 com lista vazia para o ID. Confira o retorno à Carteira sem a linha retida. O observador da ficha e da trilha do cabeçalho deve registrar zero quadros com montagem ou nome. Uma consulta nova e a nova abertura do sino devem excluir o aviso revogado.

O teste observa os caminhos reais de rede. Os casos de resposta atrasada, troca de sessão e rascunho já têm regressões específicas e seguem nos gates de origem. Reuse a [prova de cancelamento da ficha](../../../web/tela-ficha-cliente.test.ts), a [troca de cookie entre abas](../../../scripts/prova-celular/abertura-antecipada.pw.ts:232) e os cenários de [resposta tardia](../../../scripts/prova-celular/roteamento-casca.pw.ts:766) e [rascunho e histórico](../../../scripts/prova-celular/roteamento-casca.pw.ts:1211). A execução focal da 3A usa os resultados dessas suítes quando já verificados no mesmo código.

## Execução após a reserva

De dentro do checkout exclusivo, com o Node da versão suportada pelo projeto, execute uma única rodada na pilha descartável. As guardas e travas vêm dos runners existentes. Use a mesma política de vagas da VM usada pelas demais frentes.

```sh
mkdir -p test-results/aviso-vinculo-3a
FFCM_PROVA_AVISO_VINCULO=1 FFCM_PILHA_SUPAVISOR=1 \
  FFCM_TRAVA_ESPERA=20 pnpm run pilha rodar plano -- \
  sh scripts/e2e-conectado/cadastro-guiado.sh \
  >test-results/aviso-vinculo-3a/rodada.log 2>&1
```

Espere código de saída 0 e três linhas `AVISO_VINCULO_CONECTADO_OK`, uma para cada combinação da tabela. O código 75 indica espera expirada por vaga ou guarda. Em falha, preserve o log, informe a etapa e devolva o slot. O runner encerra Chromium, servidor local e pilha descartável no fim. Preserve apenas o log de evidência, sem cookies, headers de sessão ou segredos de fixtures.

O nome do lote `plano` identifica a fixture da bancada. A rodada focal aplica as migrations da branch da 3A. Se a coordenação reservar uma rodada composta, prepare a integração em checkout descartável autorizado na ordem Nome `20261219200000` → Plano local `444ffa6e` (blob `377fa31d`, migration `20261219230000`) → 3A `20261219400000`. A composição com Plano já tem sua prova SQL registrada separadamente.

## Reserva estimada

Estimativas de planejamento, sem medição desta rodada. A documentação da bancada registra cerca de 1min30 para subir uma pilha em VM compartilhada. O ensaio focal SQL anterior da 3A consumiu 53 s na base descartável sem Plano.

| Recurso | Reserva | Previsão |
| --- | --- | --- |
| Banco | Um PostgreSQL do slot descartável e Supavisor local | 1–2 min de I/O concentrado para restauração e migrations, além das consultas da prova |
| Slot Supabase | Uma vaga durante a rodada, com Auth, PostgREST, Kong, Edge e servidor local | 5–8 min da subida à limpeza, excluída espera de fila |
| Build | Uma execução de `build:web` no checkout exclusivo | 30–90 s |
| Chromium | Uma vaga `ffcm-testes`, um navegador e contextos sequenciais | 2–3 min para os três casos |

Reserve até 8 min contínuos de slot, com a fase inicial de banco alinhada à fila e uma vaga Chromium após o build. A rodada não inclui `verificar:pr` ou build adicional.

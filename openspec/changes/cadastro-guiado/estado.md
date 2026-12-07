# Estado — cadastro-guiado

**Atualizado em:** 07/12/2026 · **Branch:** `claude/cadastro-guiado` · **Por:** Codex

## Onde está

Base `16afa6a8` em `origin/main`, com #300. PR [#330](https://github.com/Trivia-Growth/Francescapp/pull/330) em rascunho. A navegação clínica do CM titular, os estados de progresso e o envio interno do termo estão ligados aos módulos existentes.

## Última tarefa concluída

Tarefa 1.2. Vitest: `web/integracao-visao-acesso.test.ts` (31), `web/anamnese.test.ts` (18) e `web/documentos-caso-edicao.test.ts` (13) passaram. A prova focal do progresso (3 casos) e a validação OpenSpec estrita também passaram. O pre-push aprovou lint, tipos, ambiente e migrations.

A prova clínica independente executou `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh` e saiu com código 0. O CM titular abriu o guia a 390 e 1440 px sem rolagem horizontal, pulou e retomou pela Visão e leu um termo interno semeado. A Administradora e o CM em outro caso foram recusados, assim como o CM após a revogação. As duas capturas foram inspecionadas. A fixture usa um caso e vínculo existentes e não comprova o repasse nem o upload ao Drive.

## Próximo passo

Após a decisão sobre o vínculo inicial, implementar prazo, concessão ou repasse separado, criação e atribuição da tarefa. Provar o cadastro novo ao vivo e registrar a revisão independente antes de ativar.

## Bloqueadores

- Concessão inicial do acesso clínico. O cadastro indica o responsável sem conceder acesso. A atribuição do #300 requer vínculo vigente.
- Gate de ativação e CI obrigatória aguardam o fluxo completo. O Deploy Preview do Netlify falhou no #330 e também no #318, que passou nos jobs de ativação e banco.
- O upload ao Drive foi testado pelo formulário com serviço fictício. A prova conectada leu o termo interno gravado pela fixture local.

## Decisões vigentes nesta mudança

- Item 37 F2 de 07/12. Administradora identifica e indica CM, que conduz a parte clínica. O coordenador confirmou prazo no passo 1, prioridade média e categoria Termo com audiência interna e disponibilidade confirmada.
- Continuação em Codex autorizada pelo Lucas. A execução usa somente o checkout isolado.

## Pendente de confirmação do solicitante

- Conceder vínculo ao CM indicado na nova admissão ou exigir concessão em operação separada.

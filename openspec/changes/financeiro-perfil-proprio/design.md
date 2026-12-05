# Design

## Context

Motivação em `proposal.md`. Requisito em `specs/financeiro-do-cuidado/spec.md` (FR-094). Base: `financeiro-despesa-e-repasse` (FR-068 a FR-070, D1 revisada em 02/12/2026) e a regra de vínculo de `20261202160000`.

## Decisões

### P1 — Perfil de conta, não marca

`financeiro` entra na lista de `public.usuario.perfil` e `identidade.concessao_equipe.perfil`. A sessão Google Workspace e a técnica já devolvem o perfil da concessão sem lista fixa, então a conta entra sem mudar as funções de sessão. As funções clínicas autorizam por lista fechada (`perfil in ('administrador','profissional')` ou só `profissional`), então o perfil novo fica fora delas **por ausência**, sem tocar em nenhuma. A prova negativa chama as mesmas funções que a Edge chama, com contraprova positiva de um profissional vinculado (`supabase/tests/financeiro_perfil_proprio_producao.sql`, fase B).

*Alternativa descartada:* manter a marca e tirar o vínculo só do financeiro. A pessoa continuaria Profissional, com lateral clínica e com qualquer vínculo antigo abrindo o prontuário.

### P2 — Audiência: Administrador, Financeiro ou marca legada

`operacao.financeiro_audiencia_privada` aceita concessão `administrador`, `financeiro` ou `profissional` marcada. A despesa (gate da RPC e policy RESTRICTIVE de `financeiro.despesa_lancamento`, que também cobre o comprovante) trata `financeiro` como o Administrador: todos os casos. O profissional marcado continua preso ao vínculo (regra de 02/12). As trocas são feitas por âncora conferida no corpo vigente (`pg_temp.fp_trocar`), sem reescrever funções inteiras.

### P3 — Catálogo por nome com porta estreita

`api.financeiro_catalogo_privado` (dono `ffcmapp_financeiro_catalogo_owner`) devolve equipe vinculada e ativa (`usuario_id`, `perfil`, e-mail cifrado) e casos (`paciente_id`, nome cifrado). Administrador e Financeiro recebem todos os casos; o profissional marcado, só os vinculados. O papel dono não lê nenhuma tabela clínica. Na Edge, o e-mail é reduzido a rótulo de nome e não sai; o nome do caso é aberto por uma porta própria com AAD fixo (`cadastro.paciente`, campo `nome`).

### P4 — Conversão como ato do Administrador

`api.financeiro_conversao_privado` (dono `ffcmapp_financeiro_conversao_owner`) exige audiência e perfil administrador do ator, concessão profissional vinculada **marcada**, sem marca de crise, de outra pessoa, na versão da marca mostrada, conta ativa e **nenhum vínculo de caso vigente**. Converte concessão e conta, apaga a marca e encerra as sessões abertas da pessoa (ela entra de novo já com a lateral do Financeiro). Idempotente por chave. `vinculo_ativo` sai na borda pública como `conflito`, e a tela explica as duas causas. As policies do papel só admitem a troca `profissional → financeiro`.

### P5 — Interface

Lateral própria (`web/navegacao-financeiro.ts`): Valor por turno, Despesas do caso e Apuração (as mesmas abas da tela, com endereço próprio `#administracao/financeiro/<aba>`) e Como funciona. Qualquer outro endereço volta para a área financeira sem ler casos. A área do Financeiro é liberada ao perfil sem sondagem (o servidor confere em cada consulta). Os campos de identificador viraram listas por nome (`SelecaoSimples`), carregadas uma vez por abertura da área; falha dos nomes oferece "Carregar os nomes de novo" e não vira lista vazia. A conta do Financeiro fica fora do catálogo de responsáveis, aprovadores e filtros da equipe clínica.

### P6 — Conta Financeiro nunca tem vínculo de caso

Gatilho `acesso_paciente_sem_conta_financeira` em `cadastro.acesso_paciente`: vínculo vigente (inserido ou reaberto) para conta `financeiro` é recusado com 42501. Fecha no dado os caminhos clínicos que autorizam só por vínculo (turno, anexos, recibo de exportação) e a corrida entre conceder vínculo e converter. A conversão também trava a conta antes de ler os vínculos, na mesma ordem da concessão de vínculo, e recusa conta de **acesso gerenciado** (a admissão gerenciada deriva o perfil de `funcao`; converter só a concessão impediria o novo login).

### P7 — Histórico consultável

O catálogo traz quem tem ou teve concessão (vinculada ou encerrada), com `ativo`. Valor por turno e Apuração listam profissionais, inclusive quem saiu ou virou conta do Financeiro, marcados "(histórico)"; a tela orienta valor novo e responsável de despesa só para quem está ativo. Isso é orientação de interface, não regra de autorização: o banco continua aceitando valor por identificador para quem tem audiência (inclusive ajuste retroativo de ex-profissional), como antes desta fatia. O catálogo traz identificador, nome, perfil e `ativo` (SC-094-E: nada clínico). Limites do catálogo: 500 pessoas e 1.000 casos, sem paginação (produção tinha 4 casos em 02/12); paginação por nome fica para quando o volume pedir.

## Plano de migração das contas

1. A migration não converte nenhuma conta. Contas profissionais marcadas continuam funcionando como antes (lateral clínica, financeiro só dos casos vinculados).
2. A consulta só de leitura `supabase/drafts/impacto_financeiro_perfil_proprio.sql` lista as contas candidatas e a situação de cada uma (`pronta_para_converter`, `revogar_vinculos_antes`, `retirar_marca_de_crise`, `conta_inativa`, `ja_convertida`). Roda só com autorização do dono.
3. O Administrador revoga os vínculos de caso da pessoa (Equipe do caso), retira a marca de crise se houver, e converte pela tela **Administração › Quem vê o financeiro › Converter em conta do Financeiro**, com confirmação.
4. Para conta nova, o convite em **Equipe** já oferece o perfil Financeiro.
5. Reversão: `supabase/drafts/rollback_financeiro_perfil_proprio.sql` devolve toda conta `financeiro` a profissional **com** a marca, encerra as sessões dela e restaura funções, policy, papéis e CHECKs. Só com autorização do dono.

## Segurança (resumo do modelo de ameaça)

- **Ativos:** valores de remuneração, despesas e comprovantes; conteúdo clínico de todos os casos.
- **Fronteiras:** navegador → Edge (sessão, atestado) → banco (audiência, RLS).
- **Abusos considerados e mitigação verificada:** Financeiro lendo prontuário (negado por perfil nas funções clínicas, provado com vínculo forçado); vínculo concedido a conta Financeiro (o dono da concessão de vínculo só enxerga destinatário profissional/administrador); profissional sem marca, família ou marcado fora do vínculo lendo financeiro (negado e auditado); conversão por não Administrador, da própria conta, de conta sem marca ou com vínculo (negada e auditada); catálogo vazando e-mail ou campo clínico (contrato `.strict()` na Edge e chaves conferidas na prova SQL); sessão antiga com o perfil anterior (encerrada na conversão, provada).
- **Residual:** conta de acesso gerenciado não é convertível nesta fatia (recusada). A corrida conversão × concessão de vínculo foi fechada por ordem de trava e pelo gatilho, mas não exercitada com duas sessões concorrentes. A capacidade `consultar_pacientes_vinculados` segue no payload da sessão do Financeiro (não autoriza nada sozinha; as leituras de caso negam por perfil). Login por senha não coberto.

## Base para a fatia 8 (sem implementar)

Decisões do dono de 04/12 (rodada 3): pagamento da família em modelo misto (mensalidade do acompanhamento mais avulsos: turnos ou sessões extras); repasse por turno ou sessão realizada (já existe); NF registradas com anexo nos dois sentidos (Francescato → família; profissional → Francescato); a família não vê nada financeiro no Portal. A fatia 8 deve usar a mesma audiência (P2) e o mesmo catálogo por nome (P3), no esquema `financeiro`, com versão, autor e auditoria (`contrato_familia`, `recebimento`, `nota_fiscal`), o comprovante no mesmo balde privado com política financeira e nenhum caminho do Portal da família.

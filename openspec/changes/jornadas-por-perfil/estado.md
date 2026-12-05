# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

Mudança aberta só com documentação: proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria de jornadas e das decisões do solicitante de 04/12/2026. Nenhuma fatia desta mudança foi iniciada.

## Última tarefa concluída

- Nenhuma tarefa de `tasks.md` concluída.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## J3 · Central da Edilaine (PR #220, branch `claude/jornadas-central-atencao`)

- **Onde está:** 1.1 a 1.5 e B1/B2 (16, 17) concluídas e ativadas localmente em 05/12/2026 (`verificar:ativacao` exit 0). Falta: CI verde e, para o merge, migration remota + publicação da agregadora + variáveis `NETLIFY_ASSINATURA_ROTA_*` dos dois caminhos, com autorização. Migration renumerada para `20261208100000`.
- **Evidências:** prova SQL `testar-central-atencao-local.sh` 1/1 ok (motivos positivos e negativos, X 7→10, pendência resolvida, Profissional só com vínculo, indicadores recusados a Profissional e Família, revogação, auditoria negada, grants estreitos, ponto de extensão J9 com e sem EXECUTE, carga por CM e retorno à família). Prova conectada na pilha local → `CENTRAL_CONECTADA_OK` (Administradora, Profissional e Família a 390/1440; motivo abre a seção; falha dos indicadores não apaga a atenção; X alterado pela Configuração; linha do CM abre a carteira filtrada; revogação recusa).
- **Decisões aplicadas:** X padrão 7 (1 a 90). "Registro" = evolução da equipe vigente no Diário ou turno encerrado; relato da família não conta. "Família sem retorno" = relato vigente com retorno pedido sem evolução vigente com audiência familiar respondendo. Encerrados e transferidos fora. Instante civil por `statement_timestamp()` em São Paulo. `plano_vencido` entra pelo ponto de extensão `operacao.motivos_atencao_extensao` quando J9 instalar `operacao.planos_vencidos(uuid[])` e conceder EXECUTE a `ffcmapp_central_atencao_owner`.
- **Revisão independente (05/12/2026):** aprovado com ressalvas, sem bloqueantes. Corrigidos: turno noturno (aberto há menos de 24 h segue em andamento; "não encerrado" = aberto há mais de 24 h), nome de caso que não decifra vira "Nome indisponível" sem derrubar o bloco, resumo da carteira não é mais buscado na Home da Administradora, fuso de `tarefa_atrasada`, cast protegido por `case`, rótulo "Casos cadastrados", níveis de título, coluna "Pendência vencida" visível no celular, testes de pendência vencida na carga e de atestado de outra operação. Regra de "registro" confirmada pela coordenação e registrada no design §1. Ficam como nota: substituto temporário na carga (J4), regra de família sem retorno também nos indicadores B2, `motivos_atencao` chamada nas duas leituras (medir antes de otimizar).
- **Limitações:** a Configuração segue `netlify` na tabela; na bancada a tela foi provada contra o domínio `configuracao-sistema` da agregadora (a função Node exige pool com DNS e CA). Produção precisará das variáveis `NETLIFY_ASSINATURA_ROTA_*` dos dois caminhos novos (sem publicação nesta fatia).

## J15 e J16 (05/12/2026, branch `claude/pwa-tom-por-perfil`)

- J16 5.1 e 5.2: guia `docs/projeto/tom-por-perfil.md` e textos da família (Portal, agenda e recados, relatórios, atualizações, objetivos, dados do paciente, relato do Diário, erros por `web/tom-familia.ts`). Textos obrigatórios intocados. Regra de negócio inalterada. 5.3 segue contínua.
- J15: casca, manifesto, cores e imagens da casca offline provados em Chromium (`scripts/prova-celular/pwa-instalavel.mjs`). 4.1 (instalar em iPhone e Android reais) continua bloqueada por falta de aparelho.

## Próximo passo

- Onda 1: J3 e J8 já despachados pela coordenação. Seguem J9 (2.x), J15 (4.1) e J16 (5.1).

- Benchmark de 05/12/2026 (PR `claude/jornadas-benchmark-specs`): FR-114 a FR-123 e tarefas 16 a 25, só documentação. `openspec validate jornadas-por-perfil --strict` resultou em "Change 'jornadas-por-perfil' is valid" (05/12/2026). B1 e B2 (tarefas 16 e 17) estendem a J3 e são candidatos a domingo, 07/12, só se ficarem prontos com prova e revisão. B3 a B10 seguem nas ondas 2 a 4.

## Bloqueadores

- J5 depende do merge de J2 (#214).
- J12a, J12b e J12c dependem da frente J7 (perfil Financeiro) provada.
- As provas conectadas locais dependem da tarefa 0.2 (bancada servindo todas as rotas).

## Decisões vigentes nesta mudança

- D1 a D5 e as decisões 1 a 20 de 04/12/2026, listadas em `design.md`.
- Defaults da coordenação de 04/12/2026 (design): X = 7 dias; agenda local absorvida por J5; avulsos lançados pelo Financeiro com sugestão do realizado; valor por sessão na mesma tabela do turno; passos do tour rascunhados para revisão.
- Relatório mensal com rascunho escrito por IA, revisado e publicado pelo CM, com prompt restrito ao publicável do caso (decisão complementar de 04/12/2026, design §9).
- Substituem: "sem periodicidade obrigatória de revisão" (`plano-cuidado-objetivos`), a exclusão de cobrança, mensalidade e contrato (`financeiro-despesa-e-repasse`) e a agenda com origem no Google (`agenda-e-carteira`).

## Pendente de confirmação do solicitante

- Aprovação dos passos do tour por perfil, depois do rascunho (tarefa 15.1).
- Validação jurídica do catálogo de termos (B8) e escolha e licença dos instrumentos (B9), antes de dados reais.

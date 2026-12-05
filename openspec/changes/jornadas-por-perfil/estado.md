# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

Mudança aberta só com documentação: proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria de jornadas e das decisões do solicitante de 04/12/2026. Nenhuma fatia desta mudança foi iniciada.

## Última tarefa concluída

- Nenhuma tarefa de `tasks.md` concluída.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## J3 · Central da Edilaine (branch `claude/jornadas-central-atencao`)

- **Onde está:** 1.1 concluída (migration `20261205600000_central_atencao.sql` e prova SQL).
- **Evidência 1.1:** `pnpm run verificar:banco scripts/testar-central-atencao-local.sh` → 1/1 ok (Administradora vê todos; ordem por motivos e motivo mais antigo; X 7→10 muda a marcação; pendência resolvida sai; Profissional só o caso com vínculo, outro caso e indicadores recusados e auditados; revogação retira; família recusada; grants estreitos; X fora de 1–90 recusado pelo banco).
- **Decisões aplicadas:** X padrão 7 (1 a 90), editável em Configuração pelo catálogo existente (versão e auditoria já vigentes). "Registro" = evolução da equipe vigente no Diário ou turno encerrado; relato da família não conta. "Família sem retorno" = relato vigente com retorno pedido e sem evolução vigente com audiência familiar respondendo. Casos encerrados e transferidos não pedem atenção. `plano_vencido` ausente até J9.
- **Evidência 1.2:** `GET /api/operacao/atencao` e `/indicadores` no domínio `operacao` da agregadora; vitest da rota (200 com nome projetado e sem envelope, 403 da RPC, 401 sem sessão/usuário, 422 fora do contrato, campo extra do banco não atravessa) e simulador de roteamento verdes. Produção precisará das duas variáveis `NETLIFY_ASSINATURA_ROTA_*` novas na publicação (não feita).
- **Evidência 1.3:** Central em React no lugar de "Seu dia" para a Administradora (hero, atalhos, "Pedem atenção" com motivos que abrem a seção exata, "Operação hoje" com casos por situação/etapa e turnos). Testes de componente e de casca verdes; dois testes antigos da Home do admin foram adaptados à Central (mesmo objetivo: remontagem na troca de perfil e prioridade dos avisos).
- **Próximo:** 1.4 conferir o ajuste de X na tela de Configuração; 1.5 ativação.

## Próximo passo

- Onda 1: J3 e J8 já despachados pela coordenação. Seguem J9 (2.x), J15 (4.1) e J16 (5.1).

## Bloqueadores

- J5 depende do merge de J2 (#214).
- J12a, J12b e J12c dependem da frente J7 (perfil Financeiro) provada.
- As provas conectadas locais dependem da tarefa 0.2 (bancada servindo todas as rotas).

## Decisões vigentes nesta mudança

- D1 a D5 e as decisões 1 a 20 de 04/12/2026, listadas em `design.md`.
- Defaults da coordenação de 04/12/2026 (design): X = 7 dias; agenda local absorvida por J5; avulsos lançados pelo Financeiro com sugestão do realizado; valor por sessão na mesma tabela do turno; passos do tour rascunhados para revisão.
- Substituem: "sem periodicidade obrigatória de revisão" (`plano-cuidado-objetivos`), a exclusão de cobrança, mensalidade e contrato (`financeiro-despesa-e-repasse`) e a agenda com origem no Google (`agenda-e-carteira`).

## Pendente de confirmação do solicitante

- IA na redação do relatório mensal (v1 sem IA; a coordenação vai perguntar).
- Aprovação dos passos do tour por perfil, depois do rascunho (tarefa 15.1).

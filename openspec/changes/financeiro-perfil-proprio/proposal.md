# Proposal

## Why

A auditoria de jornadas de 04/12/2026 (`francescapp-jornadas-2026-12`, item 3) mostrou que a pessoa do financeiro é hoje uma conta **Profissional** com a marca `habilitado_financeiro`. Desde a regra de 02/12/2026 (vínculo por caso no financeiro), ela precisa de vínculo com cada caso para ver a despesa, e esse vínculo abre Diário, Anamnese, Plano, Meu turno e Tarefas. Isso contradiz a separação entre dinheiro e prontuário decidida em 17/11/2026. Ela também recebe a lateral clínica inteira e consulta valores digitando o identificador (UUID) do profissional.

Em 04/12/2026 o dono decidiu (D1): **Financeiro vira perfil de conta próprio**, com escopo só financeiro em todos os casos, sem acesso clínico e sem exigir vínculo com o caso.

## What Changes

- Novo perfil de conta `financeiro` em `public.usuario` e `identidade.concessao_equipe`, aceito no convite de equipe (Google Workspace) e na sessão.
- A audiência financeira passa a valer para o perfil `financeiro` em **todos os casos**, como o Administrador: valor por turno, despesa com comprovante e apuração de repasse. A marca do profissional continua valendo, presa ao vínculo, até a conversão.
- O perfil `financeiro` fica fora de Diário, Anamnese, Plano, Saúde, Meu turno, Tarefas e Carteira **no banco** (listas fechadas de perfil das funções clínicas) e **na interface** (lateral própria, rota desviada).
- Catálogo de equipe e casos **por nome** para as listas de escolha (`GET /api/financeiro/catalogo`), sem dado clínico.
- Conversão de conta profissional marcada em conta do Financeiro como **ação do Administrador** (`POST /api/financeiro/concessoes/:concessao_id/conversao`). Nenhuma conta de produção muda sozinha.
- Lateral própria da conta do Financeiro: Valor por turno, Despesas do caso, Apuração e Como funciona.

### Fora deste recorte

- Recebimentos das famílias, contrato/mensalidade e notas fiscais (fatia 8). Ver `design.md — Base para a fatia 8`.
- Login por senha (acessos gerenciados, `funcao`) para a conta do Financeiro: o convite é por Google Workspace, como a audiência financeira já exigia. Fica registrado como pendência.
- Alterar a capacidade de sessão (`consultar_pacientes_vinculados` segue no payload dos perfis não administradores); a frente de sessão é outra e a autorização clínica não depende dela.

## Capabilities

### Modified Capabilities

- `financeiro-do-cuidado`: audiência financeira por perfil de conta próprio (FR-094).

## Impact

Uma migration (`20261205100000`) mais a de grants de teste (`20261205100100`), com ensaio sobre a referência de produção e reversão em `supabase/drafts`. Duas rotas novas no domínio `financeiro` da agregadora `api`. Não autoriza deploy, migração remota nem conversão de contas reais.

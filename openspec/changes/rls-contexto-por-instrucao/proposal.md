## Por que

Com carteira grande, a Lista, a Central e a Ficha ficam lentas por **execução**, não por planejamento (medição do #292). Perfilando com 200 casos fictícios (`pg_stat_statements.track = all`), a causa apareceu: as 20 políticas FOR SELECT de `cadastro.paciente`, uma por owner de domínio, chamam `identidade.contexto_acesso_vigente(false)` direto no USING, de 3 a 6 vezes cada. As 8 políticas de apoio da carteira já usavam `(select contexto_acesso_vigente(false) ->> …)`, que já era elegível a InitPlan, e ficam fora da mudança (revisão do #293).

Sem o embrulho `(select …)`, nas consultas das RPCs (laços aninhados com o sinal operacional por caso), o PostgreSQL revalidava a sessão inteira **a cada linha lida**: ~6 consultas (`auth.sessions`, `identities`, `identidade.sessao` e outras), ~1–1,5 ms por linha. O resumo da Administradora com 200 casos fazia 600 dessas chamadas.

## O que muda

- Migration `20261214650000_rls_contexto_uma_vez_por_instrucao.sql`: cada `identidade.contexto_acesso_vigente(false)` dessas 20 políticas vira `(SELECT identidade.contexto_acesso_vigente(false) AS contexto)`, avaliado uma vez por instrução (InitPlan), conforme a prática do Supabase para funções em RLS.
- Lista fechada das 20 políticas: nome, tabela e número de chamadas conferidos antes da troca.
- Asserção de contagem e de que nenhuma política do banco fica com a chamada direta.
- Só o USING muda. Papéis, comandos e predicados ficam iguais.
- A função não lê a linha e, com `p_admitir = false`, só lê.
- **Janela de revalidação:** a decisão de contexto passa a valer para a instrução inteira. Uma sessão expirada ou removida no Auth no meio de **uma** instrução só é vista na instrução seguinte; antes, podia ser vista na linha seguinte. As travas compartilhadas da função (sessão local, usuário, concessão) seguem até o fim da transação, e as políticas mantêm as próprias checagens de sessão por linha. Toda leitura nova reavalia. A prova revoga entre leituras e confere que a seguinte já não vê nada.
- **Escrita:** os WITH CHECK não mudam. O USING dessas políticas também vale para DML que precisa de SELECT (`RETURNING`, `ON CONFLICT`, leitura com trava). Esses caminhos são cobertos pela bateria RLS existente (todas as provas `*_producao` e `verificar:banco --todos`), executada no HEAD.

## Requisitos

- Sem mudança de autorização: mesmas linhas visíveis por papel e perfil, provado linha a linha sobre o esquema de produção.
- Bateria RLS existente inteira sem mudança (`verificar:base-producao` com todas as provas `*_producao` e `verificar:banco --todos`).
- **Reversão:** a troca inversa nas mesmas 20 políticas, exercitada pela prova. Sem dado a migrar.

## Fora deste PR (listado para o próximo)

Outras funções chamadas direto em políticas, no esquema com todas as migrations:

| Função | Chamadas diretas | Políticas | Volatilidade | Onde | Observação |
|---|---|---|---|---|---|
| `auth_privado.sessoes()` | 23 | 21 | STABLE | `cadastro.paciente` | Dentro do EXISTS correlacionado com a linha; candidata a embrulho |
| `auth_privado.jwt()` | 23 diretas, 12 embrulhadas | 21 | STABLE | `cadastro.paciente` | Candidata a embrulho |
| `identidade.cadastro_gerenciado_proprio(…)` | 5 | 5 | **VOLATILE** | `cadastro.paciente` | Conferir se depende da linha; embrulho ou STABLE |
| `auth_privado.uid()` | 5 diretas, 969 embrulhadas | 3 | STABLE | `auditoria.evento`, `operacao.turno_execucao_*` | Embrulhar |
| `cadastro.case_manager_atual(…)` | 7 | 7 | **VOLATILE** | revisão de plano, relatório mensal, plano de crise e outras | Recebe o caso da linha; avaliar STABLE |
| `cadastro.cm_gere_equipe`, `gere_caso`, `cm_pode_*`, `cm_ve_vinculo` | 1–7 | 1–7 | STABLE | `acesso_paciente`, `paciente` e outras | Recebem a linha; o custo é inerente, otimizar só se medir |

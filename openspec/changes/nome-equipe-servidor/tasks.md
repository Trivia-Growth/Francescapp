## 1. Parte 1 — banco, Edge das listas de permissão e convite

- [x] 1.1 Levantamento: onde o nome existe, quem lê, RPCs/Edge de cada lista e fluxo de convite (proposal.md)
- [x] 1.2 Migration `20261219200000_nome_equipe.sql` (coluna, opt-in `com_nome` nas três listas, convite com nome) e reversão `supabase/drafts/rollback_20261219200000_nome_equipe.sql`. Após a revisão: correção movida para a parte 2, locks mínimos e `lock_timeout` 2 s, reversão com begin/commit e guardas
- [x] 1.3 Prova SQL sobre o esquema de produção (`scripts/testar-nome-equipe-producao-local.sh`): compatibilidade, nome nas três listas, convite, precedência, negativas (Profissional, Financeiro, Família), acesso direto, reversão conferida (duas vezes) e reaplicação
- [x] 1.4 Contratos e Edge: AAD `nome` só para `identidade.concessao_equipe`; convite exige nome; Plano de crise e Financeiro aceitam `?com_nome=1`; composição da Equipe pronta para `com_nome`. Vitest: cifra (vetor antigo), contratos, preparação do convite, Financeiro e Plano de crise
- [x] 1.5 Front: campo Nome no convite; nome em cima e e-mail embaixo em Quem aprova plano de crise e Quem vê o financeiro; Aprovadores (`identificarAprovador`, linha e catálogo) já priorizam o nome quando ele chegar; assistente "Dar acesso a alguém" repassa o nome
- [x] 1.6 Capturas antes/depois (convite, Plano de crise, Financeiro) e revisão independente (aprovada com ressalvas; ajustes reconferidos e aprovados)
- [x] 1.7 Ativação: `verificar:pr` (selo), `verificar:ativacao`, `verificar:banco --todos` e roteiro "Como testar" (evidência em `estado.md`)

## 2. Parte 2 — depois do #349 (Equipe)

- [ ] 2.1 `entrada-concessoes-equipe-nativa.ts` aceita `com_nome`; `listarProfissionais` pede o nome; Equipe mostra nome em cima (Aprovadores já consome)
- [ ] 2.2 Migration da correção (RPC, papel e policies de `d7242a60`), rota de correção do nome na Equipe (contrato, composição atestada, Edge) e tela "Editar nome" da Administradora, com provas positivas e negativas
- [ ] 2.3 Capturas antes/depois de Equipe e Aprovadores
- [ ] 2.4 `rotulo` do catálogo sem `nomeDeEmail` quando não há nome (revisão do #355, achado 7)
- [ ] 2.5 Nome recusa também `U+2028`/`U+2029` (`\p{Zl}`/`\p{Zp}`) (reconferência do #355, N1)

## 3. Produção (cada passo exige autorização do dono)

- [ ] 3.1 Parte 1 (decisão da coordenação: vai sozinha): migration remota, depois Edge (`concessoes-equipe`, `habilitacao-plano-crise`, `financeiro`, agregadora `api`), depois site — roteiro em `estado.md`
- [ ] 3.2 Reversão, se preciso: site → Edge → `rollback_20261219200000_nome_equipe.sql`

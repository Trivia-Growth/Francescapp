# Estado — bff-ficha

**Atualizado em:** 06/12/2026 · **Branch:** `claude/bff-ficha-servidor` (fatia 1, servidor; a especificação está no PR #277) · **Por:** Claude (worker Orca, item 32)

## Onde está

Fatia 1, lado do banco, implementada e provada sobre o esquema de produção: `api.tela_ficha` e `api.tela_ficha_blocos` (migration aditiva `20261214150000_tela_ficha.sql`, interruptor `ffcm.telas.ficha.perfis` nascendo vazio). A rota na Edge (tarefas 3.x) vai num PR seguinte, depois do prefixo `/api/telas/*` (#276). Nada em produção.

## Última tarefa concluída

- `tasks.md` 1.1, 1.2, 2.2 e 2.3 (2.1 ajustada, ver design "Ajustes da implementação").
- Evidência 1.1 (matriz das rotas por bloco, por perfil, com eventos): `supabase/tests/tela_ficha_matriz_producao.sql` → `TELA_FICHA_MATRIZ_OK`. Confirma a decisão 6: Administradora lê todos os blocos de qualquer caso, menos `tarefas`; CM e Profissional só no caso com vínculo, sem `situacao`; Profissional sem vínculo e Financeiro recusados em todos (Financeiro recebe 401 em Etapas); família só nos rastros familiares (etapa, linha do tempo, documentos, plano). Cada chamada grava exatamente um evento do bloco, além dos de sessão.
- Evidência 2.3: `supabase/tests/tela_ficha_producao.sql` → `TELA_FICHA_OK` e `TELA_FICHA_GRANTS_OK`. Paridade de dados e de eventos com as rotas por bloco para Administradora (caso com e sem vínculo), CM e Profissional; uma admissão de sessão por pedido; D5; bloco negado só no bloco; recusa do caso (Profissional sem vínculo, outro caso, caso inexistente, Financeiro) com um evento sem id do caso e nenhum bloco; família 401; vínculo revogado entre dois pedidos; atestado ausente, de outra operação, de outra entrada e expirado; sessão divergente, encerrada e usuário inativo; nomes inválidos; interruptor do perfil; interruptores de serviço da Edge; grants (funções internas sem EXECUTE para anon/authenticated/service_role; owner sem BYPASSRLS e sem escrita além da auditoria). Mutação: com o portão de vínculo removido, a prova falha (`TELA_FICHA_RECUSA_CASO`).
- Revisão independente (subagente, eixos padrões e especificação, diff `origin/main...91ccb7f1`): PASS com ressalvas, sem bypass. Tratado: fixture com documentos (versões, removido, indisponível), contato, retrato e evento real do acompanhamento; prova de dados não vazios; concessão revogada; Financeiro sem nenhuma chamada a `tela_ficha_bloco`; exceção num bloco isolada (rede `erro`, anamnese ok, sem evento da rede); spec e design ajustados (paridade em vez de extração, serviço desligado sem evento, cabeçalho sem evento próprio). Mutações conferidas: portão de vínculo e filtro de documentos removidos fazem a prova falhar. Sem tratar: sessão gerenciada (`contexto_acesso_vigente`) não exercitada pela fixture.
- `pnpm run verificar:base-producao` (todas as migrations novas e todas as provas `*_producao`): rc=0.
- Medição local no banco (`supabase/tests/tela_ficha_medicao.sql`, mediana de 9 rodadas, VM com carga ~10): abertura completa da ficha, Administradora 184 → 47 ms, Profissional 160 → 46 ms; chamadas RPC 11 → 2; `contexto_acesso_vigente` 25–28 → 0; verificações de atestado 9 → 2; eventos de auditoria 26 → 14 (12 de bloco + 2 de sessão). Fora da medição (Edge): cada uma das 11 chamadas antigas também fazia `getUser` e uma transação do cofre.

## Próximo passo

- Este PR (#279) sai só com o banco, dormente (interruptor vazio), decisão da coordenação de 06/12/2026.
- PR seguinte, depois que o prefixo `/api/telas/*` (#276) estiver na `main`: tarefas 3.1 a 3.3, rota na Edge. Documentos chegam com compartilhamento `carregando` e o estado é buscado sob demanda no bloco Documentos, sem atrasar a abertura nem fixar `indisponivel`.

## Dívida registrada

- **Unificação das projeções (aceita pela coordenação em 06/12/2026, com condição).** A tela repete a regra e a projeção de cada bloco das rotas antigas. Guarda: `supabase/tests/tela_ficha_producao.sql` (paridade por perfil e bloco) e `tela_ficha_matriz_producao.sql` rodam em todo PR e push no job `verificar-banco` da CI (passo "Ensaio sobre o esquema de produção", `verificar:base-producao`, que executa todas as provas `*_producao.sql`, não só as do diff). Mudança numa rota antiga sem a mesma mudança na tela quebra o build. Pagar na etapa "autenticação num lugar só": uma função de projeção por bloco, chamada pela rota e pela tela.

## Bloqueadores

- Registro da rota `/api/telas/*` na tabela de encaminhamento depende da frente que migra o `netlify.toml` para regras por prefixo (o teste da agregadora exige regra para todo domínio).
- `verificar:banco` não cobre estas provas: elas rodam no `verificar:base-producao` (esquema real), que passou.

## Decisões vigentes nesta mudança

- Dono, 06/12/2026: BFF = Edge `api`, uma chamada por tela; token de 15 min validado localmente com renovação; revogação pode levar até 15 min.
- Coordenação, 06/12/2026: uma admissão de sessão no banco por pedido (revogação imediata na tela); família na mesma rota, fatia 2; auditoria por paridade, sem registro extra.
- Implementação: ver design, "Ajustes da implementação (fatia 1, servidor)".

## Pendente de confirmação do solicitante

- Nenhuma.

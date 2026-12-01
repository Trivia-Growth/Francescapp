# Dívida conhecida: a cadeia de migrations não aplica do zero pela ordem do nome

Registrada em 01/12/2026. Decisão da coordenação: é dívida registrada, não bloqueio. A base
dos testes de banco que precisam do estado de produção é o esquema real de produção
(`supabase/referencia/producao`), com as migrations novas aplicadas por cima
(`scripts/local/base-producao.sh`). O `verificar:migrations` impede inversões novas.

## O que quebra

`scripts/testar-cadeia-migrations-sem-superusuario-local.sh` aplica todas as migrations, em
ordem de nome (a mesma do `supabase db push` e do `db reset`), num banco novo e sem
superusuário. Hoje ela para em `20261124160000`. Por isso está em
`scripts/local/esperado-falhar.txt`: a falha não reprova o `verificar:banco`, e passar reprova
até a linha sair de lá.

Causa: migrations criadas com número de data futura. Depois, migrations escritas mais tarde
receberam números menores e foram aplicadas em produção depois delas. Só duas inversões
quebram a aplicação do zero:

| Migration | Criada | Em produção, aplicada depois de | Efeito no banco novo |
|---|---|---|---|
| `20261124160000_segredos_integracoes_cofre_gerenciado` | 24/11 | `20261125020000_segredos_integracoes` (criada 18/11) e `20261125170000_acessos_consumidores_autenticacao` | concede a `ffcmapp_segredos_integracoes_owner`, que só a `20261125020000` cria. Se fosse tolerada, a `20261125020000` recriaria a versão antiga da função corrigida, e a `20261125170000` recusa o corpo pelo md5. |
| `20261124200000_acesso_caso_para_administrador` | 24/11 | `20261125170000_acessos_consumidores_autenticacao` (criada 19/11) | a `20261125170000` confere o md5 de `operacao.conceder_acesso_paciente_privado` e encontra a versão já alterada: `FONTE_AUTENTICADOR_DIVERGENTE`. |

Com essas duas aplicadas na ordem de produção
(`supabase/referencia/producao/ordem-ajustada.txt`), as 258 migrations aplicam do zero sem
superusuário: `FFCM_CADEIA_ORDEM=producao scripts/local/pg.sh sh
scripts/testar-cadeia-migrations-sem-superusuario-local.sh` termina com
`CADEIA_COMPLETA_SEM_SUPERUSUARIO_OK: 258 migrations`.

Consequência prática: `supabase db reset` e branch de preview do Supabase, que aplicam por
nome, não montam o banco. Produção não é afetada, porque já tem tudo aplicado. Corrigir de vez
exige renumerar e fazer `supabase migration repair` remoto, que precisa de autorização.

Também faltava `vault.update_secret` no stub de Vault da fixture de bootstrap. A
`20261124160000` usa essa função, e o Vault real a tem. Agora ela entra no stub.

## O esquema da cadeia × o de produção

`scripts/local/comparar-esquema-producao.sh` aplica a cadeia na ordem de produção, restaura o
esquema de produção e compara os dois pelo mesmo inventário de catálogo
(`supabase/tests/inventario_esquema_local.sql`), nos esquemas `api`, `auditoria`,
`auth_privado`, `bloqueios_auth`, `cadastro`, `financeiro`, `identidade` e `operacao`.

Rodado em 01/12/2026: cadeia com 3.607 objetos, produção com 3.643, 108 linhas divergentes.

1. **Drafts aplicados à mão em produção, sem migration** (quase todas as linhas). Os
   arquivos são `supabase/drafts/20261112100000_servico_teste_bootstrap_lote.sql`,
   `20261116100000_preconcessao_google_teste.sql`, `20261116110000_servico_preconcessao_teste.sql`
   e `20261116120000_preconcessao_request_unico.sql`. Eles criam:
   - os papéis `ffcmapp_preconcessao_teste_owner` e `ffcmapp_servico_cofre_owner`, com grants
     de esquema e de coluna em `auditoria.evento`, `identidade.concessao_equipe`,
     `identidade.bootstrap_tecnico_controle`, `identidade.configuracao_auth_nativo` e
     `auditoria.operador_tecnico`;
   - a tabela `identidade.cofre_servico_teste_configuracao` e os grants de
     `ffcmapp_bootstrap_owner` em `operacao.lote_teste` e `operacao.configuracao_lote_teste`;
   - 17 policies;
   - as funções `identidade.preconcessao_google_teste`, `identidade.bootstrap_lote_servico`,
     `identidade.ler_cofre_servico_teste`, `operacao.fase_servico_teste` e
     `operacao.fase_servico_preconcessao_teste`;
   - em `auditoria.operador_tecnico`, as colunas `tipo`, `expira_em` e `posse_ativa` com os
     respectivos checks, e outro corpo para `auditoria.operador_tecnico_atual()`.

   **A `identidade.preconcessao_google_teste` em produção ainda recusa qualquer projeto
   diferente de `drdpuxcllpymtoskmuqv`.** O #117 corrigiu só o draft no repositório.
2. **Só na cadeia:** `api.consultar_sessao_nativa(uuid)` recebe `EXECUTE` para
   `ffcmapp_cancelar_preautorizacao_owner`, `ffcmapp_convite_familiar_owner` e
   `ffcmapp_familiar_owner` nas migrations, mas não em produção. A investigar.
3. **Forma, não conteúdo:** os checks de `cadastro.documento_pasta` diferem só nos parênteses
   da expressão impressa.

Configuração fora do banco, lida em produção na mesma data e diferente do repositório:

- Auth com `disable_signup: false`, enquanto `supabase/config.toml` tem `enable_signup = false`.
- PostgREST com `db_schema` `public,graphql_public,api`, enquanto o local expõe só `api`.

Essas diferenças precisam de decisão do dono antes de qualquer migration ou mudança remota.

# Estado — administrar-acessos-sistema

**Atualizado em:** 05/12/2026 · **Branch:** `claude/hmac-email-concessao` · **Por:** Claude (worker Orca 27)

## Onde está

Tarefa 4.4 implementada no PR desta branch. 4.3 (ativação em produção) segue aberta.

## Última tarefa concluída — 4.4

- **Defeito, provado em produção (só leitura):** `POST /api/acessos` reservava e criava o usuário Auth, mas `api.confirmar_acesso_gerenciado` era negado. As 4 reservas de teste batem com o HMAC de `ffcmapp.cifra.hmac-v1`; as 2 concessões existentes (técnica e Google) batem com `ffcmapp.hmac.email.v1`, a chave que `email_auth_hmac_nativo` e `email_google_hmac_nativo` usam. São segredos aleatórios distintos (`scripts/preparar-vault.mjs`).
- **Correção:** migration `20261208750000_hmac_email_concessao_vault` cria `identidade.hmac_email_concessao_vault(text)` (dona `ffcmapp_email_hmac_owner`, SECURITY DEFINER, EXECUTE só para `ffcmapp_vault_executor`), que devolve o HMAC, nunca a chave. O servidor a usa em `acessos-nativo.ts` (porta `hmacEmail`) e em `prepararConcessaoEquipe`. Concessões existentes, Vault e login do Administrador não mudam. A migration também repara reservas internas `reservado` sem concessão cujo usuário Auth traz o mesmo `ffcm_provisionamento_id`.
- **Fora do escopo, de propósito:** o convite familiar calcula e confere o próprio `email_hmac` com a chave geral nos dois lados (`registrar`/`ativar`), coerente entre si e travado no código.
- **Evidência:** `scripts/local/base-producao.sh supabase/tests/hmac_email_concessao_producao.sql` saiu 0 (`HM_FASE_A_REPARO_OK`, `HM_FASE_B_PRIVILEGIO_OK`, `HM_FASE_C_PONTA_A_PONTA_OK`). Vitest: `acessos-nativo`, `compor-acessos-nativo` e `preparar-concessao-equipe` com 17/17. `verificar:rapido` registrado no PR.

- **Revisão independente (segurança), 05/12/2026:** PASS, sem achado crítico/alto/médio. Baixos tratados: falha de decode da chave não sai mais como 22023 com fragmento do segredo (mensagem fixa 55000); comentário de privilégio corrigido (o oráculo sob a chave de e-mail é capacidade nova de `ffcmapp_vault_executor`, sem acesso à chave); operações reparadas listadas no NOTICE; prova cobre Google `aguardando_google` e interno além de `reservado` intocados. Limite aceito: nas linhas reparadas a conferência do banco não é independente do e-mail do Auth; o vínculo com o e-mail aprovado fica no servidor (decifra e compara antes de confirmar). Concessões Google `pendente` antigas falham fechado e devem ser revogadas e recriadas (produção não tem nenhuma). Sem teste de integração TS↔SQL real do cliente `calcularHmacEmailConcessao`; a prova real é a criação em produção após a publicação.

## Próximo passo

Revisão independente com foco em segurança, `pr-pronto`, CI e merge pelo dono. Depois, aplicar a migration e publicar a Edge `api` em produção (autorizado pela coordenação para o Orca 27) e retomar as quatro `operacao_id` de teste por `GET /api/acessos/operacoes/:id`.

## Bloqueadores

- A confirmação do e-mail interno exige OTP; o Auth de produção não tem SMTP próprio. Para as contas de teste, o código é obtido pelo Admin API (`generateLink`), conforme autorizado pelo dono.

## Decisões vigentes

- Caminho (1) da coordenação (05/12/2026): corrigir o produto; igualar segredos do Vault está vetado.

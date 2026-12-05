# Design — Orca 27

## Conta interna (defeito 1)

Caminhos considerados: (a) criar já confirmada pelo Admin e manter o OTP como prova de posse separada; (b) manter a conta não confirmada e pedir a definição de senha depois do código. (a) é o mais simples e não abre caminho novo: a posse do e-mail continua sendo exigida pelo banco antes de qualquer sessão de aplicação, e a senha é definida pela Administradora (que já a definia). (b) exigiria tela e rota novas de definição de senha com sessão OTP, que hoje nunca vira cookie de aplicação.

Efeito colateral aceito: o GoTrue passa a emitir token para a senha antes do código. A aplicação não admite (`api.admitir_sessao_interna_nativa` devolve nulo, a rota responde 401 e não grava cookie), e toda RPC de dados exige sessão de aplicação (`api.consultar_sessao_nativa`). Provado no SQL (`VF_SENHA_ANTES_DO_CODIGO_ADMITIDA`) e na prova conectada (passo 2).

## Acesso da família (defeito 2)

- **Alçada:** `cadastro.gere_caso(ator, paciente)` (J4a): Administradora ativa em todos os casos; profissional só se for CM atual (titular ou substituto vigente) com vínculo vigente. Conferida a cada pedido, inclusive na repetição.
- **Conta:** encontrada pelo HMAC do e-mail (`identidade.hmac_email_concessao_vault`, a mesma chave que o banco confere), só `funcao = 'familia'`, `estado = 'ativo'` (código confirmado), `public.usuario` família ativo e única. O navegador nunca envia id de conta.
- **Papel dono** `ffcmapp_vinculo_familia_owner` (sem login, sem BYPASSRLS): enxerga só contas e vínculos de perfil família; insere vínculo família com `concedido_por = ator`; revoga só preenchendo `revogada_em`, `revogado_por = ator` e motivo. Vínculo de profissional nunca é lido, criado nem fechado.
- **Idempotência:** `acesso_id` gerado pelo navegador por pedido; reenvio incerto reaproveita o id e responde `repeticao: true`; id revogado não reabre (`conflito_idempotencia`); duplicidade ativa é `conflito` (índice único `acesso_paciente_usuario_ativo_uq` fecha a corrida).
- **Recusas no envelope existente:** conta inexistente/inativa e vínculo de outro caso → `nao_encontrado` (404); já vinculada → `conflito` (409); sem alçada → `sem_permissao` (403). Sem código de erro novo.
- **Auditoria:** `api.listar_vinculos_familia`, `api.vincular_familia`, `api.revogar_vinculo_familia`, com rota, resultado e caso (o caso só é marcado quando a alçada foi confirmada).
- **Oráculo aceito:** quem gere um caso descobre se um e-mail tem conta Família ativa (precisa disso para vincular). Recusas são auditadas.

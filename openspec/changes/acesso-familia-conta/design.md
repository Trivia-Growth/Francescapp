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

## Revisão independente de segurança (05/12/2026, relatório em `/home/lucas/worktrees/rev-251-relatorio.md`)

Sem bloqueantes. Tratamento:

1. **Corrida na perda de alçada** — corrigido: gate preliminar sem trava (quem não gere o caso é recusado sem tocar na linha); depois a RPC trava a linha do caso (`for update` nas escritas, `for share` na lista), a mesma que a substituição de CM e a revogação de vínculo travam, e lê a alçada de novo.
2. **Motivo no evento de auditoria** — mantido como está: o motivo da concessão e da revogação fica cifrado na própria linha de `cadastro.acesso_paciente`, referenciada pelo `objeto_id` do evento; a recusa registra ação, rota, resultado e (quando a alçada existia) o caso. Sessão ausente ou alheia sai antes da auditoria, como em `api.meus_casos`.
3. **Sessão GoTrue antes do código** — corrigido: ao confirmar o código, a rota encerra todas as outras sessões Auth da conta (`signOut({ scope: 'others' })`) ANTES de ativar no banco (falha → 503 e nada é ativado) e repete depois da ativação. Resíduo aceito: uma sessão aberta por senha no intervalo de milissegundos entre os dois encerramentos, se o segundo falhar; abri-la exige saber a senha, que só a Administradora (que a definiu) e a pessoa conhecem. Provado na prova conectada (2b e 3b: JWT pré-código sem admissão nem sessão de aplicação; renovação recusada depois do código).
4. **Lista truncada** — corrigido: teto de 20 contas Família ativas por caso (`limite_vinculos` → `limite_excedido`); a lista traz 100 itens com as ativas primeiro, então todas as ativas sempre aparecem. Provado no SQL (`VF_TETO`).
5. **Colisão de UUID** — aceito como menor: só quem já gere o caso consegue sondar, a resposta não revela titular nem caso, e o `acesso_id` gerado no navegador é aleatório (UUID v4).

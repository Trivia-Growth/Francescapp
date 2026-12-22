# Tasks

- [x] 1.1 Migration `20261221100000_convite_familiar_link.sql`, reversão em `supabase/drafts/` e provas SQL `convite_familiar_link_producao.sql` e `convite_familiar_link_reversao_producao.sql` (RLS e grants, uso único, expiração, cancelamento, revogação, regeneração, teto, auditoria).
- [x] 1.2 Servidor: canal `link` no convite (registrar e reenviar), desativar link, validade na lista, rota pública de resgate, interruptores da Edge.
- [x] 1.3 Tela: diálogo do link (uma vez, copiar, validade, aviso), Novo caso e Acesso da família; página pública com `#c=`; cabeçalhos da página no `netlify.toml`.
- [x] 1.4 Prova conectada `scripts/e2e-conectado/convite-familiar-link.sh` (HTTP e tela a 390 e 1440 px).
- [x] 1.5 Selo `verificar:pr`, `verificar:ativacao` e CI (`verificar-ativacao`, `verificar-banco`) verdes no HEAD; PR fora de draft por `scripts/pr-pronto.sh`.
- [x] 1.6 Revisão independente de segurança (despachada pelo coordenador): `revisao-375.md` sobre `5781f9c4`, que libera o merge desligado com ressalvas.
- [ ] 1.7 Correções da revisão: achados 1 (ticket cifrado com o token), 2 (desativar com a Edge desligada) e 3 (chave do banco fecha o aceite); repetir banco, e2e, selo e CI.

# Proposal

## Why

Decisão do dono de 14/12/2026: o convite por e-mail real não tem SMTP e fica para depois (hoje a rota de convite responde 503 fora da bancada, porque só a caixa Mailpit local está liberada). A família precisa entrar mesmo assim. A Edilaine copia um link de convite e o envia pelo meio que já usa com a família (WhatsApp etc.).

## What Changes

- Novo canal `link` no convite individual do #348 (Novo caso e Acesso da família na ficha). O mesmo convite, a mesma pré-autorização, a mesma tentativa, o mesmo ticket selado, a mesma ativação e o mesmo cancelamento. Muda só a entrega.
- A Administradora vê o link UMA vez, com botão de copiar, validade efetiva e o aviso de que quem tiver o link entra como a família do caso. Pode gerar outro (o anterior deixa de abrir) e desativar.
- A página pública `/convite-familiar/` aceita `#c=<token>`, troca o token pelo ticket na rota nova `POST /api/auth/familiar/convite-link` e segue o fluxo existente (senha da conta nova ou entrada habitual da conta existente).
- Migration `20261221100000_convite_familiar_link.sql` com reversão em `supabase/drafts/`.
- Interruptores desligados por padrão: `ffcm.convite_familiar.link_ativo` (banco) e `FFCM_CONVITE_FAMILIAR_LINK_ATIVO` (Edge).

## Capabilities

### Modified Capabilities

- `identidade-e-convites` — FR-051/FR-052 ganham a entrega por link copiável, sem e-mail.

## Impact

Banco (tabela do link, teto de resgate, papel dono próprio, duas funções), Edge `auth` (rota de resgate) e `api` (rota de convites), página pública do convite, Novo caso e ficha. `netlify.toml` só ganha cabeçalhos da página (sem variável de assinatura nova; a rota nova cai no prefixo `/api/auth/*` existente).

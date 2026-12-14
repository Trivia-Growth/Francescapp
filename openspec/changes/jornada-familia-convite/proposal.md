# Proposal

## Why

No item LittleDev #59, Lucas aprovou em 13/12/2026 ligar a criação de um caso ao primeiro acesso do responsável. A Administradora já confirma Novo caso e seu repasse ao CM. A Ficha já permite vincular conta Família ativa pelo fluxo manual. As RPCs de convite, pré-autorização, ativação e materialização existem, mas o convite público e o envio permanecem bloqueados até prova de entrega e aceite.

## What Changes

- Em Novo caso e na administração do caso, permitir à Administradora conferir o e-mail e autorizar de modo explícito um convite individual. Enviar só após confirmar o cadastro existente e registrar a pré-autorização do caso.
- Em bancada, entregar e-mail neutro em caixa descartável, validar a prova de titularidade e abrir o portal do caso autorizado. Conta nova define a senha. Conta Família confirmada e elegível usa sua entrada habitual e mantém a senha.
- Mostrar à Administradora a situação efetiva do envio. Tratar resposta perdida, expiração, reenvio e cancelamento sem recriar o caso, repetir automaticamente entrega ou conceder um vínculo duplicado.
- Preservar o fluxo manual de conta Família existente, a tarefa do CM, as permissões do portal, o cadastro sem convite e a recusa publicada das rotas de convite. Cadastro familiar, pré-anamnese, documentos, equipe e primeiro plano ficam nas fatias seguintes.

## Capabilities

### Modified Capabilities

- `identidade-e-convites` — completa o recorte de FR-051, FR-052 e FR-054 que vai da confirmação de Novo caso ao primeiro acesso autorizado, com prova ponta a ponta em bancada. A recuperação de FR-053 segue independente.

## Impact

Novo caso, administração de convite, callback público, admissão Família, wrappers Edge/RPC existentes, testes locais e OpenSpec. A bancada usa Supabase Auth, PostgREST, PostgreSQL e a caixa Mailpit local com destinatários fictícios. Liberação de caixa externa, template definitivo, política operacional de entrega e eventual público em produção exigem decisão e prova separadas.

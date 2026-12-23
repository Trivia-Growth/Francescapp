# Estado da fila de acesso familiar

23/12/2026 · item 117 · base 19e58c55 · branch codex/117-pedido-acesso-familiar.
1.1 entregue localmente, desligada. Próximo passo 2.1. Versão 20261223121700 livre no histórico e worktrees locais, acima da última 20261223111900. Confirmar novamente na composição. Decisão e3147. Sem autorização para banco integrado, navegador, envio ou publicação.

## Evidência local

Base exata 19e58c55ea0c0200ddf2c34e08de1ef9b788c2b9 obtida de objetos locais, sem atualizar main ou origin/main. Worktree exclusivo em ~/worktrees/117-pedido-acesso-familiar. Node 22.23.5, pnpm 9.15.9, dependências offline.

- Com guarda-local e com-vez-js, Vitest minimal e silent passed-only passou em `supabase/functions/api/pedido-familiar.test.ts` (6) e `web/pedidos-familiares.test.tsx` (3). Cifra real com chaves efêmeras, casos fictícios, respostas de RPC e HTTP simuladas. O último focal HTTP exigiu completar a fixture com a sessão esperada e passou na repetição do arquivo.
- `deno check --config supabase/functions/deno.json --cached-only --frozen supabase/functions/api/pedido-familiar.ts`, `pnpm run verificar:rapido` (356 migrations únicas em ordem, ambiente, lint e typecheck), `pnpm exec openspec validate pedido-acesso-familiar --strict` e `git diff --cached --check` passaram. Biome focal passou também após o ajuste da fixture.
- Sem aplicação da migration. Permissões, concorrência, integração com o convite e renderização no navegador seguem sem prova. A revisão independente e a etapa 2.1 são bloqueadores para ativação. Sem envio, push ou PR.

## Roteiro de aceite pendente em ambiente local autorizado

1. Aplicar a migration aditiva sobre a base de referência com fixtures fictícias. Conferir 404 com interruptor desligado, acesso direto às tabelas negado inclusive a service_role e RPC sem atestado negada. Habilitar somente as chaves locais descritas no design.
2. Com F1 e F2 vinculados ao caso A, indicar pessoa@example.invalid no Portal, variando caixa e espaços, em paralelo. Esperar uma pendência, protocolos distintos, nenhum endereço em recibos, URL ou auditoria. Repetir F1 não duplica. Negar e-mail próprio e caso B sem vínculo.
3. Em Acesso da família, conferir a fila com Administradora e CM titular de A. Negar profissional comum, substituto, CM de B e sessão revogada. Trocar o titular e revogar o vínculo do autor selecionado entre leitura e decisão. A decisão obsoleta deve falhar mesmo após reconcessão.
4. Disputar aprovação e recusa em duas sessões válidas. Esperar só uma decisão auditada e no máximo um convite. Conferir recusa isolada sem efeito em Auth, convite, vínculo ou terceiros. Repetir com convite administrativo pendente e conferir que não foi substituído.
5. Aprovar como CM e, em outro pedido, como Administradora. Reabrir Acesso da família como Administradora, conferir Convites da família e copiar o link individual local. CM não gera link. Confirmar ausência de vínculo até aceite, expiração, revogação e uso único com conta fictícia nova e existente. Não enviar nada.

# Estado da fila de acesso familiar

23/12/2026 · item 117 · base 19e58c55 · branch codex/117-pedido-acesso-familiar.
2.1a preparada localmente sobre 7445a3fc1c240b6df2d6c80eabf844b5e925f1d9, sem ativação. Próximo passo 2.1b. Versão 20261223121700 livre no histórico e worktrees locais, acima da última 20261223111900. Confirmar novamente na composição. Decisões e3147 e e3205. Sem autorização para banco integrado, navegador, envio ou publicação.

## 2.1a · revisão e limites

Parecer independente revisao-117.md sobre 7445a3fc liberou a preparação. Sem grants novos, a RPC serializa o familiar entre casos e a inclusão com a decisão no caso. Cinco recibos pendentes de vínculos vigentes por familiar, vinte pendências únicas por caso. Retomar não consome vaga. Aprovar ou recusar libera a contagem. Sem carência. A negativa após sessão válida não grava alvo, e-mail ou digest. O Portal preserva o campo em falha recuperável. A revisão final na emissão continua administrativa, com aviso geral de origem possível, sem marcador por linha.

- Com Node 22.23.5 e pnpm 9.15.9, `scripts/local/guarda-local.sh scripts/local/com-vez-js.sh pnpm exec vitest run --reporter=minimal --silent=passed-only web/pedidos-familiares.test.tsx supabase/functions/api/pedido-familiar.test.ts` passou, 12 testes em 4,11 s. A Edge simulada e a tela confirmaram o erro genérico de limite. A contagem exige a prova SQL.
- `scripts/local/guarda-local.sh pnpm run verificar:rapido` passou em 140,45 s, com ambiente, 356 versões ordenadas, lint e typecheck. `pnpm exec openspec validate pedido-acesso-familiar --strict`, `git diff --cached --check` e `sh -n scripts/testar-pedido-familiar-producao-local.sh` passaram. O seletor estático de banco associou a migration à suíte focal.
- Preparadas as provas com dados fictícios e atestados assinados da fixture oficial. Incluem catálogo, acesso direto, chaves, alçadas, revogação, conflito, aceite, auditoria, duplicatas, retomada nos tetos, vaga após decisão e duas sessões com bloqueio observado para cada disputa. Sem execução SQL, navegador, selo, publicação ou envio.

### Correção da matriz após revisão de fd734d13

Corrigidos somente os delimitadores nas linhas 81, 126 e 129 de `pedido_familiar_producao.sql`. Sob guarda local, inspeção estática em Python confirmou os quatro pares de `$$` (8–78, 81–126, 129–236 e 239–336), sem delimitador interno, com aspas, parênteses, colchetes e blocos internos balanceados. Passaram `sh -n` do runner focal, seleção da suíte pela matriz, OpenSpec estrito e diff-check. Sem parser PostgreSQL disponível no runtime do projeto. A inspeção não valida a gramática PL/pgSQL nem executa as asserções.

Os tetos dependem de `READ COMMITTED` para a contagem após as travas enxergar a inclusão vencedora. Não há guarda de isolamento e `REPEATABLE READ` pode conservar uma visão anterior. A revogação é coberta em sequência. Falta disputar a RPC real de revogação com inclusão e decisão do mesmo autor em duas sessões. Se a revogação vencer, esperar `sem_permissao` sem novo pedido ou convite. Também falta a disputa com decisão liberando vaga. A observação por `pg_blocking_pids` não identifica o tipo da trava.

### 2.1b · primeira janela e correção da matriz

Em 23/12/2026, sobre fe4a5fdafbaa6a86c6f695a2abb2e4eaba62b78d, a única execução de banco falhou na focal (58 s) e na base automática, exit 1. Trava devolvida às 16:55:08 BRT. O recibo `recibo-117-fe4a5fda-banco.md` registra catálogo, reversão vazia e guardas, tetos, retomada, alçadas, revogação sequencial e conflito alcançados. Primeiro erro em `pedido_familiar_producao.sql`, linhas 303–304, reportado no fim do bloco (336), “sem vínculo antes do aceite”.

A asserção exigia zero antes do aceite. Sem convite ativado para D, a função de 20261219220002 registra negativa sem objeto e retorna exatamente `ok=false` e o mesmo `request_id`, sem `materializados`. O campo ausente tornava a comparação SQL nula mesmo sem vínculo. O log combinado não demonstrou qual era o estado do vínculo. A matriz agora verifica separadamente ausência de qualquer vínculo de D ou do ID reservado, resposta exata e auditoria da negativa. Mantém a ativação separada, uma materialização no caso pelo decisor correto e zero na repetição, como nas provas de convite.

Correção conferida apenas estaticamente sob guarda local, com comparação do trecho pós-aceite contra fe4a5fda, delimitadores, seletor, sintaxe do runner, OpenSpec estrito e diff-check. Sem nova execução de banco.

### Próxima janela e bloqueios

- Após novo repasse da Home do Devinho, reservar 5–10 min para uma chamada de `FFCM_BANCO_PARALELO=1 FFCM_TRAVA_ESPERA=0 pnpm run verificar:banco scripts/testar-pedido-familiar-producao-local.sh`. A reversão integra a focal e o verificador chama a base automaticamente. Não chamar nenhuma delas separadamente.
- A matriz corrigida, o aceite, o vínculo único, o uso único do link e a auditoria final do pedido ainda precisam de prova. A concorrência do item 117 não foi alcançada. Revisão do diff e roteiro conectado permanecem pendentes. Nada ativado.
- Produto. Confirmar tratamento definitivo de pendência sem autor e retenção. Por ora ela ocupa vaga do caso e só reaparece com recibo vigente. A revogação do autor não cancela convite aprovado. O teto foi decidido e não está pendente.

## Evidência local da 1.1

Base exata 19e58c55ea0c0200ddf2c34e08de1ef9b788c2b9 obtida de objetos locais, sem atualizar main ou origin/main. Worktree exclusivo em ~/worktrees/117-pedido-acesso-familiar. Node 22.23.5, pnpm 9.15.9, dependências offline.

- Com guarda-local e com-vez-js, Vitest minimal e silent passed-only passou em `supabase/functions/api/pedido-familiar.test.ts` (6) e `web/pedidos-familiares.test.tsx` (3). Cifra real com chaves efêmeras, casos fictícios, respostas de RPC e HTTP simuladas. O último focal HTTP exigiu completar a fixture com a sessão esperada e passou na repetição do arquivo.
- `deno check --config supabase/functions/deno.json --cached-only --frozen supabase/functions/api/pedido-familiar.ts`, `pnpm run verificar:rapido` (356 migrations únicas em ordem, ambiente, lint e typecheck), `pnpm exec openspec validate pedido-acesso-familiar --strict` e `git diff --cached --check` passaram. Biome focal passou também após o ajuste da fixture.
- Sem aplicação da migration. Permissões, concorrência, integração com o convite e renderização no navegador seguem sem prova. Sem envio, push ou PR.

## Roteiro de aceite pendente em ambiente local autorizado

1. Aplicar a migration aditiva sobre a base de referência com fixtures fictícias. Conferir 404 com interruptor desligado, acesso direto às tabelas negado inclusive a service_role e RPC sem atestado negada. Habilitar somente as chaves locais descritas no design.
2. Com F1 e F2 vinculados ao caso A, indicar pessoa@example.invalid no Portal, variando caixa e espaços, em paralelo. Esperar uma pendência, protocolos distintos, nenhum endereço em recibos, URL ou auditoria. Repetir F1 não duplica. Negar e-mail próprio e caso B sem vínculo.
3. Em Acesso da família, conferir a fila com Administradora e CM titular de A. Negar profissional comum, substituto, CM de B e sessão revogada. Trocar o titular e revogar o vínculo do autor selecionado entre leitura e decisão. A decisão obsoleta deve falhar mesmo após reconcessão.
4. Disputar aprovação e recusa em duas sessões válidas. Esperar só uma decisão auditada e no máximo um convite. Conferir recusa isolada sem efeito em Auth, convite, vínculo ou terceiros. Repetir com convite administrativo pendente e conferir que não foi substituído.
5. Aprovar como CM e, em outro pedido, como Administradora. Reabrir Acesso da família como Administradora, conferir Convites da família e copiar o link individual local. CM não gera link. Confirmar ausência de vínculo até aceite, expiração, revogação e uso único com conta fictícia nova e existente. Não enviar nada.

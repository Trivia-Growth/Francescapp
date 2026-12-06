## Por que

Diagnóstico de 05/12/2026 (lentidão e 503 depois do lote 3). O banco de produção roda numa Nano (plano Free, 434 MB) e entra em swap com a carga de uma ficha. Os 503 são `statement timeout` de 8 s. O dono decidiu manter o plano Free, então cada ida ao banco evitada conta.

Cada `/api/*` com cifra abre uma transação no Supavisor só para reler as mesmas chaves do Vault: `BEGIN`, papel, uma leitura por chave, atestado e `COMMIT`, ou seja, 4 + N idas e voltas. Desde 01/12 foram 6.205 leituras de `ler_chave_cifra_vault` e 2.996 de `ler_chave_atestado_vault`, com máximo de 1,9 s sob swap. Uma ficha dispara ~20 pedidos, e cada um repete essa transação.

## O que muda

- `carregarCofreNativo` guarda por 60 s, por isolate, o material derivado das chaves (cifra, atestador, cursor e chaves de idempotência).
  - A janela conta do início da leitura no Vault, pelo relógio monotônico, e limita a aquisição. O uso vai até o fim do pedido: no máximo ~210 s na Edge Free (60 s + 150 s de vida do worker), dentro dos 15 min aceitos pelo dono em 06/12/2026.
- A chave do cache é composta pelo **destino do banco** (usuário, host, porta e banco, sem senha) e pelas referências do ambiente: `key_id` ativa, mapa de cifra, HMAC, atestado e idempotência.
- **Escopo do módulo:** vale para todos os chamadores de `carregarCofreNativo`. Isso inclui as funções da Netlify mantidas para reversão e a composição da Agenda Google, que usa o cofre compartilhado ao lado da sua leitura de chave específica. Essa leitura continua direta e zera a cópia depois do uso.
- **Sem coalescência:** pedidos simultâneos com a entrada vencida podem ler o Vault cada um (versão simples, coordenação, 06/12/2026).
- **Falhas:** carga que falha não fica guardada. Falha ao decifrar ou ao abrir cursor descarta a entrada.
- **Chaves de idempotência:** são entregues em cópia a cada chamada.

## Fora do escopo

- Sessão, usuário, perfil, concessão e qualquer dado de caso: nada disso é guardado. A autorização continua no banco a cada pedido.
- Leitura de configuração. Já tem janela própria de 30 s (`configuracao-servidor.ts`).
- A leitura de chave própria da Agenda Google (`compor-agenda-google.ts`), que continua direta e zera a cópia após o uso.
- Pool do PostgREST e do GoTrue: é a opção C do diagnóstico, operacional, fora deste PR.

## Requisitos

Nenhum FR funcional muda. Preserva D-09 (falha pública sem causa), o fechamento por falha do cofre (`ErroCofreIndisponivel`) e a separação de papéis `ffcmapp_vault_executor` e `ffcmapp_atestado_vault_executor` na leitura.

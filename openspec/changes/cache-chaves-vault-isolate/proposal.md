## Por que

Diagnóstico de 05/12/2026 (lentidão e 503 depois do lote 3). O banco de produção roda numa Nano (plano Free, 434 MB) e entra em swap com a carga de uma ficha. Os 503 são `statement timeout` de 8 s. O dono decidiu manter o plano Free, então cada ida ao banco evitada conta.

Cada `/api/*` com cifra abre uma transação no Supavisor só para reler as mesmas chaves do Vault: `BEGIN`, papel, uma leitura por chave, atestado e `COMMIT`, ou seja, 4 + N idas e voltas. Desde 01/12 foram 6.205 leituras de `ler_chave_cifra_vault` e 2.996 de `ler_chave_atestado_vault`, com máximo de 1,9 s sob swap. Uma ficha dispara ~20 pedidos, e cada um repete essa transação.

## O que muda

- `carregarCofreNativo` guarda por 60 s, por isolate, o material derivado das chaves (cifra, atestador, cursor e chaves de idempotência).
- A chave do cache é composta só pelas referências do ambiente: `key_id` ativa, mapa de cifra, HMAC, atestado e idempotência.
- **Cargas simultâneas:** a mesma chave vira uma carga só. Ela é abortada quando todos os pedidos que esperam cancelam.
- **Falhas:** carga que falha não fica guardada. Falha ao decifrar ou ao abrir cursor descarta a entrada.
- **Chaves de idempotência:** são entregues em cópia a cada chamada.

## Fora do escopo

- Sessão, usuário, perfil, concessão e qualquer dado de caso: nada disso é guardado. A autorização continua no banco a cada pedido.
- Leitura de configuração. Já tem janela própria de 30 s (`configuracao-servidor.ts`).
- Composição da Agenda Google (`compor-agenda-google.ts`), que lê a chave por conta própria e a zera após o uso.
- Pool do PostgREST e do GoTrue: é a opção C do diagnóstico, operacional, fora deste PR.

## Requisitos

Nenhum FR funcional muda. Preserva D-09 (falha pública sem causa), o fechamento por falha do cofre (`ErroCofreIndisponivel`) e a separação de papéis `ffcmapp_vault_executor` e `ffcmapp_atestado_vault_executor` na leitura.

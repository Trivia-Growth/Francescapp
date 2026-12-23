## Context

A listagem de pré-autorizações do convite atual já alimenta a ação administrativa de copiar link. A fila termina nessa listagem. O CM não recebe token nem operação genérica.

## Goals / Non-Goals

Um endereço por pedido, uma decisão, recibos por vínculo. Sem cadastro de terceiros, aviso, retenção nova ou emissão automática.

## Decisions

Portal e Acesso da família → proxy → Edge com origem e sessão → RPC atestada, RLS forçada e papel sem login. A Edge usa o cofre existente e o UUID reservado ao futuro convite para cifrar o endereço e preparar os campos obrigatórios. O HMAC normalizado resolve duplicatas. A RPC compara o HMAC ao da conta autenticada para recusar o próprio endereço. Cada vínculo tem protocolo independente, distinto da chave da decisão. A fila apresenta um recibo vigente por pendência. A decisão referencia esse recibo, trava caso e pedido, revalida autor e alçada e insere convite pré-autorizado e auditoria na mesma transação. O índice do emissor protege contra criação concorrente.

## Risks / Trade-offs

- Alto impacto de troca de caso ou substituto decidir. Exigir sessão nativa, alcance e titularidade atual após trava. Revogação seguida de reconcessão não recupera o recibo.
- Alto impacto de exposição por consulta direta. Negar tabelas, exigir atestado curto, excluir e-mail de auditoria, URL e recibo. Apenas decisores recebem endereço para conferir o destino.
- Conflito com convite pendente preserva o convite e deixa o pedido sem aprovação. A recusa permanece disponível.
- Entrada desligada por configuração de banco. Validar concorrência, RLS e aceite integrado antes de ativação. Desligar a entrada preserva decisões e convites.

## Migration Plan

Aditiva 20261223121700, com interruptor de servidor `ffcm.pedido_familiar.ativo` inicialmente falso. Requer também Portal e link ativos no banco e as chaves de habilitação já exigidas por `conviteLinkAtivo` na Edge. Reutiliza o alcance de edição e o retrato mais recente do caso, excluindo encerrado e transferido como em Meus casos. A tela mostra até 25 recibos recentes e até 25 pendências mais antigas. Após cada decisão, a fila avança. Reabrir Acesso da família atualiza a lista administrativa sem descartar um link já exibido durante a decisão.

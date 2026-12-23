## Context

A listagem de pré-autorizações do convite atual já alimenta a ação administrativa de copiar link. A fila termina nessa listagem. O CM não recebe token nem operação genérica.

## Goals / Non-Goals

Um endereço por pedido, uma decisão, recibos por vínculo. Sem cadastro de terceiros, aviso, retenção nova ou emissão automática.

## Decisions

Portal e Acesso da família → proxy → Edge com origem e sessão → RPC atestada, RLS forçada e papel sem login. A Edge usa o cofre existente e o UUID reservado ao futuro convite para cifrar o endereço e preparar os campos obrigatórios. O HMAC normalizado resolve duplicatas. A RPC compara o HMAC ao da conta autenticada para recusar o próprio endereço. Cada vínculo tem protocolo independente, distinto da chave da decisão. A fila apresenta um recibo vigente por pendência. A decisão referencia esse recibo, trava caso e pedido, revalida autor e alçada e insere convite pré-autorizado e auditoria na mesma transação. O índice do emissor protege contra criação concorrente.

A primeira página autorizada do Portal pode indicar `pedidos_acesso_disponiveis: true` no contrato HTTP. A RPC do feed não muda. A Edge exige canal de link configurado e lê as duas chaves de servidor de pedido e link juntas, sem reutilizar o cache de 30 segundos. O feed já exige Portal ativo. A indicação é omitida em falha, ausência de chave ou espera superior a 500 ms. Esse limite local restringe a espera adicional do feed, sem cancelar a consulta de configuração já iniciada. O cliente carrega o cartão só com indicação positiva e escopo confirmado. Cada operação continua sujeita à autorização e aos interruptores da própria RPC. Antes de ligar a chave, conferir compatibilidade das versões do cliente que validam estritamente a resposta do feed.

## Risks / Trade-offs

- Alto impacto de troca de caso ou substituto decidir. Exigir sessão nativa, alcance e titularidade atual após trava. Revogação seguida de reconcessão não recupera o recibo.
- Alto impacto de exposição por consulta direta. Negar tabelas, exigir atestado curto, excluir e-mail de auditoria, URL e recibo. Apenas decisores recebem endereço para conferir o destino.
- Conflito com convite pendente preserva o convite e deixa o pedido sem aprovação. A recusa permanece disponível.
- Entrada desligada por configuração de banco. Validar concorrência, RLS e aceite integrado antes de ativação. Desligar a entrada preserva decisões e convites.

## Migration Plan

Aditiva 20261223121700, com interruptor de servidor `ffcm.pedido_familiar.ativo` inicialmente falso. Requer também Portal e link ativos no banco e as chaves de habilitação já exigidas por `conviteLinkAtivo` na Edge. Reutiliza o alcance de edição e o retrato mais recente do caso, excluindo encerrado e transferido como em Meus casos. A tela mostra até 25 recibos recentes e até 25 pendências mais antigas. Após cada decisão, a fila avança. Reabrir Acesso da família atualiza a lista administrativa sem descartar um link já exibido durante a decisão.

## Revisão de 7445a3fc e decisão e3205

Na inclusão, depois de conferir o vínculo inicial, a RPC serializa o autor entre casos por trava transacional sobre o UUID e trava a linha do caso para atualização antes da sessão familiar e do vínculo. As decisões já travam o mesmo caso. No isolamento padrão READ COMMITTED a leitura seguinte vê a transação vencedora. As chaves únicas continuam valendo. Não há promoção de trava compartilhada. A retomada do mesmo recibo dispensa contagem. Cada novo recibo consome uma das cinco vagas do familiar somadas nos vínculos vigentes. Só a nova pendência consome uma das vinte vagas do caso. Ambos os tetos retornam o mesmo erro 429. As decisões liberam vagas, sem carência. O limite visual de 25 recibos permanece. Ao repetir, o protocolo retomado entra na resposta mesmo se for mais antigo.

O pedido sem autor vigente segue pendente e conta no teto do caso, mas sai da fila e não pode ser decidido. A reconcessão não restaura o protocolo. Outra solicitação vigente para o endereço pode gerar novo recibo na mesma pendência. A perda de vínculo depois da aprovação não cancela a pré-autorização. O recibo informa a decisão, não o acesso atual. A Administradora faz a revisão humana final ao emitir o link. A listagem alerta sobre a possível origem familiar em geral, sem indicar origem por linha ou ampliar a leitura da fila. Continuam em aberto o tratamento definitivo de pedidos sem autor e a retenção.

Após a validação da sessão, negativas de negócio gravam ator, operação, resultado e request, sem alvo, caso, endereço ou digest. Em conflito, a subtransação desfaz a decisão antes do evento negativo. Falhas anteriores à validação e chaves desligadas não geram evento de pedido. O rascunho de reversão só admite esquema vazio e entrada desligada no ensaio descartável. Se houver dados, manter a chave desligada e preservar esquema, trilha, recibos e convites.

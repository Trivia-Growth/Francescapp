## Context

A listagem de pré-autorizações do convite atual já alimenta a ação administrativa de copiar link. A fila termina nessa listagem. O CM não recebe token nem operação genérica.

## Goals / Non-Goals

Um endereço por pedido, uma decisão, recibos por vínculo. Sem cadastro de terceiros, aviso ou emissão automática.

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

### Encerramento e retenção (e3473)

O vínculo vigente é a concessão original com `revogada_em` nula. Inativação de conta sem revogação não equivale à baixa do vínculo. A revalidação de atividade e perfil na fila e na decisão continua obrigatória.

A revogação canônica trava caso e vínculo. Na transição para revogado, um gatilho remove os recibos daquele vínculo mesmo com a entrada desligada. A baixa serializa pelo caso em uma chave própria, sem voltar à trava do autor. Em READ COMMITTED, depois de aguardar, lê os recibos remanescentes. Havendo outro vínculo, preserva a pendência. Sem recibos, exclui o pedido. Apenas se ainda estava pendente, grava em `auditoria.evento` a ação `pedido_familiar.encerrar_sem_vinculo`, que codifica o motivo, com caso, identificador do pedido, ator da revogação, resultado e campos técnicos obrigatórios. A transação desfaz também a baixa se a auditoria falhar. Reentrada posterior ganha identificadores novos. Uma reconcessão não recupera recibos.

Na transição para aprovado ou recusado, o gatilho com privilégios do chamador limpa endereço, HMAC, motivos, digests, identificador reservado do acesso e data original. A restrição de tabela rejeita retenção residual. Apenas na aprovação o gatilho primeiro copia os valores da linha travada ao convite individual, sob RLS e correspondência integral. Conflito desfaz a transição. O estado, caso e chave interna permanecem para os recibos dos vínculos vigentes, que mantêm protocolo, data e chaves relacionais. A última baixa elimina também esse restante sem reclassificar a decisão. O convite aprovado é independente. O preflight de reversão identifica sua origem pela auditoria mesmo depois da exclusão do pedido.

O papel sem login da baixa não tem leitura do destino, dos protocolos ou do convite. Só o gatilho da tabela canônica executa a função privilegiada. A RPC não recebe DELETE nem novas colunas de UPDATE. O descarte é lógico nas tabelas ativas e não altera a política de backups da plataforma.

A Administradora faz a revisão humana final ao emitir o link. A listagem alerta sobre a possível origem familiar em geral, sem indicar origem por linha ou ampliar a leitura da fila.

Após a validação da sessão, negativas de negócio gravam ator, operação, resultado e request, sem alvo, caso, endereço ou digest. Em conflito, a subtransação desfaz a decisão antes do evento negativo. Falhas anteriores à validação e chaves desligadas não geram evento de pedido. O rascunho de reversão só admite esquema vazio e entrada desligada no ensaio descartável. Se houver dados, manter a chave desligada e preservar esquema, trilha, recibos e convites.

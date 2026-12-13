# Estado — jornada-familia-convite

**Atualizado em:** 13/12/2026. **Item:** LittleDev #59, primeira fatia. **Base:** `5311347d9ef51fa2e9e3f728a0a60b0df00893bf`. **Branch:** `codex/jornada-familia-convite-59`, worktree exclusiva `/home/lucas/worktrees/jornada-familia-convite-59` no host `lucas-trivia-dev`.

## Checkpoint e evidência

1.1. As duas provas existentes passaram sob `ffcm-banco`, com imagem PostgreSQL de produção sem rede e clusters descartáveis. `scripts/testar-convite-familiar-local.sh` cobre pré-autorização, ativação sem provisionamento, reenvio e recusa. `scripts/testar-jornada-familiar-local.sh` cobre admissão, vínculo, carteira, caso alheio, sessão inválida, revogação e grants. O log local está em `test-results/item-59/recorte-reaproveitavel-sql.log`. Auth, Vault e atestado usam fixtures nessas provas. A saída zero ainda não demonstra conexão HTTP, caixa local ou recebimento externo.

A rodada curta foi devolvida ao #57 e #48, recibos `msg_906ff17335e7` e `msg_fe4f5b6022a3`. A proposta e as evidências foram comunicadas à coordenação antes de implementar.

## Próximo passo

Preparar as dependências restritas à bancada, sem retirar os gates publicados. O link precisa unir o token Auth ao convite e à tentativa vigente. Conta ativa Família não recebe redefinição de senha. A próxima rodada de banco, pilha e Chromium será combinada em série com #48. O desenvolvimento posterior de etapas da família, equipe e primeiro plano fica fora desta mudança.

1.2. O Vitest focal do adapter de caixa passou 9/9. Cobre recusa antes da rede fora do loopback/porta de prova, flag isolada, destinatário externo, link de outra origem, mensagem neutra, recibo obrigatório e resultado de transporte incerto sem repetição automática. O HTTP da caixa ainda usa dublê nessa prova. A guarda corrigida usa só a configuração já catalogada, exige loopback e porta 55421 do Auth e entrega somente a endereços fictícios `.test`. O primeiro push foi recusado por dois nomes não catalogados, removidos antes do novo ensaio do adapter. A abertura do draft #348 foi confirmada. O commit com a integração ainda depende da validação conectada.

## Implementação em validação

PR draft [#348](https://github.com/Trivia-Growth/Francescapp/pull/348), com a base confirmada. O ticket usa a cifra autenticada do cofre. A consulta interna de vigência bloqueia tickets cancelados antes de usar a credencial nativa, e a RPC repete a verificação sob trava antes de ativar. Contas Família gerenciadas continuam na admissão interna por senha. O acesso é materializado pelo vínculo autorizado do caso.

A rodada local focal inicial passou 12 testes de guarda, caixa simulada, ticket e recusa do caminho publicado. A bancada SQL de referência expôs dependências da fixture e um grant ausente da consulta de sessão dos wrappers de convite. As correções preservam os grants públicos e exigem repetição da prova afetada. A leitura visual e o recebimento pela caixa descartável permanecem em validação. A entrega via API local do Mailpit não comprova SMTP externo ou qualquer envio de produção.


O ensaio de banco selecionado passou 1/1 sobre o esquema de referência com a sequência de migrations da main. A prova exercita a reserva, a mesma tentativa repetida, o isolamento de caso, o vencimento, a troca de perfil, a prechecagem interna, a revogação e a materialização separada. A conta nova foi exercitada com uma senha temporária fictícia, como o GoTrue v2.198.0 faz durante `verifyOtp`. A rodada por HTTP com GoTrue e Mailpit registrou 403 antes dessa correção e 200 depois, em contas fictícias distintas. O teste Chromium mais recente saiu 75 ao aguardar `ffcm-testes`. Prova integral de interface no candidato e pareceres independentes seguem pendentes.

A interface de Novo caso, a gestão de destinatário e o encaminhamento do login foram incluídos no candidato. O Chromium a 390 px comprovou Novo caso, e-mail inválido antes do envio, resposta repetida, listagem autorizada, mensagem recebida na caixa e abertura da página de confirmação. A versão anterior da condição SQL recusou a ativação depois de o Auth gerar a senha temporária, corrigida e confirmada pelo HTTP local em seguida. Ficam abertas as tarefas 2.1 a 3.2 até completar os cenários de interface e a revisão. Capturas parciais e registros estão em `test-results/item-59/relatorio.md`.

## Correções solicitadas no parecer sobre 3bef946a

A migration de correção é `20261219059001_reconciliar_convite_familiar.sql`. Ela preserva vínculos manuais na admissão, confirma o contexto da revogação sob trava e restringe a repetição de ativação à mesma sessão. A conta confirmada aceita o ticket no login habitual. A conta nova com OTP consumido e sem conclusão pode receber nova tentativa explícita para a mesma conta. Novo caso usa o recibo da mesma reserva para retomar o convite sem repetir o cadastro. As provas da revisão foram atualizadas. O candidato corrigido ainda precisa da rodada de banco e Chromium reservada depois de #48 e #57.

`verificar:rapido` e a validação estrita do OpenSpec passaram. A rodada focal de quatro arquivos passou 17/17 e o arquivo de retomada de Novo caso foi repetido após a inclusão dos dois cenários de recibo, com 6/6. A fixture verifica que o recibo de outra reserva não envia convite e que a reserva correta envia uma vez após o reconhecimento, mantendo um único POST de cadastro.

## Releitura de 508c8113 e nova validação

No HEAD público `508c8113`, `verificar:banco` passou a suíte afetada 1/1 em 54 s e a matriz de referência com 117 arquivos terminou com código zero. Essa rodada antecede a migration `20261219059002_serializar_materializacao_familiar.sql`. O parecer independente apontou três situações ainda abertas: ordem de travas na concorrência com a concessão manual, isolamento da pré-autorização que perde elegibilidade e envio indevido ao reconhecer outro recibo.

A nova migration trava todos os casos candidatos antes da conta e recompõe o conjunto de convites sob trava. A elegibilidade é conferida por tentativa na materialização e na política RLS. A prova SQL acrescentada usa duas conexões autenticadas no PostgreSQL descartável. A casca vincula o envio ao recibo efetivamente reconhecido e limpa a intenção ao observar divergência ou trocar a sessão. A prova de dois recibos falhou em `508c8113` com um convite indevido e passou com a correção. Passaram 29 testes nos três arquivos focais de cadastro e 9/9 no arquivo de recuperação após acrescentar os cenários de mudança de caso e resposta após saída.

Banco, GoTrue, API Mailpit e Chromium 390/1440 deste delta aguardam a janela após o #57. O gate publicado continua fechado. SMTP externo, rota hospedada e releitura do novo HEAD ainda pendem.

O #57 devolveu a sua janela às 14h08. A base pública passou a `8675660bbcb18e21dab286b8d06cbcb554bcdcf4` com o item #351. Os oito arquivos alterados tratam de permissões e aprovadores e não se sobrepõem ao diff do convite. A branch incorporou essa base. A sequência das migrations do convite permanece `20261219059000`, `20261219059001` e `20261219059002`.

No `c8f001b8`, o banco passou 1/1 e a matriz de 118 arquivos terminou com código zero. A prova com duas conexões verificou ordem, concessão manual preservada, tentativa inelegível auditada e admissão interna após materializar o outro caso. A primeira espera de Chromium saiu 75 sem adquirir recurso. A rodada seguinte capturou Novo caso, a confirmação de endereço e o portal em 390 px pelo GoTrue e Mailpit reais da bancada, mas parou na contraprova que chamava a rota legada desabilitada. O roteiro revisado usa a rota ativa, liga a flag do portal somente na fixture descartável e exige leitura permitida da mesma sessão antes das recusas. Seguem pendentes a repetição 390/1440 e a releitura do resultado.

Em `f88c6c98`, o Chromium de 390 px confirmou o portal próprio com HTTP 200 e o portal alheio com 403 pela rota ativa. O cancelamento devolveu 503 antes das RPCs. A leitura da rota já consumia o JSON e a composição Edge tentava clonar o corpo lido. A regressão mostrou 503 no código anterior e 401 de autenticação prevista após reconstruir apenas método, URL, cabeçalhos e sinal. O teste do gate publicado também passou. O roteiro conectado agora verifica que revogar o convite encerra o acesso concedido e que a mesma sessão ainda pode ler um portal com vínculo independente. O #57 recebeu vaga 2 e slot 1 de volta antes desta correção, e a nova rodada conectada aguarda reserva.

A rodada de `67549775` pegou vaga 2 e slot 1 e compilou o web. O Docker retornou 125 no bind loopback da caixa Mailpit em 55424 antes do GoTrue/Chromium exercerem o roteiro. A pilha foi descartada, as portas foram fechadas e o repasse do Plano foi comunicado. Separadamente, o pre-push apontou a ausência de `fonte` no dublê do Vitest, corrigida só na fixture. A perda do vínculo cancelado e a continuidade do vínculo independente ainda aguardam novo ensaio conectado em 390 e 1440 px.

O roteiro preserva 55424 porque a API Edge e a leitura de prova usam essa porta fixa do contrato local. Passa a identificar uma ocupação antes de compilar sob o slot 1 e a conferir de novo antes de iniciar o Mailpit. A checagem só inspeciona sockets e contêineres.

A branch incorporou a `main` pública `b472af09b6c7fe4b201afc46bb328b1d3ce81a59` com os estilos do #354. Os arquivos trazidos pela base ficaram fora do delta próprio do convite. O código da Edge, o esquema de referência, as migrations, as fixtures e o roteiro do convite são os mesmos de `ae8f47b9`. A nova rodada GoTrue/Mailpit/Chromium será registrada no SHA composto, após a devolução de Fotos #48 e antes de Agenda #62. O gate publicado continua fechado.

Com a cessão da vaga 2 pelo #57 e a confirmação do slot 1 por Fotos, o composto `6fc8023b` rodou em bancada. Em 390 px, a Administradora cadastrou, autorizou e recebeu o recibo de envio; a pessoa fictícia confirmou o endereço, criou senha e abriu seu portal. A rota ativa recusou o caso alheio. Após o cancelamento, o portal original perdeu acesso e o vínculo independente permaneceu disponível na mesma sessão. Em 1440 px, o primeiro **Continuar** deixou Nome desabilitado e o roteiro saiu 1 antes do novo cadastro. O log e as capturas de 390 px estão em `test-results/item-59/chromium-6fc8023b`. As travas e a pilha foram devolvidas.

As duas larguras usam a mesma Administradora e a barreira é persistida por conta. A reserva confirmada em 390 px é encerrada no primeiro **Continuar** de 1440 px, que entrega o recibo a reconhecer. O roteiro agora espera os dois estados e as respostas reais, confirma que o formulário só libera após o reconhecimento e repete essa sequência após abortar a resposta do POST salvo em 1440 px. O convite deve corresponder ao caso realmente registrado e só pode ser enviado após o reconhecimento desse recibo. Esse delta é de prova e ainda requer a rodada 390/1440 em nova janela. O resultado anterior não tinha trace de rede. Permanecem pendentes a releitura, a topologia hospedada e o recebimento em caixa externa.

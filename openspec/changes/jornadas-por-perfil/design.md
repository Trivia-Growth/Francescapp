# Design

## Contexto

A base é a auditoria de 04/12/2026 (item Orca 27) na `origin/main` `c90a3448`: pilha local, cinco contas fictícias e 343 registros de clique. [Relatório](../../../docs/processo/jornadas-por-perfil-04-12-2026.md)

Fatos do código que condicionam o desenho:

- **Perfis de sessão:** `perfilSchema` conhece só `administrador`, `profissional` e `familia`. O Case Manager é `cadastro.acompanhamento_caso.responsavel_usuario_id` sobre perfil Profissional. O perfil Financeiro próprio está na frente J7.
- **Escala e turnos:** já existem (`turno_escala_passagem`, `/turnos/escala`, `/turnos/atual`). A leitura consolidada é a da frente J2.
- **Avisos no app (FR-072):** existem só para a equipe (`cadastro.aviso_leitura`, `/api/avisos`).
- **Publicações à família:** são manuais (`/api/pacientes/:id/publicacoes-familia`), com tipos `identidade`, `compromisso` e `recado`.
- **Transcrição de áudio (FR-010):** existe em `transcricao-audio-relato`, com interruptor desligado por padrão.
- **Busca por nome sem acento:** existe no servidor da lista rica. Os nomes são cifrados, e a busca precisa reaproveitar esse mecanismo.

## Decisões do solicitante (04/12/2026)

| # | Decisão | Fatia |
|---|---|---|
| D1 | Financeiro é perfil próprio: só financeiro, sem clínico, sem vínculo | J7 (em andamento) |
| D2 | Recebimentos, contrato e NF entram. NF como registro com anexo | J12 |
| D3 | O CM responsável gere acesso da família, equipe e exportação dos seus casos | J4 |
| D4 | A agenda nasce no sistema (escala + compromissos). O Google é espelho opcional | J5 |
| D5 | A Edilaine lê Anamnese, escala e ficha de plantão de qualquer caso, com auditoria | PR #215 |
| 1 | Primeira tela da Edilaine: casos que pedem atenção | J3 |
| 2 | Avisos à família só dentro do app | J8 |
| 3 | Registro do profissional: rápido (voz para texto + modelo por tipo) e formulário completo | J10 |
| 4 | Revisão do plano com cadência por caso, padrão mensal, com lembrete | J9 |
| 5 | Pede atenção = pendência vencida, plano vencido, família sem retorno ou nenhum registro há X dias (X ajustável pela Edilaine) | J3 |
| 6 | Avisos à família: resposta ao relato, compromisso novo ou alterado, documento publicado, plano revisado | J8 |
| 7 | Agenda do caso: CM e profissionais do caso criam e alteram. A família pede remarcação e o CM confirma | J5, J6 |
| 8 | Central da Edilaine: abaixo dos casos em atenção, só indicadores de operação, sem financeiro | J3 |
| 9 | A família paga mensalidade mais avulsos (turnos ou sessões extras) | J12 |
| 10 | Repasse por valor por turno ou sessão realizada | J12 |
| 11 | NF registradas com anexo, nas duas direções | J12 |
| 12 | A família não vê o financeiro no Portal | J12 |
| 13 | "Meus casos" do CM ordenado por atenção | J4 |
| 14 | O profissional vê os compromissos dos colegas do mesmo caso, só horário e tipo | J5 |
| 15 | Remarcação pela família com antecedência mínima de 24 h | J6 |
| 16 | Relatório mensal: rascunho escrito por IA a partir dos registros do mês, que o CM revisa e publica (complemento de 04/12) | J11 |
| 17 | Tour de 5 a 8 passos no primeiro acesso de cada perfil, com destaque e primeira ação | J13 |
| 18 | Busca global: caso, pessoa, documento, compromisso, respeitando o acesso | J14 |
| 19 | App instalável (PWA) | J15 |
| 20 | Tom por perfil | J16 |

## Decisões técnicas

### 1. Regra de atenção num único lugar

Uma função `operacao.motivos_atencao(p_paciente_ids uuid[])`, `security definer` e com o gate de alcance do chamador, devolve os motivos por caso: `pendencia_vencida`, `plano_vencido`, `familia_sem_retorno` e `sem_registro`, com a data de referência de cada um.

- A Central da Edilaine (J3) e "Meus casos" (J4) consomem a mesma função. A ordenação é por número de motivos e depois pelo motivo mais antigo.
- X vem de `ffcm.atencao.dias_sem_registro`, inteiro no catálogo administrado, com padrão de 7 dias, editável em Configuração. A exposição é `servidor`.
- `plano_vencido` só entra quando J9 existir. Antes disso, o motivo fica ausente, não falso.
- "Família sem retorno" é o relato familiar com pedido de retorno da coordenação ainda sem retorno publicado.
- "Registro" é registro da **equipe**: evolução vigente (publicada ou retificada) no Diário ou turno encerrado do caso. O relato da família não zera o contador, porque já tem motivo próprio ("família sem retorno") e um caso em que só a família escreve não pode deixar de pedir atenção com a equipe calada (confirmado pela coordenação em 05/12/2026; levado ao solicitante na revisão de sábado).
- Casos encerrados e transferidos não pedem atenção. As datas são civis de São Paulo, pelo instante da instrução (`statement_timestamp()`).
- Ponto de extensão: `operacao.motivos_atencao_extensao` lê `operacao.planos_vencidos(uuid[])` quando J9 a instalar e conceder EXECUTE ao owner da Central, sem reescrever `motivos_atencao`.
- Não é avaliação clínica. A interface repete o aviso já usado no sinal operacional.

### 2. Alcance do Case Manager

O gate "responsável vigente" vale para os casos em que o usuário é `responsavel_usuario_id` vigente, ou substituto temporário vigente (`substituicao-temporaria-case-manager`). Ele é acrescentado às RPCs de acesso da família, equipe do caso e exportação. A Administradora continua alcançando todos. Profissional não responsável continua negado. O gate fica no banco, não na casca.

Decisões da coordenação de 05/12/2026 (J4):

- **Responsável e vínculo andam juntos.** No banco, responsabilidade (`cadastro.case_manager_atual`) não implica vínculo (`cadastro.acesso_paciente`), e a substituição declara que não concede acesso (FR-037). "Meus casos" e a Gestão do caso exigem as duas coisas: responsável vigente (titular ou substituto vigente) **e** vínculo vigente. A Administradora continua com tudo. A fonte única é `cadastro.gere_caso(usuario, paciente)`. Responsável sem vínculo nos dados é inconsistência a mostrar à Administradora para corrigir o vínculo, sem conceder acesso (pendência abaixo).
- **Exportação restrita (revisão do dono, 06/12/2026).** Exportar o caso, confirmar a entrega e listar as exportações passam a ser só do CM responsável vigente (titular ou substituto vigente, com vínculo) e da Administradora; a profissional com vínculo que não gere o caso é recusada no banco, com a recusa auditada. Substitui a decisão de 12/11/2026 e a da coordenação de 05/12/2026 ("exportação não muda"). Migration `20261214700000`, J4c.
- **Corte em duas fatias.** J4a: gate único, "Meus casos" e Gestão do caso com Acesso da família (listar, pré-autorizar e cancelar) e Exportação. J4b: Equipe do caso pelo CM (barreira, conceder, revogar e listas), reaproveitando o mesmo gate.
- **Contratos com J3 e J9.** "Meus casos" chama `operacao.motivos_atencao(uuid[])` (J3) e `operacao.proximas_revisoes_plano(uuid[])` (J9) só se existirem e se o owner de J4 tiver EXECUTE; antes disso o campo fica ausente, nunca falso. Quem entrar depois concede o EXECUTE pelo owner da função (as duas ordens de merge provadas localmente).
- **Convite familiar segue desligado.** As rotas do convite e das pré-autorizações continuam atrás do gate fixo `integracaoComprovada = false`. A J4a amplia o gate no banco (pré-autorizar, cancelar, listar) e a Ficha mostra a seção ao CM responsável, com a mesma indisponibilidade honesta que a Administradora vê hoje. Registrar o convite continua só da Administradora até a integração ser comprovada.

### 3. Compromisso do caso e reconciliação com a agenda local

`cadastro.compromisso_caso` é versionado e append-only, como o modelo de FR-089. Campos:

| Campo | Conteúdo |
|---|---|
| `paciente_id` | caso do compromisso |
| `tipo` | catálogo administrado: sessão, consulta, visita, reunião |
| `profissional_usuario_id` | profissional responsável |
| `inicio`, `fim` | horário |
| `local_ou_modalidade` | onde ou como acontece |
| `audiencia` | `equipe` \| `equipe_e_familia` |
| `situacao` | `previsto` \| `cancelado`. A realização usa FR-024 |
| `motivo`, `autor`, `versao` | registro de quem alterou e por quê |

A leitura para profissionais do caso que não são o responsável projeta só `inicio`, `fim` e `tipo` (decisão 14).

`agenda-local-e-lembretes`, compromisso local por pessoa titular, é absorvida por J5 (default da coordenação de 04/12/2026): o compromisso local vira compromisso do caso, e os lembretes viram avisos no app. Não há tabela paralela para o mesmo compromisso.

O espelho Google é uma tarefa posterior e opcional. Nada em J5 depende dele.

**Implementação da J5 (05/12/2026).** A versão é a linha de `cadastro.compromisso_caso_versao`; a cabeça `cadastro.compromisso_caso` fixa o caso. Ambas são append-only por gatilho. Recortes desta fatia, para confirmar com o solicitante:

- Tipos e modalidades são catálogo fixo no banco (`sessao`, `consulta`, `visita`, `reuniao`; `presencial`, `online`, `telefone`). Administrar o catálogo fica para quando houver pedido.
- `local_ou_modalidade` virou modalidade fechada mais local opcional cifrado pela Edge (AAD `cadastro.compromisso_caso_versao`/`local`, registro = id do compromisso, para que o aceite de remarcação copie o envelope sem perder o local).
- Alteração manual não pede motivo. O motivo registrado é o do pedido de remarcação aceito (`pedido_remarcacao_id` na versão).
- Quem gere o caso (Administradora, CM titular ou substituto vigente com vínculo) cria para qualquer profissional vinculado e altera qualquer compromisso do caso. O profissional sem gestão agenda só para si e altera só os seus. O colega do caso vê início, fim, tipo e situação, e não altera.
- O cancelamento é uma versão com `situacao = cancelado`. A família continua vendo o compromisso futuro como cancelado, para que o aviso de alteração leve a algo explicável.
- A família não recebe o nome do profissional (a projeção familiar não decifra nomes de equipe).
- Alterar um compromisso com pedido aberto encerra o pedido como `expirado`: a família vê o novo horário. Se a alteração tirar o compromisso da audiência familiar, o pedido expira sem aviso à família (para confirmar com o solicitante).
- A menos de 24 horas o Portal não oferece o pedido e orienta a falar com a equipe pelo Diário; o banco recusa com `conflito` o pedido fora do prazo ou repetido.

**Fronteiras da J5/J6.** Mesma composição da Agenda: o navegador chama a agregadora `api` com cookie e `x-sessao`; a Edge valida o DTO, cifra o texto livre e assina a entrada com atestado de 30 s; a RPC `security definer` (`ffcmapp_compromissos_caso_owner`, sem login e sem bypass de RLS) revalida sessão nativa, perfil, vínculo vigente, gestão do caso e interruptor, e audita permitido e negado. A projeção elege a versão vigente antes de filtrar audiência, então retirar a audiência familiar retira o compromisso e o aviso. O pedido da família é recusado no banco a menos de 24 h do início, e há no máximo um pedido aberto por compromisso (índice parcial). Riscos considerados: profissional sem vínculo ou de outro caso tentando ler ou gravar pela API (recusado e auditado); colega tentando ler o conteúdo ou alterar (projeção mínima e recusa); família de outro caso ou sem acesso (recusada; o familiar legado sem vínculo perde a sessão); envelope forjado por chamada direta à RPC (só afeta o próprio registro e falha fechado na leitura, que omite o texto); reenvio e corrida (ids do cliente, recibo idempotente e trava consultiva por compromisso).

### 4. Agenda da família sem digitação manual

Compromisso futuro com `audiencia = equipe_e_familia` aparece no Portal (o cancelado aparece marcado como cancelado, recorte da J5) (`/api/familiar/pacientes/:id/portal`). As publicações manuais do tipo `compromisso` continuam lidas durante a transição e deixam de ser oferecidas à equipe quando J5 estiver ativa.

### 5. Remarcação

`cadastro.pedido_remarcacao` guarda compromisso, família solicitante, sugestão opcional de horário, motivo e estado (`aberto` \| `aceito` \| `recusado` \| `expirado`).

- O pedido é recusado no banco quando `inicio - now() < 24 h`. A mensagem orienta a falar com a equipe pelo Diário.
- O CM aceita gerando nova versão do compromisso, ou recusa com motivo.
- Cada desfecho gera aviso familiar (J8).

### 6. Avisos familiares

Estende o modelo de FR-072 com `audiencia = familia` e quatro tipos: `retorno_relato`, `compromisso`, `documento_publicado` e `plano_revisado`.

- Os avisos são derivados das fontes publicadas, não de uma fila de mensagens.
- A família vê o sino no Portal.
- Abrir o sino não registra ciência (regra já vigente em `pwa-e-avisos-no-app`).

Na J8, o sino e a central pertencem ao acompanhamento aberto. A implementação usa o mesmo
interruptor do Portal e os interruptores do Diário e dos Documentos. O contador parte da
mesma projeção da lista, paginada por data com desempate estável. Cada marca é vinculada à pessoa
e à versão da origem em `cadastro.aviso_leitura`. J5 e J9 vão ligar as fontes de compromisso
e de revisão do plano a essa projeção.

A J5 fornece `operacao.compromissos_avisos_familia(uuid)` com `origem_id uuid`,
`versao integer` e `instante timestamptz`. A projeção da J8 usa SQL estático quando a
assinatura existe e `ffcmapp_portal_familia_owner` tem `EXECUTE`. A própria função da J5
confere seu interruptor, o vínculo e a audiência da versão vigente.

A J9 fornece `operacao.revisoes_plano_publicadas(uuid)` com `origem_id uuid`,
`versao integer` e `instante timestamptz`, respeitando o vínculo e a publicação vigentes.
A projeção privada da J8 consulta essa assinatura por SQL estático quando o papel
`ffcmapp_portal_familia_owner` tem `EXECUTE` e enxerga `ffcm.plano.ativo` ligada.
A migration da J9 concede esse acesso específico ao papel. O restante da RPC familiar
continua usando a mesma projeção para listar, contar e marcar como lido.

**Fronteiras da J8.** O navegador chama a agregadora `api` com o cookie e a sessão do fluxo.
A RPC revalida o perfil familiar e trava o vínculo vigente durante a operação. Em acesso direto,
o perfil da equipe, a sessão de outra pessoa e o caso sem vínculo são recusados. Quem compartilha
um caso continua recebendo apenas a resposta ao próprio relato. A projeção elege a versão mais
recente antes de filtrar audiência e situação, para que a retirada de uma publicação também retire
o aviso. A reabertura do sino relê as fontes autorizadas. A marcação explícita grava a leitura
individual e a auditoria, sem tocar nas marcas de ciência ou de último visto do Portal. O papel
do Portal lê apenas referências das origens, deixando o conteúdo para suas rotas autorizadas.

### 7. Cadência de revisão

`cadastro.cadencia_revisao_plano` guarda caso, intervalo em dias (padrão 30) e vigência versionada.

- A próxima revisão é a última revisão registrada do plano mais o intervalo. Sem registro, a primeira previsão usa o início do período ativo mais recente do acompanhamento e, na falta dele, a criação do plano. Para casos legados sem nenhum desses marcos, usa a data de cadastro do caso.
- A Administradora e o CM vigente podem ajustar a cadência. Somente o CM vigente com vínculo atual registra a revisão, conforme a regra de substituição em vigor.
- Seu dia e Casos mostram o lembrete ao CM a partir de sete dias antes do prazo, incluindo o dia do prazo. O vencimento começa no dia seguinte, na data civil de São Paulo.
- A Central (J3) consome `operacao.planos_vencidos(uuid[])`. O campo `desde` é o primeiro dia vencido.
- Meus casos (J4) consulta `operacao.proximas_revisoes_plano(uuid[])` pelos IDs da sua carteira. A projeção privada devolve ID, prazo e estado com o mesmo alcance, ciclo do caso e flag usados pela Central. A execução é concedida ao owner de J4 quando ele já existe. Se J4 entrar depois, sua migration concede a execução ao próprio owner a partir do owner de J9.
- A J9 entrega os lembretes projetados em Seu dia e Casos. O aviso no sino da equipe de FR-072 fica para uma integração posterior entre J8 e J9.
- Registrar a revisão gera o aviso `plano_revisado` à família somente quando houver item do plano publicado para ela.

### 8. Registro rápido

Tela de celular com três toques: pessoa (pré-selecionada pelo turno ou compromisso do dia), modelo por tipo, e texto ou voz.

- Modelos por tipo vêm de catálogo administrado (`ffcm.registro.modelos`), com campos curtos que preenchem o Diário.
- A voz usa `transcricao-audio-relato` (rascunho revisável, áudio apagado após revisão).
- O formulário completo é o Diário atual.
- Nenhum novo tipo de registro clínico é criado: o rápido grava o mesmo relato do Diário.

### 9. Relatório mensal

Decisão do solicitante (04/12/2026): o rascunho é **escrito por IA** como resumo dos registros do mês, e o CM revisa e publica.

- Um job mensal (pg_cron, sem custo adicional) monta, por caso, o conjunto **publicável à família** do mês: turnos compartilhados, compromissos realizados de audiência familiar, objetivos publicados e retornos a relatos.
- Esse conjunto, e só ele, vai ao modelo via OpenRouter (provedor já confirmado na stack). O texto gerado vira `cadastro.relatorio_mensal_familia` em `rascunho`, com modelo, versão do prompt e instante.
- Cuidados obrigatórios:
  - **Só o conteúdo publicável à família entra no prompt.** Nada de audiência somente equipe.
  - **Nada clínico restrito:** sem Anamnese, Saúde, Plano de crise, ficha de plantão interna ou registros não publicados.
  - **Sem dados de outros casos:** uma chamada por caso, sem histórico compartilhado entre chamadas.
  - **Revisão do CM obrigatória:** o banco recusa publicar sem revisão registrada pelo CM responsável vigente (ou substituto), e só o texto revisado fica visível.
  - O pacote enviado e o texto gerado não vão para log. A chamada é auditada sem conteúdo.
- Se a IA falhar ou estiver desligada (`ffcm.relatorio_mensal.ia_ativa`), o rascunho é a compilação determinística dos mesmos itens. A publicação gera aviso (J8).
- Antes do uso com dados reais, conferir a política de retenção e treino do provedor (mesma pendência registrada em `transcricao-audio-relato`).

**Implementação J11 (05/12/2026).**
- **Geração em um clique, sem pg_cron** (coordenação, 05/12/2026, aproximando o "rascunho automático mensal" do dono). O conteúdo é cifrado pela aplicação; o banco não decifra o pacote nem chama o provedor sem a chave fora do Vault. No início de cada mês, Seu dia e Meus casos do CM vigente mostram "Relatório de <mês anterior> pronto para gerar" por caso (operação `lembretes`), e um clique gera e abre a Ficha. Depois de gerado, o lembrete passa a "aguardando publicação" até publicar.
- **Fontes do pacote:** objetivos do plano com versão vigente pública (o fio do relatório, pedido da coordenação; até 30, com o Plano ligado), evoluções vigentes do Diário com audiência `equipe_e_familia` (a versão vigente é escolhida antes do filtro de audiência, como na J8; retornos a relatos ficam fora, porque o Diário os mostra só ao autor do relato), turnos com registro compartilhado e recados e compromissos visíveis no Portal, cada fonte só com o interruptor que o Portal já exige (Diário, Turno, Portal, Plano). O papel dono não tem privilégio em Anamnese, Saúde, Plano de crise, ficha de plantão, documentos ou áudio (asserção na prova SQL).
- **Estados:** `rascunho` (IA ou compilação) → `revisado` (texto do CM) → `publicado` (aponta para a versão revisada). A guarda da tabela recusa publicar sem a revisão imediatamente anterior feita pelo CM vigente; a RPC repete a regra. Editar um publicado cria nova revisão e retira o relatório do Portal até nova publicação, o que também retira o aviso.
- **Provedor e modelo:** OpenRouter com a chave já catalogada `ffcmapp.integracao.openrouter`; modelo Claude em `ffcm.relatorio_mensal.modelo` (lista fechada: `anthropic/claude-opus-5.5`, `anthropic/claude-sonnet-5.5`). Endereço fixo no código. Identificadores conferidos no catálogo público do OpenRouter em 05/12/2026. Toda chamada exige retenção zero (`provider: { data_collection: 'deny', zdr: true }`); sem endpoint ZDR o OpenRouter recusa e o rascunho sai pela compilação. Em 05/12/2026 a lista pública de endpoints ZDR tinha os dois modelos via Amazon Bedrock e Google Vertex. Os interruptores começam desligados; a coordenação liga no release se a chave responder. Sem resposta da chave, o rascunho sai pela compilação. Antes de dados reais: política de retenção e treino do provedor.
- **Administradora** que não é CM do caso lê a lista sem vínculo, mas não monta pacote nem grava. Grava só o CM vigente (titular ou substituto), inclusive quando esse CM tem perfil de Administradora, como na J9.
- **Lembrete:** o mês anterior aparece durante todo o mês corrente até a publicação, mesmo sem itens publicados (o rascunho então diz que não houve registros), para o CM não perder o relatório do mês.

### 10. Financeiro de recebimentos e NF

Novas tabelas no esquema `financeiro`, todas com versão, autor, motivo na retificação e auditoria:

| Tabela | Conteúdo |
|---|---|
| `contrato_familia` | caso, valor mensal, vigência, dia de vencimento |
| `cobranca` | competência, tipo `mensalidade` \| `avulso`, origem opcional (turno ou compromisso realizado), valor |
| `recebimento` | cobrança, data, forma, valor |
| `nota_fiscal` | direção `emitida_familia` \| `recebida_profissional`, número, data, valor, anexo, ligação a cobrança ou linha de repasse |

- O repasse por sessão realizada usa compromisso realizado (J5 + FR-024) com a mesma tabela de valor acordado do turno; a linha indica a unidade. Isso exige J5.
- Os avulsos são lançados pelo Financeiro, com sugestão automática a partir do realizado.
- O acesso é do perfil Financeiro (J7) e da Administradora. Família, CM e Profissional são negados no banco.
- O anexo segue o padrão do comprovante de despesa.

#### J12b · Registro fiscal

A área Financeiro recebe a aba Notas fiscais. A NF emitida à família exige uma cobrança e pode apontar para um recebimento da mesma cobrança. NF ou recibo recebido do profissional referencia um turno encerrado com valor vigente na apuração. Sessões entram com J12c. O registro guarda número, data, valor e anexo; não emite nem envia documentos.

A agregadora autentica a sessão e usa RPC atestada com as mesmas regras de audiência e perfil da receita. Os vínculos são conferidos antes do upload e na gravação. A reserva privada vincula a tentativa a um ID pré-gerado do Drive e ao digest do envio. Uma resposta perdida é recuperada pelo mesmo ID e a gravação só é confirmada após conferir os bytes em caso de repetição. O anexo tem o limite e os formatos do comprovante de despesa. A gravação registra a origem, o ator e o digest do arquivo. A abertura audita e revalida a audiência após a leitura do Drive. Família, CM e Profissional ficam fora do fluxo, mesmo com vínculo ao caso ou marca financeira legada.

A Administradora configura `ffcm.financeiro.drive_pasta_raiz` em Configuração. Configure o ID do próprio Drive compartilhado dedicado. O servidor exige metadados de raiz compartilhada, verifica que o Drive clínico é outro e recusa ACL efetiva com destinatários além da conta de serviço. O fluxo reutiliza o adaptador e a credencial do Vault de Documentos. A aplicação não cria permissões e entrega o anexo exclusivamente pela rota autenticada. Verificar ACL, disponibilidade e consumo na liberação, antes de dados reais. A prova local usa dados fictícios, sem provisionar ou alterar o Drive de produção. Reservas sem registro correspondente identificam tentativas interrompidas para reconciliação administrativa; conservar os IDs enquanto houver possibilidade de retomada.

### 11. Busca global

`POST /api/busca` é leitura no domínio `busca` da agregadora (E12). O corpo carrega o termo para mantê-lo fora da URL e dos logs. A resposta é privada e sem cache.

- Uma RPC seleciona candidatos já autorizados por vínculo, perfil e audiência. O termo nunca é persistido. A Edge usa a cifra aprovada para ler nomes e títulos da projeção, compara sem acento e retorna somente rótulo e destino.
- A seleção tem limite de 100 candidatos por fonte e usa os índices de vínculo e de versão vigentes. A Edge mostra até seis resultados por tipo. Quando houver mais candidatos autorizados do que o limite, a busca indica o recorte parcial e oferece filtro por tipo e acesso à Carteira quando disponível.
- A família encontra apenas o próprio acompanhamento e documentos disponíveis da audiência vigente. O perfil Financeiro mantém atalhos de navegação financeira. Nenhum resultado ou contador clínico passa para esse perfil.
- A busca da equipe usa `operacao.compromissos_busca(integer)`. A busca familiar usa `operacao.compromissos_busca_familia(integer)` quando a Agenda da J5 está instalada. A projeção familiar seleciona as versões vigentes de audiência familiar com fim posterior ao instante da leitura e retém os primeiros 60 itens por caso na mesma ordem da Agenda, antes do limite geral da busca. As funções são conferidas por `to_regprocedure` e `has_function_privilege` e concedidas a `ffcmapp_busca_owner`. A J14 usa ID, caso, início e tipo para montar o rótulo na Edge. Os destinos são `#agenda/compromisso/<id>/<dia>` para equipe e `#paciente/<caso>/agenda-familiar/<id>` para família. Sem a projeção correspondente ou o grant, os demais grupos seguem disponíveis.
- Fronteiras: a agregadora aceita pedido assinado, a Edge valida a sessão e atesta a operação, e o banco revalida a sessão e a autorização antes da leitura. O owner isolado tem grants apenas de leitura e auditoria. A auditoria guarda identidade, pedido e resultado da autorização, sem termo, rótulo ou IDs dos resultados.
- Provas requeridas: execução direta sem atestado, sessão trocada, vínculo ausente ou revogado, documento interno ou de audiência revogada e chamadas do Financeiro. O teste da extensão cobre ausência, existência sem grant e execução autorizada com escopo.

### 12. Tour e tom

- **Tour:** a marca de conclusão por usuário e perfil fica em tabela própria (`identidade.preferencia_usuario`), para não reaparecer em outro aparelho. O tour aponta para a primeira ação de cada perfil e pode ser pulado e reaberto em "Como funciona".
- **Tom:** guia curto em `docs/projeto/tom-por-perfil.md` mais revisão dos textos das telas por audiência. Os textos obrigatórios não configuráveis continuam protegidos pelos testes existentes.

## Ordem e paralelismo

| Onda | Fatias | Roda em paralelo? | Condição de início |
|---|---|---|---|
| 0, em andamento | J1, J2 (#214), J7, D5 (#215) | Sim | — |
| 1 | J3 Central + regra de atenção · J9 cadência do plano · J8 avisos família · J15 PWA · J16 guia de tom | Sim. J3 e J9 tocam o mesmo motivo `plano_vencido`: J3 entrega a função com o motivo ausente e J9 acrescenta. | J1 mergeada para mexer na casca |
| 2 | J4 Meus casos + gestão pelo CM · J5 compromissos do caso · J10 Hoje + registro rápido · J12a contrato e recebimentos | Sim, com um dono por arquivo de casca. J5 e J10 combinam a ordem de alteração de `main.ts`. | J4 ← J3. J5 ← J2 e reconciliação com a agenda local. J10 ← J2. J12a ← J7 |
| 3 | J6 remarcação · J11 relatório mensal · J12b NF · J12c repasse legível e por sessão · J14 busca | Sim | J6 ← J5 + J8. J11 ← J8 + J9. J12b ← J12a. J12c ← J5 + J7. J14 ← J5 |
| 4 | J13 tour | — | Primeiras ações de cada perfil existentes (J3, J4, J10, J8) |

**Primeiro valor visível depois das frentes em curso:** J3 (Edilaine), J8 (família) e J15 (instalar no celular).

## Riscos

- **`main.ts` é ponto quente.** Fatias paralelas na casca precisam de um dono por arquivo em cada onda e de rebase curto.
- **Busca com nome cifrado.** J14 não pode decifrar em massa fora do mecanismo já provado da lista rica. A medição vem antes de qualquer índice.
- **Avisos derivados.** Uma revogação de publicação precisa retirar o aviso da família na próxima leitura.
- **Financeiro.** A troca de perfil (J7) muda políticas. J12 não começa antes de J7 provar positivo e negativo.

## Defaults da coordenação (04/12/2026)

Registrados no PR #218. Valem até decisão diferente do solicitante.

- **X padrão:** 7 dias, ajustável pela Administradora em Configuração. Conta como registro qualquer entrada vigente no Diário ou registro de turno do caso.
- **Agenda local:** `agenda-local-e-lembretes` é absorvida por J5. O compromisso local vira `cadastro.compromisso_caso`, e os lembretes declarados seguem como avisos no app (FR-072). FR-089 é reconciliado no delta de J5, sem tabela paralela.
- **Avulsos:** lançados pelo Financeiro. O sistema sugere os avulsos a partir do turno ou da sessão extra realizada, e a sugestão só vira cobrança quando o Financeiro confirma.
- **Valor por sessão:** usa a mesma tabela do valor acordado por turno (por profissional, com vigência). A unidade turno ou sessão fica na linha, sem tabela nova.
- **Tour:** os passos são rascunhados por perfil para revisão do solicitante (tarefa 15.1).

## Benchmark de case management (05/12/2026)

Fonte: [benchmark internacional](../../../docs/processo/benchmark-case-management-05-12-2026.md), com padrões CCMC/CMSA, Aging Life Care, NDIS, NHS e 20 plataformas. Em 05/12/2026 o solicitante delegou: "avalie e, quando fizer sentido, inclua no sistema", sem reabrir as decisões de 04/12. Resultado: capacidade `supervisao-e-resultados`, FR-114 a FR-123, tarefas 16 a 25 (B1 a B10).

**Como respeita as decisões de 04/12:**
- os motivos de atenção (decisão 5) não mudam: carga, retorno, termos e resultados são indicadores, não motivos;
- a transição usa tarefas que já alimentam "pendência vencida";
- a Central continua sem financeiro (decisão 8);
- a família continua sem financeiro (decisão 12) e sem canal externo (decisão 2);
- a IA continua só como rascunho revisável (J11).

**Defaults do benchmark (valem até decisão diferente do solicitante):**
- **Retorno à família (FR-115):** mediana em 30 dias, com a mesma definição de "família sem retorno" da J3.
- **Escala de progresso (FR-117):** cinco níveis, de −2 a +2 (Goal Attainment Scaling), registrada na revisão e não em cada registro. Campos opcionais.
- **Complexidade (FR-118):** baixa, moderada e intensiva, com pesos 1, 2 e 3 configuráveis. É critério operacional, invisível à família.
- **Contato de coordenação (FR-116):** é um modelo do registro rápido de J10, gravado no registro versionado do Diário. Por isso conta como registro da equipe na regra X, sem tabela paralela.
- **Transição (FR-120):** checklist de quatro itens (medicação, registro pessoal, seguimento, sinais de alerta), no modelo Coleman, e seguimentos em 3 e 30 dias.
- **Termos (FR-121):**
  - a família do caso lê só os termos em que ela é a parte que consentiu;
  - a revogação vale para o futuro;
  - o catálogo de tipos e os obrigatórios dependem de validação jurídica antes de dados reais.
- **Instrumentos (FR-122):** realizam FR-045. Só ativam com licença registrada; o instrumento privativo fica restrito à profissão.
- **Painel (FR-123):** amostra menor que 5 é marcada e não mostra percentual isolado.

**Domingo, 07/12/2026:** só B1 (FR-114) e B2 (FR-115) são candidatos. Eles estendem a função de indicadores da J3 sem tabela nova. Entram somente com prova SQL positiva e negativa, revisão independente e capturas. Orientação do solicitante: qualidade acima do prazo.

**Fora do recorte:** relatório a terceiro pagador, cobrança por hora, escore preditivo, IA que age sozinha e encaminhamento em rede entre organizações. O ecomapa visual foi reaberto pelo solicitante em 05/12/2026 (seção seguinte).

## Ecomapa da rede de cuidado (FR-124, 05/12/2026)

Decisões confirmadas pela coordenação em 05/12/2026, a partir do pedido do dono:

- **Dados mínimos, sem migration de dados:** a rede segue no JSON cifrado versionado de FR-002. Por pessoa entram três campos opcionais: `natureza` ∈ {forte, fraco, tensão}, `servico` ∈ {escola, clínica, médico, terapia, hospital, assistência social, outro} e `publicar_familia`. Entrada com `servico` dispensa vínculo; as demais seguem exigindo ao menos um vínculo do FR-002.
- **Grupos:** Serviços (tem `servico`) > Profissionais (profissional ou cuidador) > Família (familiar, responsável legal, responsável financeiro, contato de emergência). Quem só tem o vínculo "paciente" é o centro.
- **Registros antigos:** sem os campos, aparecem só com o tipo e traço neutro "vínculo não informado", e não são publicados.
- **Audiência:** o mapa da equipe usa a leitura atual (Administradora; Profissional com vínculo). A família só vê pessoas publicadas (`publicar_familia`, padrão falso), com **nome, grupo e tipo de serviço**. **A natureza do vínculo nunca vai para a família**: marcar "tensão" entre familiares e mostrar isso à própria família pode ferir. Contato e observação também ficam com a equipe.
- **Fronteira:** a chave de cifra está na aplicação, então a RPC `api.rede_cuidado_familia` (security definer, dono `ffcmapp_portal_familia_owner`) só entrega o envelope a familiar autorizado e audita. A rota da agregadora `api` (domínio exclusivo `rede-familia`, E12) decifra e projeta no servidor; o envelope e os campos da equipe nunca chegam ao navegador.
- **Acessibilidade e movimento:** SVG com resumo (`role="img"`) e lista agrupada equivalente para teclado e leitor de tela, que abre o mesmo detalhe. No celular, o desenho fica só com as iniciais (o grupo aparece na cor do nó e nos títulos da lista), e a lista é a leitura principal. Entrada sutil só sem `prefers-reduced-motion` (VIS-013 reaberta).

## Pendente de confirmação do solicitante

- Nenhuma decisão de produto em aberto. Os passos do tour serão rascunhados para revisão (tarefa 15.1).
- Benchmark (05/12/2026): validação jurídica do catálogo de termos (B8) e escolha e licença dos instrumentos pela equipe (B9), antes de dados reais. Os demais itens seguem os defaults acima.
- J4 (05/12/2026): ~~se a exportação deve ser restrita ao CM responsável~~ decidido pelo dono em 06/12/2026: só CM responsável e Administradora (J4c). Alerta à Administradora para responsável sem vínculo, sem conceder acesso (onde mostrar: Central da J3).

## J10 · Limites de acesso e retenção

O navegador pede a agenda com filtro do profissional, e `operacao.agenda_periodo` limita a projeção aos vínculos vigentes. A abertura da ficha confirma o vínculo. A confirmação do turno continua pelo ciclo de reserva, mutação e reconhecimento de `web/turno-proprio.tsx`. A indicação de passagem usa somente a existência de ciência pendente na Agenda do próprio turno. Abrir a Home não registra leitura da passagem.

A J5 alimentará a propriedade opcional `compromissos` do Hoje com `id`, `tipo` e `inicio`. O tipo é o rótulo exibido. A projeção usa os compromissos previstos dos casos autorizados e aceita a leitura mínima de um compromisso de outro profissional do caso. O Hoje mostra a seção quando a leitura devolver itens.

- **Caso ou papel fora do escopo.** Uma sessão válida pode tentar mudar o identificador ou repetir uma operação depois da revogação. O filtro do navegador é só apresentação. As rotas e RPCs existentes revalidam sessão, perfil e vínculo. O Diário de outro caso deve responder com recusa, inclusive quando o vínculo acaba depois da escolha no formulário.
- **Compartilhamento indevido ou envio repetido.** A síntese rápida usa o contrato de evolução do Diário, mesmo controle de audiência e chave de idempotência. A opção de família começa desmarcada. Uma resposta incerta mantém a mesma entrada e chave para reconciliação. Em uma recusa por vínculo, o formulário retira os dados do caso e conserva em memória o texto digitado pela pessoa.
- **Microfone e destino externo.** O fluxo de transcrição existente controla a permissão, o descarte do áudio e a revisão. O registro rápido limita a gravação a 15 segundos e mantém a entrada manual quando a função síncrona excede o prazo. Confirmar a revisão prepara o texto para gravar no Diário. A publicação exige ação separada. A política do navegador permite solicitar o microfone somente na própria origem e reproduzir o original por URL de objeto local.
- **Conteúdo configurável.** A chave de modelos usa o catálogo administrativo com versão e auditoria. A disponibilidade do Diário projeta orientações genéricas validadas. O navegador renderiza os valores como texto.

### Controles de B6

- A biblioteca armazena somente conteúdo geral do programa. Somente a Administradora vê os três exemplos pendentes e os modelos arquivados. A equipe admitida lê somente a última versão revisada e ativa. A Administradora confirma a revisão de cada nova versão antes que o CM possa escolhê-la.
- Da mesma origem à agregadora `api`, a Edge verifica o usuário e atesta as escritas. A RPC confere sessão, papel e versão. O papel de execução pode ler e anexar versões com RLS forçada, sem escrita direta pelos papéis da API. A auditoria registra a ação administrativa, o ator e o identificador do modelo. A comparação de versões permite conferir quando o estado de revisão mudou.
- A RPC do rascunho é leitura e exige vínculo vigente e CM atual do caso, inclusive substituição vigente. A gravação ocorre por item, no formulário normal de objetivos ou tarefas, usando os controles de autorização e recuperação existentes. Os itens salvos pertencem ao Plano do caso e não carregam vínculo com o modelo de origem.
- O modelo fornece situação inicial (a antiga linha de base, decisão de 07/12/2026), resultado esperado e indicador como sugestões. Prazo específico, responsável e nível GAS pertencem ao caso.

## FR-116 e FR-118 · Contato e carga operacional

- Contato de coordenação usa o modelo do registro rápido de J10 e a mesma entrada a partir do Diário da Ficha. Data e hora vêm preenchidas e ficam ajustáveis. Com quem, meio e resumo são os três campos manuais obrigatórios. A seleção de um nome inequívoco da rede do caso mantém sua referência no envelope cifrado. Duração e próximo passo são opcionais.
- Ao escolher criar tarefa, o responsável continua em texto conforme FR-017, com o autor sugerido, e o prazo passa a ser obrigatório. A tarefa nasce pendente e segue o controle de conclusão de FR-017. A RPC de composição usa as operações atestadas de Diário e tarefa na mesma transação, incluindo a reserva vigente. A falha do Diário reverte a escrita da tarefa e a confirmação da reserva. Reenvio reutiliza o comando e a chave enquanto a confirmação estiver pendente.
- A área reservada identifica a evolução para o filtro Contatos na Linha do tempo. Com quem, instante, meio, duração e resumo ficam no envelope cifrado. O banco mantém audiência equipe em todas as versões, inclusive na retificação. O Portal e os consumidores de publicações usam apenas o que está autorizado à sua audiência.
- A classificação é versionada em `cadastro.complexidade_caso`. A justificativa tem cifra vinculada ao identificador da versão. A Administradora gere todos os casos, inclusive sem vínculo, e a consulta e a gravação são auditadas. O responsável titular ou substituto vigente com vínculo usa o controle de J4. O caso ativo sem classificação soma o peso vigente do nível Baixa na Central e a Gestão do caso informa “Sem classificação”, sem gravar um nível. A Central lê somente os níveis atuais e devolve a carga agregada com os pesos vigentes.
- A Configuração usa três entradas numéricas do catálogo administrativo, `ffcm.complexidade.pesos.baixa`, `ffcm.complexidade.pesos.moderada` e `ffcm.complexidade.pesos.intensiva`, com padrões 1, 2 e 3. Ajustar os pesos recalcula a carga na próxima leitura da Central.

### Fronteiras a verificar

- Sessão e atestado ligam gravação ao ator, caso e operação. Revogação durante o fluxo e troca do caso exigem nova validação no banco. As RPCs privadas limitam o alcance, e a Ficha descarta a leitura quando perde a autorização.
- Leitura direta ou promoção de audiência poderia expor conteúdo da coordenação ou a justificativa. O Diário aplica o vínculo e mantém o contato interno mesmo em nova versão. A justificativa usa grants próprios e nunca é concedida ao papel da Central.
- Retentativa e falha entre escritas poderiam duplicar ou deixar tarefa sem contato. A composição usa a transação e a idempotência do Diário e da tarefa, e a classificação usa versão esperada sob bloqueio do caso.

### J13 · Destaque no elemento real (item 34)

O balão usa Radix e os botões do Design System. O recorte mede o alvo no DOM
e escurece o entorno com CSS, sem duplicar a informação da tela. O texto e os
seletores ficam em `web/tour-passos.ts`. Os alvos respeitam a disponibilidade
das telas e controles renderizados pela casca. A montagem aguarda outro diálogo
fechar. O navegador guarda o identificador estável do último passo, por conta
e roteiro, até pular ou concluir. O servidor continua sendo a fonte de verdade
da marca final e da disponibilidade. O atalho de revisão fica em Como funciona.

Os passos que explicam uma seção medem o bloco pelo seu nome acessível, incluindo
textos e controles no recorte. O entorno usa a tinta do Design System a 62% e
o recorte recebe o contorno dourado. O balão tem uma seta voltada ao alvo. No
desktop o espaço útil decide a posição ao redor do alvo. No celular o balão
fica ancorado acima da navegação fixa, que continua visível para os passos
sobre seus botões. O tour rola o conteúdo para mostrar o recorte acima do balão.
Para uma seção maior que a área disponível, o recorte acompanha a porção
visível da seção, começando pelo seu título.

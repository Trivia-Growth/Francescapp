# Desenho

## Context

A Agenda operacional consulta `cadastro.compromisso_caso_versao` (FR-104) e `cadastro.turno_escala_versao` (FR-056). A conexão individual existente usa a agenda `primary`, com autorização baseada no subject da sessão Google. O OAuth institucional valida separadamente a sessão de Administradora e o ID token da conta agenda@. Segue o padrão do Atendimento de state efêmero consumido uma vez e credencial tratada no servidor.

## Goals / Non-Goals

A agenda institucional recebe os horários dos quais o profissional é responsável e para os quais possui vínculo vigente. A origem de verdade dos itens espelhados é o sistema. Importação, sincronização bidirecional e prova real pertencem a etapas posteriores.

## Decisions

- Consentimento institucional separado, com PKCE, nonce, state de uso único ligado à sessão, e verificação de domínio, e-mail exato e subject institucional após a primeira conexão. O refresh token reside no Vault. O fluxo pessoal mantém seu escopo e suas rotas.
- Usar `calendar.app.created` para calendários secundários e eventos, e `calendar.acls` para o compartilhamento e `calendar.calendarlist.readonly` para recuperar criação de calendário sem resposta. A Edge só opera sobre calendários provisionados por esta integração. A regra Google é de usuário individual com acesso de leitura. Título com nome do paciente, sem convidados nem anexos. A descrição é construída por lista fechada, com modalidade quando houver e link autenticado para a Agenda. O local livre fica no sistema para evitar conteúdo clínico acidental.
- Fila transacional de projeções atualizadas a partir de novos registros/revisões. A primeira conexão enfileira apenas estado vigente com fim ainda não passado. IDs estáveis, derivados de tipo e UUID do compromisso ou da escala, tornam repetição segura. A troca de responsável remove o evento no calendário anterior e publica no novo se elegível.
- Revogar o acesso a um caso enfileira a suspensão do ACL e a limpeza seletiva. A remoção do ACL precede a limpeza e sua restauração depende de limpeza confirmada e de autorização atual. Revogar a conta remove ACL e bloqueia novas publicações. Revalidação e serialização por profissional impedem que uma retentativa antiga reabra acesso depois de uma revogação registrada. Uma falha fica pendente para nova tentativa.
- Cron e pg_net acionam função de despacho autenticada por chave dedicada no Vault, com limite por rodada e backoff. As tabelas da fila são privadas, com RLS e grants explícitos. O operador recebe estados resumidos sem e-mail, nome de paciente ou resposta bruta do Google.
- Configuração inativa por padrão até instalação explícita de configuração e credenciais. Confirmar política do Workspace e capacidade do plano antes da ativação real. Nenhuma operação de provisionamento ou configuração remota pertence a este PR.

## Risks / Trade-offs

- A publicação do nome associa pessoa e atendimento no provedor. Limitar ao calendário secundário por profissional e à ACL individual. A revogação bloqueia a leitura externa após confirmação pelo Google e não apaga capturas feitas anteriormente.
- Google e Postgres não compartilham transação. Registrar o estado desejado e confirmar operações repetíveis. Em falha de limpeza, manter a leitura suspensa, mesmo se outros casos permanecerem elegíveis.
- Sem ACL aplicável pela política Workspace, manter o calendário sem compartilhamento e registrar falha genérica. Validar a experiência de convite e o acesso do profissional com conta Google no e-mail autorizado depois do merge.

## Open Questions

Fase 2, item 42. Proposta de importar sob demanda para compromisso operacional sem caso, visível ao profissional e identificado como Google. Origem recomendada é o calendário institucional por profissional com entrada pela Administradora. A alternativa pessoal requer consentimento separado de leitura e escolha explícita de eventos. Dedupe por origem, calendário e ID do evento, ignorando a marca privada e os IDs do espelho. Reimportação solicita confirmação de alterações e cancelamentos. Quando o compromisso também mudou no sistema, a pessoa compara as versões e escolhe. Associar a caso exigiria vínculo atual e audiência definidos pelo usuário.

## Operação prevista

O cron nativo verifica a fila a cada minuto e usa pg_net para chamar o caminho `/functions/v1/agenda-google/espelho-envio` da função Agenda já existente. Com trabalho continuamente disponível, isso acrescenta no máximo 44.640 invocações em um mês de 31 dias, sem contar chamadas extraordinárias. A função limita cada rodada a 20 operações e tem prazo de 22 segundos para o processamento. A referência pública do plano Free informa 500 mil invocações incluídas por mês e 150 segundos de duração máxima por worker. Confirmar margem no consumo total da organização antes de ativar. [Cron e Edge](https://supabase.com/docs/guides/functions/schedule-functions) · [Cota mensal](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations) · [Limites da Edge](https://supabase.com/docs/guides/functions/limits)

Antes da prova real autorizada, conferir os grants SET-only ao login D8 dos papéis `ffcmapp_agenda_espelho_executor` e `ffcmapp_agenda_espelho_oauth_executor`. Preparar `ffcmapp.agenda_espelho.despacho_url` e `ffcmapp.agenda_espelho.despacho_chave` no Vault e a mesma chave como secret `FFCM_AGENDA_ESPELHO_DESPACHO_CHAVE` da Edge. O cliente Google existente deve permitir os escopos de criação, ACL e leitura de CalendarList necessários à recuperação de uma criação sem resposta. Em Configuração do sistema, o ajuste Espelho no Google Agenda libera o consentimento da Administradora. A rotina de limpeza continua funcional após desligar esse ajuste de conexão. Para desativar a integração já conectada, retirar as ACLs externas antes de desligar o cron ou invalidar a credencial. [Escopos Google Calendar](https://developers.google.com/workspace/calendar/api/auth) · [Compartilhamento](https://developers.google.com/workspace/calendar/api/concepts/sharing)

A escala existente é versionada e oferece substituição e cobertura. O espelho remove o item do calendário anterior quando muda o responsável, e limpa itens revogados por caso. A criação de um comando de cancelamento da escala no produto exigiria mudança própria nos contratos de turno. O cancelamento de compromissos já tem estado de origem e é refletido nesta fatia.

## Indeterminação do Google e revogação

A Edge grava a intenção de criação de agenda, envio de evento ou atribuição de leitura em uma transação separada antes da chamada externa. A transação que detém a fila serializa trabalho e revogação por profissional. Se a Edge cair depois de confirmar a intenção, a próxima execução reconcilia primeiro. A remoção de ACL e de evento mantém o trabalho local pendente até a confirmação do provedor, com nova leitura ou retirada idempotente diante de falha.

Para criação de agenda, a prova positiva é encontrar a marca da agenda criada. Para evento, só a versão com a marca daquela tentativa confirma a escrita. Para compartilhamento, a Edge identifica a atribuição de leitura e confirma a retirada dessa regra e de outras ACLs revogáveis. A retirada tenta o destinatário antes das regras adicionais. Falha com uma delas não encerra as tentativas das demais. A aprovação final exige leitura da ACL compatível com o proprietário original. O aplicativo mantém suspensa a restauração durante toda a limpeza. Revogação de toda a conta impede recuperação da leitura mesmo depois da limpeza.

A API do Google pode concluir um pedido depois do timeout do cliente. Ausência em uma consulta isolada não comprova que uma escrita perdeu o efeito. Sem evidência suficiente, a fila mantém a incerteza e tenta compensar uma conclusão tardia. O sistema impede novos compartilhamentos durante a incerteza e remove o acesso quando o Google confirma. Esse contrato não garante que o acesso externo cesse no instante em que uma revogação local é gravada, nem elimina cópias já feitas. [Erros da API do Google Calendar](https://developers.google.com/workspace/calendar/api/guides/errors) · [Proprietário dos dados e ACL](https://developers.google.com/workspace/calendar/api/concepts/sharing)

### Acompanhamento pela Administradora

Em Configuração do sistema, a conexão institucional mostra o número de suspensões ou reconciliações, quando começou a mais antiga e o último resultado sanitizado do despacho. A fila privada mantém o estado e o último resultado de cada pendência. Um refresh recusado, uma chamada do Cron sem configuração ou um HTTP sem confirmação atualiza o diagnóstico com código fechado e horário. O histórico do job `ffcm-agenda-google-espelho` no Supabase ajuda a distinguir transporte e falhas do scheduler. Essas consultas e qualquer ação manual no Google são reservadas à operação autorizada.

Para uma falha de refresh persistente, a Administradora pode renovar o consentimento com a mesma conta institucional após autorização operacional. Para falha de configuração do Cron, a operação autorizada confere URL, referência no Vault e correspondência da chave no runtime. Se uma ACL continuar inesperada ou a mutação nunca puder ser confirmada, manter o calendário suspenso e registrar a ocorrência. Uma eventual intervenção no Google para limpar o calendário ou substituí-lo exige autorização específica. Após intervenção, conferir novamente acesso e retentativas pelo aplicativo e pela prova autorizada, sem apagar à mão o registro de indeterminação.

### Prova posterior autorizada com o Google real

Depois do merge e com autorização expressa, usar dois profissionais fictícios e dados fictícios. Conectar agenda@ pela Administradora uma vez. No e-mail já validado do primeiro profissional, abrir o convite e confirmar a adição da agenda no cliente Google. Compartilhar por ACL não adiciona a agenda automaticamente à lista. O profissional continua com o login que já usa no FFCMApp e não precisa consentir o OAuth do espelho. Conferir a política de compartilhamento do Workspace para o endereço convidado, os detalhes de leitura que a política permite e a ausência da agenda do outro profissional. Depois conferir compromissos, turno em andamento, cobertura, revogação e nova retentativa, removendo os artefatos fictícios conforme a autorização. [Adicionar a agenda compartilhada ao cliente](https://developers.google.com/workspace/calendar/api/concepts/sharing#share_calendars)

O ensaio local de consentimento percorre a Edge, Auth, catálogo, sessão, Vault e Google simulado. A prova Cron–Edge usa a mensagem produzida pelo pg_net e uma ponte de loopback que a entrega à Edge local, sem entrega externa. Política do Workspace, convite real, entrega HTTPS externa pelo pg_net e comportamento real do provedor ficam para a prova autorizada.

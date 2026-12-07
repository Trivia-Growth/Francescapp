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

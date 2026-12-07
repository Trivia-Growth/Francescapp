# Desenho

## Context

A Agenda operacional consulta `cadastro.compromisso_caso_versao` (FR-104) e `cadastro.turno_escala_versao` (FR-056). A conexão individual existente usa a agenda `primary`, com autorização baseada no subject da sessão Google. O OAuth institucional valida separadamente a sessão de Administradora e o ID token da conta agenda@. Segue o padrão do Atendimento de state efêmero consumido uma vez e credencial tratada no servidor.

## Goals / Non-Goals

A agenda institucional recebe os horários dos quais o profissional é responsável e para os quais possui vínculo vigente. A origem de verdade dos itens espelhados é o sistema. Importação, sincronização bidirecional e prova real pertencem a etapas posteriores.

## Decisions

- Consentimento institucional separado, com PKCE, nonce, state de uso único ligado à sessão, e verificação de domínio, e-mail exato e subject institucional após a primeira conexão. O refresh token reside no Vault. O fluxo pessoal mantém seu escopo e suas rotas.
- Usar `calendar.app.created` para calendários secundários e eventos, e `calendar.acls` para o compartilhamento. A Edge só opera sobre calendários provisionados por esta integração. A regra Google é de usuário individual com acesso de leitura. Título com nome do paciente, sem convidados nem anexos. A descrição é construída por lista fechada, com modalidade quando houver e link autenticado para a Agenda. O local livre fica no sistema para evitar conteúdo clínico acidental.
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

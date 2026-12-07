# Estado do espelho institucional da Agenda

A fatia 1 tem base `16afa6a8` e PR draft #333. O consentimento institucional usa a sessão da Administradora e fixa o subject da conta agenda@. O painel em Configuração do sistema inicia e consulta somente a conexão institucional.

Última tarefa concluída: 1.3. `agenda_espelho_producao.sql` confirmou sessão positiva e negativa, replay, identidade institucional fixa e gravação/renovação no Vault real do contêiner local. `agenda-google-conexao-handler.test.ts` provou identificação assinada da conta esperada, rejeição de conta ou escopo incorreto e perda de autorização após troca. Próximo passo de registro é o despacho da Edge e Cron.

A coordenação fará a revisão independente sobre o SHA da implementação. A Fase 2 espera a decisão de origem no item 42 e a prova real exige merge e autorização posterior.

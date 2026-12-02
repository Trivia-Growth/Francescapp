## Decisão de arquitetura

A rota compartilhada usa a consulta e o cursor da Carteira como base. Busca e sinal podem avançar em lotes autorizados antes de cortar a página. O enriquecimento usa uma RPC atestada em lote, com RLS, locks de autoridade e auditoria. O servidor decifra os registros e publica apenas os campos operacionais previstos no contrato.

## Defaults reversíveis confirmados pela coordenação

- **DEFAULT — disponibilidade.** `FFCM_LISTA_CASOS_RICA=true` habilita o caminho em Netlify e Edge. A RPC exige atestado específico de servidor, JWT, sessão e vínculo.
- **DEFAULT — audiência.** Administrador ativo pode ler a Carteira integral, com responsável e situação. Profissional vê seus casos vinculados. Sessão técnica preserva a projeção da Carteira atual. Família usa a Carteira própria.
- **DEFAULT — código.** Identidade numérica estável por paciente, preenchida na migration e em novos cadastros. Renderizar `CASO-` com ao menos quatro dígitos. Lacunas de sequência são possíveis. Navegação e autorização continuam por UUID.
- **DEFAULT — busca.** Correspondência por subcadeia sem acentos ou diferença de caixa em nome, preferência, código e rótulo de responsável autorizado. Preferir nome gerenciado, com o rótulo existente de e-mail da concessão vinculada como fallback. Termo vai no corpo de POST e fica fora de SQL e logs. Teto de dez lotes de até 50, dentro de 15 segundos. Ao exceder, falhar e pedir para restringir a consulta. Cursor conserva a ordem da Carteira e se vincula à identidade e à sessão. Mudança de filtro ou de termo deve reiniciar a paginação no consumidor.
- **DEFAULT — filtros.** Responsável e situação só para administrador. Motivo usa o estado operacional vigente. Os filtros de revisão de acompanhamento e pendência conservam o significado da Carteira.
- **DEFAULT — ação e prazo.** Menor data futura ou de hoje em São Paulo entre tarefa pendente ou em andamento e revisão de objetivo em acompanhamento. Tarefa vence empate. Prazo usa apenas a próxima revisão de objetivo. Compromisso futuro de profissional Workspace usa data, conexão e vínculo vigentes na agenda pessoal, em uma consulta para a página. A janela é de 30 dias, com teto de 50 vínculos na página e dois segundos para a agenda. Indisponibilidade omite essa fonte. Nas datas iguais, a prioridade é tarefa, revisão e compromisso. Horário passado não indica comparecimento.
- **DEFAULT — último contato.** Diário publicado ou retificado pela data original do registro, turno próprio encerrado ou compromisso de profissional Workspace com conexão e vínculo na agenda pessoal e registro vigente como realizado. Este último usa a data do registro de realização. Em data igual, a ordem é Diário, turno e compromisso. A data representa o registro.
- **DEFAULT — campos pendentes.** Área e tipo precisam de campo próprio e ficam ausentes. Etapa é coluna opcional com a flag de catálogo `ffcm.etapas_caso.ativo` da frente de etapas. Filtro por etapa, seleção/lote e centrais de tarefas e relatórios ficam para depois.

## Implantação e reversão

Aplicar a migration `20261202213000` antes de abrir a flag no servidor. Publicar a composição no destino já escolhido para Pacientes e habilitar o consumidor por `VITE_FFCM_LISTA_CASOS_RICA=true`. Desligar as flags recolhe a lista rica e restaura o fluxo anterior. Preservar códigos já atribuídos e eventos de auditoria. A atribuição inicial usa a sequência nativa e exige lock da tabela durante a migration. Conferir duração em clone descartável com volume representativo antes da janela remota.

A Agenda e Etapas são dependências opcionais do enriquecimento. O endpoint continua publicando a página e o cursor com a projeção da Carteira quando essas fontes estão indisponíveis. O caso sem compromisso verificável conserva a data de tarefa ou revisão, se houver.

## Decisão de arquitetura

A rota compartilhada usa a consulta e o cursor da Carteira como base. Busca e sinal podem avançar em lotes autorizados antes de cortar a página. O enriquecimento usa uma RPC atestada em lote, com RLS, locks de autoridade e auditoria. O servidor decifra os registros e publica apenas os campos operacionais previstos no contrato.

## Defaults reversíveis confirmados pela coordenação

- **DEFAULT — disponibilidade.** `FFCM_LISTA_CASOS_RICA=true` habilita o caminho em Netlify e Edge. A RPC exige atestado específico de servidor, JWT, sessão e vínculo.
- **DEFAULT — audiência.** Administrador ativo pode ler a Carteira integral, com responsável e situação. Profissional vê seus casos vinculados. Sessão técnica preserva a projeção da Carteira atual. Família usa a Carteira própria.
- **DEFAULT — código.** Identidade numérica estável por paciente, preenchida na migration e em novos cadastros. Renderizar `CASO-` com ao menos quatro dígitos. Lacunas de sequência são possíveis. Navegação e autorização continuam por UUID.
- **DEFAULT — busca.** Correspondência por subcadeia sem acentos ou diferença de caixa em nome, preferência, código e rótulo de responsável autorizado. Preferir nome gerenciado, com o rótulo existente de e-mail da concessão vinculada como fallback. Termo vai no corpo de POST e fica fora de SQL e logs. Teto de dez lotes de até 50, dentro de 15 segundos. Ao exceder, falhar e pedir para restringir a consulta. Cursor conserva a ordem da Carteira.
- **DEFAULT — filtros.** Responsável e situação só para administrador. Motivo usa o estado operacional vigente. Os filtros de revisão de acompanhamento e pendência conservam o significado da Carteira.
- **DEFAULT — ação e prazo.** Menor data futura ou de hoje em São Paulo entre tarefa pendente ou em andamento e revisão de objetivo em acompanhamento. Tarefa vence empate. Prazo usa apenas a próxima revisão de objetivo. A Agenda pessoal só pode contribuir com data e vínculo verificáveis no recorte autorizado. Horário passado não indica comparecimento.
- **DEFAULT — último contato.** Diário publicado ou retificado pela data original do registro, ou turno encerrado já visível ao ator. Empate em favor do Diário. A data representa o registro.
- **DEFAULT — campos pendentes.** Área e tipo precisam de campo próprio e ficam ausentes. Etapa é coluna opcional com a flag da frente de etapas. Filtro por etapa, seleção/lote e centrais de tarefas e relatórios ficam para depois.

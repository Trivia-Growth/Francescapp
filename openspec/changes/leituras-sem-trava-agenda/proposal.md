## Por que

Fatia sistêmica, decidida pela coordenação em 06/12/2026 e continuação de #284, #285, #287 e #288. A Agenda (`GET /api/agenda`, também usada no Hoje) e as leituras de compromissos do caso e do Portal da família conferiam a sessão pela porta antiga, com `FOR UPDATE` na concessão até o commit no ramo Google.

## O que muda

- Migration `20261214550000_leituras_agenda_compromissos_sem_trava.sql`.
- `operacao.agenda_periodo` é só leitura (grava apenas o evento de auditoria) e passa inteira à porta revisada sem trava `api.consultar_sessao_pedido_nativa` (D2), com a rota `GET /api/agenda`.
- `operacao.compromissos_autenticar` usa D2 só nas leituras, decididas pela mesma `acao` atestada que escolhe a operação executada:
  - `listar` do caso: `GET /api/agenda/compromissos`;
  - `remarcacoes` do caso: `GET /api/agenda/remarcacoes`;
  - `listar` da família: `GET /api/familiar/pacientes/~/acompanhamento`, aceitando a sessão familiar dedicada.
- As escritas `criar`, `alterar`, `decidir` e `pedir` seguem na porta com trava (D3), assim como qualquer outra ação. Na RPC da equipe, uma ação desconhecida é recusada depois como `entrada_invalida`.
- Ressalva preexistente, fora do escopo e sem mudança aqui: na RPC familiar, uma `acao` ausente ou nula não é `listar` nem `pedir` e cai no ramo de escrita (`20261209100000_compromissos_caso.sql`, `pedir := e->>'acao' = 'pedir'` vira nulo). A Edge sempre atesta `listar` ou `pedir`, e não há entrada HTTP conhecida que chegue a esse caminho. Esse caso fica em D3.
- Atestado, alcance e auditoria de negócio não mudam.

## Requisitos

- **FR-039:** evento de sessão com a rota mais o evento de negócio (`api.agenda_periodo`, `api.listar_compromissos_caso`, `api.listar_remarcacoes_caso`, `api.listar_compromissos_familia`), por pedido.
- **Revogação:** checada a cada leitura. A próxima chamada depois de uma revogação concorrente é recusada. Provado com duas conexões reais, na transação mantida aberta depois que a RPC retorna. A revogação entre a admissão e o fim da RPC segue D2.

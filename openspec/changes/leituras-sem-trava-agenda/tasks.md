## 1. Agenda e compromissos sem trava de sessão nas leituras

- [x] 1.1 Migration `20261214550000`: `operacao.agenda_periodo` e as leituras de `operacao.compromissos_autenticar` na porta sem trava; escritas na porta com trava
- [x] 1.2 Prova `leituras_agenda_sem_trava_producao.sql`:
  - Agenda, compromissos e remarcações: Administradora, CM, Profissional e sem vínculo leem; Financeiro recusado; Família `nao_autenticado` na rota da equipe;
  - filtro pelo caso: Profissional com vínculo lê, sem vínculo é recusado;
  - Família lê o próprio caso, nunca outro; a equipe não usa a rota da família;
  - `pgrowlocks` sem `FOR UPDATE` em cada leitura, com contraprova;
  - eventos por `request_id` com a rota de cada leitura;
  - negativos de sessão revogada, sessão encerrada, concessão revogada, usuário inativo e sessão Auth removida; Família com sessão revogada e com vínculo revogado; Profissional com vínculo revogado recusado no filtro;
  - conteúdo com dados fictícios: a Família vê o compromisso publicável do próprio caso e não o interno; a lista do CM tem os dois e não o do outro caso; o sem vínculo não vê nenhum; a fila de remarcações do CM tem o pedido do caso dele e não o do outro, a Administradora vê os dois e Profissional sem gestão e sem vínculo não veem nenhum;
  - escritas `criar`, `alterar` e `decidir` (equipe) cada uma com um ator ainda sem trava (S, C e F): sem trava antes, `FOR UPDATE` depois, evento `consultar_sessao_nativa` e nenhum D2 no pedido. `pedir` com vínculo familiar vigente: porta antiga, fallback familiar admite, `entrada_invalida` depois.
- [x] 1.3 Prova `leituras_agenda_sem_trava_concorrencia_producao.sql`, com duas conexões reais, medindo a transação mantida aberta depois que a RPC retorna:
  - Agenda e compromissos: outro leitor livre; a porta antiga bloqueia;
  - encerramento e revogação concorrentes valem na hora, e a próxima chamada nega.
- [x] 1.4a Revisão independente (06/12/2026): PASS com ressalvas. Corrigidos o isolamento das provas de escrita (um ator por escrita) e o conteúdo com dados fictícios. A ressalva menor da ação nula na RPC familiar ficou registrada na proposta.
- [x] 1.4b `verificar:ativacao` em `f498c4fd`: exit 0 (Vitest 1378 passados; Playwright 275 passados)
- [ ] 1.4c CI verde fora de draft

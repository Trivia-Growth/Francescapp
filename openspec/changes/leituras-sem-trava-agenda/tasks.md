## 1. Agenda e compromissos sem trava de sessão nas leituras

- [x] 1.1 Migration `20261214550000`: `operacao.agenda_periodo` e as leituras de `operacao.compromissos_autenticar` na porta sem trava; escritas na porta com trava
- [x] 1.2 Prova `leituras_agenda_sem_trava_producao.sql`:
  - Agenda, compromissos e remarcações: Administradora, CM, Profissional e sem vínculo leem; Financeiro recusado; Família `nao_autenticado` na rota da equipe;
  - filtro pelo caso: Profissional com vínculo lê, sem vínculo é recusado;
  - Família lê o próprio caso, nunca outro; a equipe não usa a rota da família;
  - `pgrowlocks` sem `FOR UPDATE` em cada leitura, com contraprova;
  - eventos por `request_id` com a rota de cada leitura;
  - negativos de sessão revogada, sessão encerrada, concessão revogada, usuário inativo e sessão Auth removida; Família com sessão revogada e com vínculo revogado; Profissional com vínculo revogado recusado no filtro;
  - `criar`, `alterar`, `decidir` (equipe) e `pedir` (família) sem evento D2, e as da equipe deixam `FOR UPDATE`.
- [x] 1.3 Prova `leituras_agenda_sem_trava_concorrencia_producao.sql`, com duas conexões reais, medindo a transação mantida aberta depois que a RPC retorna:
  - Agenda e compromissos: outro leitor livre; a porta antiga bloqueia;
  - encerramento e revogação concorrentes valem na hora, e a próxima chamada nega.
- [ ] 1.4a Revisão independente
- [ ] 1.4b `verificar:ativacao`
- [ ] 1.4c CI verde fora de draft

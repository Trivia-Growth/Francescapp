## 1. Lembretes da lista sem trava de sessão

- [x] 1.1 Migration `20261214450000`: leituras de `relatorio_mensal_familia` e de `revisao_plano` na porta sem trava; escritas com trava
- [x] 1.2 Prova `leituras_lembretes_sem_trava_producao.sql`:
  - Administradora e CM leem tudo; o Profissional lê os lembretes;
  - lista de relatórios e consulta da revisão só para a Administradora e o CM; o Profissional que não é o CM e o sem vínculo são negados;
  - Financeiro e Família recusados;
  - `pgrowlocks` com contraprova;
  - eventos por `request_id`;
  - negativos de sessão revogada, sessão encerrada, concessão revogada, usuário inativo, sessão Auth removida e vínculo do CM revogado;
  - escritas com trava.
- [x] 1.3 Prova `leituras_lembretes_sem_trava_concorrencia_producao.sql`, com duas conexões reais e o interruptor `ffcm.plano.ativo` restaurado no fim. Mede a transação mantida aberta depois que a RPC retorna:
  - outro leitor livre; a porta antiga bloqueia;
  - encerramento e revogação concorrentes valem na hora, e a próxima chamada nega.
- [ ] 1.4 Revisão independente, ativação e CI verde

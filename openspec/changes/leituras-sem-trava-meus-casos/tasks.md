## 1. Meus casos sem trava de sessão

- [x] 1.1 Migration `20261214500000`: `operacao.meus_casos` na porta sem trava
- [x] 1.2 Prova `leituras_meus_casos_sem_trava_producao.sql`:
  - Administradora, CM, Profissional e sem vínculo leem; o caso 1 aparece para o CM e para o Profissional com vínculo, e não para o sem vínculo;
  - Financeiro e Família recusados;
  - `pgrowlocks` com contraprova;
  - eventos por `request_id`;
  - negativos de sessão revogada, sessão encerrada, concessão revogada, usuário inativo e sessão Auth removida;
  - com o vínculo revogado, o caso some.
- [x] 1.3 Prova `leituras_meus_casos_sem_trava_concorrencia_producao.sql`, com duas conexões reais, medindo a transação mantida aberta depois que a RPC retorna:
  - outro leitor livre; a porta antiga bloqueia;
  - encerramento e revogação concorrentes valem na hora, e a próxima chamada nega.
- [x] 1.4a Revisão independente (06/12/2026): aprovada; marcador da prova de concorrência corrigido
- [x] 1.4b `verificar:ativacao` em `c3164686` (`main` com o #287): exit 0
- [ ] 1.4c CI verde fora de draft

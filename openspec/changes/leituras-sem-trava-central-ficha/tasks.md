## 1. Central e Ficha sem trava de sessão

- [x] 1.1 Migration `20261214400000`: `central_admitir` (lista fechada de leituras) e `ficha_equipe_leitura` na porta sem trava; escrita da complexidade com trava
- [x] 1.2 Prova `leituras_central_ficha_sem_trava_producao.sql`:
  - positivos e negativos por perfil (indicadores só da Administradora; sem vínculo e Financeiro negados);
  - `pgrowlocks` com contraprova;
  - negativos de sessão, concessão, usuário inativo e sessão Auth;
  - eventos;
  - escrita com trava.
- [x] 1.3 Prova `leituras_central_ficha_sem_trava_concorrencia_producao.sql`, com duas conexões reais:
  - outro leitor livre durante a leitura; a porta antiga bloqueia;
  - encerramento e revogação concorrentes valem na hora, e o pedido seguinte nega.
- [ ] 1.4 Revisão independente, ativação e CI verde

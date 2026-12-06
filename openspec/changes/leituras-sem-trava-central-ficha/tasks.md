## 1. Central e Ficha sem trava de sessão

- [x] 1.1 Migration `20261214400000`: `central_admitir` (lista fechada de leituras) e `ficha_equipe_leitura` na porta sem trava; escrita da complexidade com trava
- [x] 1.2 Prova `leituras_central_ficha_sem_trava_producao.sql`:
  - positivos e negativos por perfil (indicadores só da Administradora; sem vínculo e Financeiro negados);
  - `pgrowlocks` com contraprova;
  - negativos de sessão, concessão, usuário inativo e sessão Auth;
  - eventos;
  - escrita com trava.
- [x] 1.3 Prova `leituras_central_ficha_sem_trava_concorrencia_producao.sql`, com duas conexões reais. **Mede a transação mantida aberta depois que a RPC retorna:**
  - nenhuma trava conflitante fica na concessão depois da leitura, e outro leitor é atendido; a porta antiga bloqueia;
  - encerramento e revogação feitos por outra conexão nessa janela valem na hora, e a próxima chamada nega.

  A revogação confirmada **entre a admissão e o fim** da RPC não é exercitada: é inferência pelo isolamento `READ COMMITTED` (regra D2), dentro do `statement_timeout` de 8 s.
- [x] 1.4a Revisão independente (06/12/2026): aprovada com ressalvas, sem bloqueante. Tratadas:
  - rota da complexidade (`GET /api/complexidade-caso/~`);
  - Família recusada na Central e na complexidade; CM lê a complexidade e o Profissional que não é CM não lê;
  - auditoria por `request_id` na Ficha e na complexidade;
  - atenção pontual com e sem vínculo;
  - sessão encerrada;
  - vínculo revogado na atenção pontual, no retrato e nos relatos;
  - delimitação da prova de concorrência.
- [x] 1.4b `verificar:ativacao` em `b0404635` (`main` com o #284): exit 0
- [ ] 1.4c CI verde fora de draft

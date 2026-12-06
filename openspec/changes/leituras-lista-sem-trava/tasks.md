## 1. Leituras da lista sem trava de sessão

- [x] 1.1 Análise do custo da lista: produção (só leitura do `pg_stat_statements`) e pilha local com `track_functions` e `pg_stat_statements.track = all` (relatório fora do repositório: `reports/francescapp-tela-lista/`)
- [x] 1.2 Migration `20261214200000_leituras_lista_sem_trava.sql`: `perfil_leitura_carteira` e as leituras de `etapas_caso` na porta sem trava; `registrar` continua na porta com trava
- [x] 1.3 Prova `supabase/tests/leituras_lista_sem_trava_producao.sql`: positivos por perfil, sem `FOR UPDATE` na concessão (`pgrowlocks`) com contraprova, negativos de sessão, eventos, escrita com trava. `verificar:base-producao`: exit 0
- [x] 1.4 Bancada `medir-telas`: lista rica no build, `FFCM_MEDIDA_TELAS`, tempo próprio por função e instruções internas; medição antes/depois na pilha
- [ ] 1.5 Revisão independente, ativação e CI verde

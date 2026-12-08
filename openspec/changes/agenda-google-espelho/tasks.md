## 1. Espelho institucional

- [x] 1.1 Registrar item 38, decisões de 07/12, regra de carga inicial, revogação e dependência do item 42. Evidência esperada de planejamento é a validação estrita desta change.
- [x] 1.2 Criar persistência, gatilhos e autorização da fila. Provar em SQL isolamento, carga inicial, mudança de responsáveis, concorrência e revogação.
- [x] 1.3 Conectar agenda@ pela área de administração. Provar autorização administrativa, replay, conta incorreta, Vault e interrupção durante consentimento.
- [x] 1.4 Despachar pela Edge e agendar retentativas com Cron. Provar com Google simulado IDs estáveis, remoção, atualização, suspensão, limpeza parcial e perda de autorização.
- [ ] 1.5 Encaminhar revisão independente à coordenação, corrigir achados e registrar todos os resultados das verificações afetadas. Reverificar a recuperação de intenção preparada, a expiração após o commit de início, a comprovação de ausência pela coleção autorizada e as retiradas condicionais. A escolha para agenda materializada com operação inconclusiva aguarda o item 43. Conferir numeração acima da maior migration da main no merge.
- [ ] 1.6 Depois do merge e somente com autorização explícita, provar com dados fictícios em agenda@. Aguardar essa autorização e manter importação pendente da decisão do item 42.

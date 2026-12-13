## Contexto

A casca conhece a conta somente após confirmar a sessão e é suspensa na revalidação. A ação segue esse mesmo ciclo. Os títulos vêm dos destinos e das seções estáticas da navegação.

## Decisões

- A janela é de 14/12/2026 às 00h00 a 21/12/2026 às 00h00, no horário de Brasília. O relógio do navegador atualiza a interface e é conferido ao salvar.
- A identidade confirmada particiona o armazenamento do navegador. Uma chave para a preferência e uma por nota evitam sobrescrita entre abas. A troca de conta ou a suspensão da casca descarta o editor em memória.
- O diálogo usa as primitivas da aplicação. Os únicos dados da nota são título mapeado, data e texto digitado. A interface pede para não incluir nomes nem dados de pacientes. Não há coleta automática do conteúdo exibido, dos identificadores de caso ou dos endereços.
- Falha de gravação mantém o rascunho no diálogo e informa o erro. O download local UTF-8 em texto simples só inclui a conta confirmada.
- Para a conta com notas, Sair avisa que o encerramento apaga as notas locais e permite exportar e conferir o download ou voltar. Só a decisão explícita Sair chama a saída existente, que trata rascunhos de ficha e confirma o encerramento antes da limpeza da origem. A limpeza também afeta as demais abas da origem. A exportação é local à casca autenticada. Se faltar rede na saída, continua valendo a tentativa de encerramento existente.

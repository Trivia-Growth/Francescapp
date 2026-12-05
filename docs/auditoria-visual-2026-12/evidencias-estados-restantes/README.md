# Estados por região nas superfícies restantes · tarefa 4.1

Comparativos a 1440 px (referência R5 · base `6c492c13` · refino · erro de leitura) e a 390 px (base · refino · erro), com dados fictícios e Chromium via `scripts/prova-celular/estados-restantes.mjs`. As capturas partem da rota da seção com a leitura simulada em cada estado (normal, carregando, vazio, erro).

| Superfície | O que mudou |
| --- | --- |
| Saúde, Rede, Rotina (Contexto), Pendências, Linha do tempo | Título da seção na serifa editorial (Cormorant), como Casos, Detalhe e Administração. |
| Saúde, Rede, Rotina, Pendências, Documentos, Cadastro | Falha de leitura vira `EstadoErro` (régua e fundo de erro, causa em palavras, "Nada foi alterado") com **Tentar novamente** no próprio bloco. Pendências e Documentos não tinham recuperação. |
| Pendências, Documentos | A mensagem não afirma ausência: "Isto não quer dizer que não existam". |
| Rede, Rotina | Vazio confirmado usa `EstadoVazio`, separado de carga e falha. |
| Contatos do cadastro | Falha da lista em `EstadoErro`. |
| Avisos | Falha em destaque com **Tentar novamente**; vazio e carga seguem distintos. |

Limites: negado (403) continua tratado pela casca, que retira a seção; não há estado novo. Como funciona e Linha do tempo já tinham `EstadoVazio` e moldura; só o título da Linha do tempo mudou. Não houve consulta nova nem componente novo.

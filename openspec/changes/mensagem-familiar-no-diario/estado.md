# Estado da mudança

Fatia do item 34, problema 5, iniciada a partir de `origin/main` em `b07768ac`. O estudo do cliente e do contrato confirmou que a data informada no corpo pode ser preenchida na interface. Próximo passo: implementação e prova local.

A tarefa 1.1 está concluída. `scripts/local/com-vez-js.sh pnpm exec vitest run web/diario.test.ts`: 13 testes passaram, incluindo ausência de data, data explícita, data inválida e texto vazio. O PR #305 segue em draft para prova conectada e revisão independente.

A revisão independente do diff `b07768ac...d23a20a6` apontou dependência do identificador interno do CampoData. O campo agora expõe o estado de edição pela interface, permitindo distinguir data ausente de inválida. A revisão de especificação pediu contraprova após revogação, incluída no roteiro conectado.

Na prova conectada inicial, a conta familiar obteve POST 200 em 390 e 1440 px, leitura 200 para profissional vinculado e escrita 403 em outro caso e após revogação. A captura móvel mostrou sobreposição parcial da confirmação pelo cabeçalho fixo. A confirmação agora recebe foco e rolagem centralizada. A revisão incremental confirmou a correção do contrato de data e do foco. A nova captura conectada está na fila.

Tarefa 1.2 concluída na pilha descartável `plano` com Auth, Edge e PostgreSQL locais. `scripts/prova-celular/mensagem-familiar-conectada.ts` executou sob a fila `ffcm-testes`: publicação 200 em 390 e 1440 px, data civil do dia e retorno solicitado, leitura profissional 200, outro caso 403 e familiar revogado 403. A confirmação recebeu foco e ficou visível nas duas larguras. As [capturas](./capturas/) usam casos fictícios. O PR #305 aguarda aceite em draft.

Para reproduzir, compile a web e siga o guia [Pilhas locais](../../../docs/processo/pilhas-locais.md). Use `pilha rodar plano`, aplique as migrations locais e sirva `api` no slot com cofre pooler e os interruptores de Auth interno e familiar, pacientes e Diário. No comando do slot, exporte `FFCM_MENSAGEM_CAPTURAS` para uma pasta existente e execute `scripts/local/com-trava.sh testes scripts/local/guarda-local.sh node --experimental-transform-types scripts/prova-celular/mensagem-familiar-conectada.ts`.

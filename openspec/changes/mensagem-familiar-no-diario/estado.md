# Estado da mudança

Fatia do item 34, problema 5, iniciada a partir de `origin/main` em `b07768ac`. O estudo do cliente e do contrato confirmou que a data informada no corpo pode ser preenchida na interface. Próximo passo: implementação e prova local.

A tarefa 1.1 está concluída. `scripts/local/com-vez-js.sh pnpm exec vitest run web/diario.test.ts`: 13 testes passaram, incluindo ausência de data, data explícita, data inválida e texto vazio. O PR #305 segue em draft para prova conectada e revisão independente.

A revisão independente do diff `b07768ac...d23a20a6` apontou dependência do identificador interno do CampoData. O campo agora expõe o estado de edição pela interface, permitindo distinguir data ausente de inválida. A revisão de especificação pediu contraprova após revogação, incluída no roteiro conectado.

Na prova conectada inicial, a conta familiar obteve POST 200 em 390 e 1440 px, leitura 200 para profissional vinculado e escrita 403 em outro caso e após revogação. A captura móvel mostrou sobreposição parcial da confirmação pelo cabeçalho fixo. A confirmação agora recebe foco e rolagem centralizada. A revisão incremental confirmou a correção do contrato de data e do foco. A nova captura conectada está na fila.

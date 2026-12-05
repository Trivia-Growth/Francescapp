# Compromissos do caso e remarcação · evidências da J5 e J6

A Agenda da operação passa a mostrar os compromissos do caso na mesma grade dos turnos, com o cartão de filete dourado, e ganha "Novo compromisso" e a fila "Pedidos de remarcação" para quem gere o caso. A comparação segue a Agenda já aprovada: [R8](../referencias/R8.png) no desktop e [R9](../referencias/R9.png) no celular. Na família, a Agenda do Portal recebe os compromissos visíveis a ela sem publicação manual e oferece "Pedir remarcação" quando faltam 24 horas ou mais.

| Perfil | 390 × 844 | 1440 × 900 | O que aparece |
|---|---|---|---|
| Administradora | [Referência × build](administradora-390.webp) | [Referência × build](administradora-1440.webp) | Tudo, com a fila de remarcação. |
| Case Manager | [Referência × build](case-manager-390.webp) | [Referência × build](case-manager-1440.webp) | Tudo do caso que gere, com a fila e "Remarcação pedida" no cartão. |
| Profissional | [Referência × build](profissional-390.webp) | [Referência × build](profissional-1440.webp) | Os seus compromissos completos; o do colega só com horário e tipo ("Compromisso de colega do caso"), sem alterar e sem fila. |
| Família | [Referência × build](familia-390.webp) | [Referência × build](familia-1440.webp) | Dia, horário, tipo, modalidade e local; pedido aberto; aviso de menos de 24 h. Sem o compromisso só da equipe e sem nome do profissional. |

Diálogos: [Novo compromisso](novo-compromisso.webp), [Remarcar](remarcar.webp), [Pedir remarcação](familia-pedido.webp) e [família antes e depois do aceite](familia-aceita.webp).

## Reprodução local

`scripts/prova-celular/compromissos-caso-conectado.sh <pasta>` usa a trava da pilha, sobe a pilha descartável com as migrations do branch, serve o build pelo proxy assinado e para a pilha ao fim. Contas e dados fictícios. Resultado em 05/12/2026 (após a revisão independente): 21 verificações, todas passaram:

- criação pela rota real: CM para outro profissional, CM para si (só equipe) e profissional para si;
- negativas: profissional em caso sem vínculo (403), profissional para colega (422), profissional alterando compromisso do colega (403), família lendo a Agenda da equipe (403), família pedindo remarcação de compromisso da equipe (403), família pedindo com menos de 24 h (409), família de outro caso (403);
- projeção do colega com só id, caso, horário, tipo, situação e versão;
- pedido da família com mais de 24 h; fila do CM com o motivo; fila vazia para profissional sem gestão;
- oito telas (quatro perfis × duas larguras) com fontes Cormorant Garamond e DM Sans carregadas e sem rolagem horizontal;
- aceite do CM: versão 2, anterior preservada, local mantido e novo horário na família;
- revogação: o profissional recebe 403 no caso.

A prova SQL `scripts/testar-compromissos-caso-local.sh` cobre grants, interruptor, atestado, sessão, vínculo, gestão do caso (titular, substituto vigente e CM sem vínculo), colega, audiência familiar, 24 h, idempotência, conflito de versão, aceite, recusa, avisos para a J8, revogação e auditoria.

O release posterior exige, no contexto production da Netlify, as variáveis de assinatura das cinco regras novas do `netlify.toml`. A provisão pertence ao release autorizado.

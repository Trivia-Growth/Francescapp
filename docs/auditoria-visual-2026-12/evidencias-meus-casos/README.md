# Evidências · J4a · Meus casos e Gestão do caso

Prova conectada `scripts/prova-celular/meus-casos-conectada.sh` em pilha descartável do runner de
slots (Deno, Auth, PostgREST e Vault locais, dados fictícios), a 390 e 1440 px.

| Arquivo | O que mostra |
| --- | --- |
| `referencia-1440.webp`, `referencia-390.webp` | R8 (Home executiva) e R9 (ordem móvel), gabarito aprovado. |
| `comparativo-1440.webp`, `comparativo-390.webp` | Referência × build, lado a lado (Início do Case Manager, versão integrada). |
| `build-home-integrada-*.webp` | Início com "Meus casos" logo abaixo dos atalhos, como "Casos recentes" da R8. |
| `build-meus-casos-integrada-*.webp` | Painel com motivos de atenção (J3), próxima revisão (J9), turnos da Agenda e "Casos em que atuo" aberto. |
| `build-gestao-acesso-familia-integrada-*.webp` | Ficha de um caso sob responsabilidade com Acesso da família (grupo Gestão do caso) e Exportação. |
| `build-*-{390,1440}.webp` (sem "integrada") | Só com a `main`: sem J3/J9, os campos aparecem como indisponíveis, nunca como falsos. |

"Integrada" = migrations de #220 (J3) e #223 (J9) aplicadas só na pilha descartável, depois das
migrations da `main`, para ensaiar o contrato. O EXECUTE da J3 foi dado na pilha porque o grant
simétrico ainda não está no #220.

Asserções da prova: ordem da API (Helena com 2 motivos antes de Gabriel; Otávio como "atua"),
caso alheio (P32) sem retorno nem papel, família recusada com 403, sem envelope cifrado na
resposta, fontes Cormorant Garamond e DM Sans carregadas, sem rolagem lateral, Ficha do caso em
que só atua sem Acesso da família nem Exportação, sem erro de página.

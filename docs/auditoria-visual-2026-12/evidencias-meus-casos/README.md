# Evidências · J4a · Meus casos e Gestão do caso

Prova conectada `scripts/prova-celular/meus-casos-conectada.sh` em pilha descartável do runner de
slots (Deno, Auth, PostgREST e Vault locais, dados fictícios), a 390 e 1440 px.

| Arquivo | O que mostra |
| --- | --- |
| `referencia-1440.webp` | R8 (Home executiva), tabela "Casos recentes" como modelo do painel. |
| `referencia-390.webp` | Recorte da R9: telefone "Gestão de Casos" (cartões com chip de status), modelo dos cartões no celular. |
| `comparativo-1440.webp`, `comparativo-390.webp` | Referência × build, lado a lado (Início do Case Manager no 1440; painel no celular no 390; versão integrada). |
| `build-home-integrada-*.webp` | Início com "Meus casos" logo abaixo dos atalhos, como "Casos recentes" da R8. |
| `build-meus-casos-integrada-*.webp` | Painel com motivos de atenção (J3), próxima revisão (J9), turnos da Agenda e o aviso dos casos em que só atua (que ficam na carteira, FR-102). |
| `build-gestao-acesso-familia-integrada-*.webp` | Ficha de um caso sob responsabilidade com Acesso da família (grupo Gestão do caso) e Exportação. |
| `build-*-{390,1440}.webp` (sem "integrada") | Só com a `main`: sem J3/J9, os campos aparecem como indisponíveis, nunca como falsos. |

"Integrada" = migrations de #220 (J3) e #223 (J9) aplicadas só na pilha descartável, depois das
migrations da `main`, para ensaiar o contrato. Depois do merge da `main` com J3 e J9 (05/12/2026), a prova
detecta a integração pelo banco e roda sem SQL extra nem grant manual: os EXECUTE vêm das migrations.

Asserções da prova: ordem da API (Helena com 2 motivos antes de Gabriel; Otávio como "atua"),
caso alheio (P32) sem retorno nem papel, família recusada com 403, sem envelope cifrado na
resposta, fontes Cormorant Garamond e DM Sans carregadas, sem rolagem lateral, Otávio fora do painel, Ficha do caso em
que só atua sem Acesso da família nem Exportação, sem erro de página.

Limite observado: no slot 2 do runner, até a Agenda da `main` responde 503 (`configuracao_indisponivel`
ao montar as dependências do cofre); as provas desta pasta rodaram no slot 1 (`FFCM_PILHA_SLOT=1`).

# Evidências · J4b · Equipe do caso pelo CM responsável

Prova conectada `scripts/prova-celular/equipe-caso-conectada.sh` em pilha descartável do runner
de slots (slot 1; Deno, Auth, PostgREST e Vault locais, dados fictícios), a 1440 e 390 px. As
capturas PNG da prova foram convertidas para WebP.

| Arquivo | O que mostra |
| --- | --- |
| `referencia-equipe-r5.webp` | Recorte da R5: bloco "Equipe Envolvida" do detalhe do caso. |
| `comparativo-1440.webp`, `comparativo-390.webp` | Referência × build, lado a lado. |
| `build-equipe-1440.webp`, `build-equipe-390.webp` | Ficha de um caso sob responsabilidade do CM: seção "Equipe com acesso" no grupo Gestão do caso, com a lista de vínculos (nomes, sem identificador) e a escolha pelo catálogo do caso. O vínculo do próprio CM não é oferecido para revogação. |
| `build-equipe-concedido-1440.webp` | Depois de o CM conceder acesso a outra profissional pela tela (com motivo), antes de revogá-lo. |

Asserções da prova: catálogo do próprio caso com nomes e sem envelope cifrado; catálogo e lista
de vínculos de caso alheio → 403, com a recusa auditada; família → 403 nos dois, auditada; o
próprio CM não é opção de concessão; concessão e revogação pela tela (ciclo completo da
barreira) gravadas com o CM como autor e auditadas; Ficha do caso em que só atua sem Equipe com
acesso nem Acesso da família; Cormorant Garamond e DM Sans carregadas; sem rolagem lateral; sem
erro de página.

**Diferença visual em relação à referência (para o dono decidir):** a seção reaproveita o
componente de gestão de vínculos da Administradora (lista em colunas, seletor e motivo), já nos
tokens do Design System. A R5 mostra a equipe como cartões com foto, nome e papel ("Equipe
Envolvida"), que é uma vista de leitura, não de concessão. Trazer os cartões para esta seção muda
também a tela da Administradora e fica como proposta, não feita neste PR. No celular, nomes longos
quebram dentro da coluna "Profissional" (mesmo comportamento da tela da Administradora).

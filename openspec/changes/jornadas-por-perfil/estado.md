# Estado da J9 · Revisão do plano

## Onde está

FR-107 e tarefas 2.1–2.3 do [PR de planejamento #221](https://github.com/Trivia-Growth/Francescapp/pull/221). A implementação usa o domínio exclusivo da agregadora `api` (E12). A tela do Plano mostra a data civil da próxima revisão, permite ajustar a cadência e oferece o registro ao CM vigente. Seu dia e Casos consomem a mesma projeção de lembretes, com uma linha por caso.

## Decisões vigentes

- Cadência inicial de 30 dias. Sem revisão registrada, usa o primeiro acompanhamento ativo e, na falta dele, a criação do primeiro objetivo do plano. Casos legados sem os dois marcos usam o cadastro do caso como data-base.
- Em São Paulo, a revisão aparece nos sete dias anteriores e no dia do prazo. A partir do dia seguinte aparece como vencida. Encerrados e transferidos saem dos lembretes e da Central.
- A Administradora pode ajustar a cadência. Registrar exige CM vigente com vínculo atual, inclusive quando o CM tem perfil de Administradora. A substituição usa a regra vigente de FR-037.
- O registro é independente da revisão de um objetivo e recalcula o prazo. Substitui a decisão de novembro de não haver periodicidade obrigatória em `plano-cuidado-objetivos`.
- A ordenação de implantação conjunta é J3 (#220), J8 (#222) e migrations J9. A integração acrescenta `plano_vencido` à regra única da Central e `plano_revisado` ao sino do Portal por concessões limitadas aos owners. A aplicação isolada de J9 não instala os consumidores ausentes.

## Fronteiras e evidência

- A Edge valida sessão, origem da escrita e esquema. A RPC revalida a sessão, a assinatura das mutações e o alcance do caso. Lê o CM sob as travas usadas por mudança de responsável e revogação. A versão esperada impede repetir uma gravação incerta ou sobrescrever uma alteração concorrente.
- RLS e grants deixam as tabelas de histórico fora do acesso direto. O nome cifrado só entra na projeção autorizada do lembrete. O Portal recebe referências de revisões registradas com objetivo publicável e ainda publicáveis, sem teor clínico.
- Prova SQL focal passou no PostgreSQL descartável com `scripts/local/com-trava.sh banco scripts/local/pg.sh scripts/testar-revisao-plano-local.sh`. Cobriu prazo padrão e fronteiras de data, ajuste por CM e Administradora, recalcular e limpar lembrete, negar outro caso, negar acesso sem atestado, negar vínculo revogado e filtrar projeção para a família.

## Próximo passo

Provar em pilha local, registrar capturas a 390 e 1440 px e obter revisão independente do HEAD. A ativação depende do selo local e do CI verde.

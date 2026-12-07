# Estado — caderno-v2-fluxos-e-telas

**Atualizado em:** 07/12/2026 · **Por:** Claude (worker Orca, item 35) · Relatório de origem: execução 1 do caderno v2 (automação, 07/12/2026).

## Onde está

PRs pequenos a partir de `origin/main`, todos em draft: #314 (A5), #315 (A7/A8, este), #317 (A11 + "1 dia"), #318 (A9 + parte do I7), #322 (textos: I8, I9, I12, I18, I19 em parte), #325 (visual: I1, I2, I21), #326 (Diário: I10, I14), #327 (Novo caso: I3). Este arquivo é o registro da frente; os demais PRs trazem sua evidência na descrição.

## Evidência por PR (07/12/2026)

- #314: Vitest `financeiro-fechar-mes` 6/6 + `financeiro-receita` 8/8; capturas `fin04-*`.
- #317: Vitest 17/17; capturas `adm04-*`.
- #318: Vitest 17/17 e 35/35; **prova conectada** `equipe-caso-conectada.sh` → ok (recarga em `#paciente/<id>/equipe` como CM abre a seção; concessão sem diálogo; negativas Família/caso alheio 403 auditadas); capturas `cm04-depois-*`.
- #322: Vitest das telas afetadas (diário 14/14, fechar-mes 14/14, listas 33/33, demais 110/110); capturas `tra09-*`.
- #325: Vitest `ficha-paciente` 29/29, `componentes/ui` 106/106; Playwright família 15/15 (bancada dev); capturas `fam01-*`, `i21-*`.
- #326: Vitest `diario` 15/15; capturas `diario-*`.
- #327: Vitest 52/52 (teste com `requestSubmit` falha no `index.html` anterior); sem captura (depende da casca com sessão).
- Revisão independente (subagente, 07/12) de #314, #315, #317, #318, #322: sem bloqueio em #317/#322; achados de #314 (valor fixo e caminho de recuperação), #315 (não encerrar envio aberto de outra aba sem pedido; "não salvo" no contato), #318 (corrida com o painel de revogação), #317 (pedido só no clique comum) e #322 (mensagem só com a lista lida) corrigidos. Segunda revisão independente (07/12) de #325, #326, #327: sem bloqueio em #326/#327 (nits corrigidos); em #325 a dica não media a barra fixa e um bloco de 44rem anulava a altura dos atalhos, ambos corrigidos e medidos na bancada (dica não cobre a barra a 320 px; nenhuma palavra partida a 320/390 px).

## Última tarefa concluída

- 2 — Tarefas sem "Conferir e liberar" a cada salvamento (branch `claude/caderno-v2-tarefas-trava`).
  - `conferirBarreiraTarefas` (`web/ciclo-tarefa-cuidado.ts`) roda o protocolo existente sem clique: consulta, reconhece os resultados já definidos (salvo/não salvo), encerra no máximo uma vez a reserva aberta e libera. Se outra reserva aparecer depois do encerramento (outro envio em curso, talvez noutra aba), não insiste e a tela oferece "Conferir de novo".
  - Tarefas: a conferência roda ao abrir e depois de cada gravação; a tela diz o que foi reconhecido ("Tarefa salva.", "A alteração enviada antes foi salva e já aparece na lista.", ou que algo não foi salvo). Contato de coordenação com tarefa: confere ali mesmo; com outro envio em curso, avisa e o rascunho fica na tela.
  - Revisão independente (07/12): reserva ABERTA (envio em curso, talvez noutra aba) não é mais encerrada sozinha; só "Conferir de novo" em Tarefas ou um segundo "Registrar contato" encerram, como o clique antigo. Resultado "não salvo" reconhecido no contato aparece também quando o contato não segue.
  - Mudança de comportamento consciente: antes, um resultado pendente exigia "Entendi, liberar as tarefas"; agora é reconhecido sozinho e informado na tela. Os resultados reconhecidos são definitivos (o servidor já decidiu salvo/não salvo); nada é regravado nem repetido.
  - Evidência: `scripts/local/com-vez-js.sh pnpm exec vitest run web/tarefas-responsavel.test.tsx web/tarefas-cuidado.test.ts web/contato-coordenacao.test.tsx` → 17/17; os 7 testes novos falham com o código anterior. Capturas antes/depois 390/1440 em `docs/auditoria-visual-2026-12/evidencias-caderno-v2/cm05-*` (bancada local com serviço dublê).

## Próximo passo

Ativação de cada PR (`verificar:pr`, `scripts/pr-pronto.sh`, `verificar:ativacao`, roteiro Como testar), conforme a coordenação.

## Bloqueadores e pendências

- Nenhum PR ativado: a CI do GitHub (`verificar-ativacao`) só roda fora de draft. O check `netlify/ffcmapp-old` falha também em PRs já integrados (#310, #311): não é desta frente.
- Prova conectada só no #318; #314 e #315 provados por Vitest e bancada.
- Incomoda não feitos (pedem decisão ou são funcionalidade nova): I4 (rede caída após o envio do Novo caso), I5 (login na 2ª aba derruba a 1ª: sessão), I6 (assistente Dar acesso: caso já concedido desmarcado, código do caso, texto para o CM), I7 (nomes derivados do e-mail no seletor: vem do catálogo), I11 (campo de data da família não limpa com selecionar tudo), I13 (aviso do relatório abre outro mês), I15 (pessoa travada no registro rápido do turno: parece intencional), I16 (Abrir turno no Hoje; síntese do encerramento longe), I17 (compromisso pela busca e avisos genéricos de agenda à família), I19 em parte (Apuração no mês corrente, erro do recebimento longe do campo), I20 (aviso de tarefa atribuída; quem concluiu a tarefa).
- Decisão do dono: renomear a seção "Anamnese" para "História do cuidado" (a tabela de textos só troca o resumo da Visão). B1 (Adm sem vínculo escreve no Diário) segue com o dono.

## Decisões vigentes

- Reaproveitar rotas e protocolos existentes; nada de migration ou permissão nova sem decisão.

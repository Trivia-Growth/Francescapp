# Estado — caderno-v2-fluxos-e-telas

**Atualizado em:** 07/12/2026 · **Por:** Codex (worker Orca, item 35) · Relatório de origem: execução 1 do caderno v2 (automação, 07/12/2026).

## Onde está

#314 (A5), #315 (A7/A8), #317 (A11 + "1 dia") e #318 (A9 + parte do I7) integrados à `main`. O #322 reúne textos (I8, I9, I12, I18, I19 em parte), visual (#325, I1/I2/I21), Diário (#326, I10/I14) e Novo caso (#327, I3). Os três PRs absorvidos foram fechados e suas branches são ancestrais do #322. O HEAD aprovado `76548358` saiu de draft, passou nos gates locais e nos dois jobs de Qualidade ([execução 47947942070](https://github.com/Trivia-Growth/Francescapp/actions/runs/47947942070)).

O #330 entrou na `main` em `ebbd834e`. Na reintegração, o único conflito foi em `web/main.ts`. O guia mantém sua consulta específica e a recusa própria. A rota comum mantém o aviso de caso fora da lista depois de confirmar a leitura. O cadastro confirmado fecha o diálogo uma vez, seguindo para a Visão e o aviso de repasse no fluxo guiado ou para a atualização da lista no fluxo comum.

## Evidência por PR (07/12/2026)

- Reintegração do #322 com #330: `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh` passou em pilha descartável. Conferiu cadastro comum, repasse concorrente com auditoria, retomada pelo CM e revogação com sessão aberta. O Google Drive usou dublê de loopback.
- `scripts/e2e-conectado/leitura-administrativa-ficha.sh` passou a 390 e 1440 px. A Administradora leu as seções previstas e teve as quatro escritas recusadas. O Profissional sem vínculo recebeu 403 em quatro consultas e a Ficha ficou indisponível.
- Diário, falha observada na CI do #333: com o relógio fixado em `2026-11-07T00:30:00Z`, a expectativa antiga em UTC falhou ao esperar dia 7 e receber dia 6. Com o dia civil esperado explícito na fixture, o filtro Vitest `Falar com a equipe envia com data informada` passou 2/2 em `TZ=UTC` e 2/2 em `TZ=America/Sao_Paulo`.
- #314: Vitest `financeiro-fechar-mes` 6/6 + `financeiro-receita` 8/8; capturas `fin04-*`.
- #317: Vitest 17/17; capturas `adm04-*`.
- #318: Vitest 17/17 e 35/35; **prova conectada** `equipe-caso-conectada.sh` → ok (recarga em `#paciente/<id>/equipe` como CM abre a seção; concessão sem diálogo; negativas Família/caso alheio 403 auditadas); capturas `cm04-depois-*`.
- #322: Vitest das telas afetadas (diário 14/14, fechar-mes 14/14, listas 33/33, demais 110/110); capturas `tra09-*`. Após integrar a main, a prova da Carteira passou 8/8 com Node 22 ao restringir a asserção de estado vazio à tela React. A redação nova também coincidia com um elemento oculto da casca antiga.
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

Validar a resolução do #322 com as provas afetadas e `verificar:pr`. Publicar no mesmo PR, que já saiu de draft, conferir os jobs de Qualidade do novo HEAD e encaminhá-lo para merge pela coordenação.

## Bloqueadores e pendências

- O check do preview legado `netlify/ffcmapp-old` falhou no HEAD aprovado do #322 e também no #318. Conferir os checks de Qualidade do novo HEAD.
- Incomoda não feitos (pedem decisão ou são funcionalidade nova): I5 (login na 2ª aba derruba a 1ª: sessão), I6 (assistente Dar acesso: caso já concedido desmarcado, código do caso, texto para o CM), I7 (nomes derivados do e-mail no seletor: vem do catálogo), I13 (aviso do relatório abre outro mês), I15 (pessoa travada no registro rápido do turno: parece intencional), I16 (Abrir turno no Hoje; síntese do encerramento longe), I17 (compromisso pela busca e avisos genéricos de agenda à família), I19 em parte (Apuração no mês corrente, erro do recebimento longe do campo), I20 (aviso de tarefa atribuída; quem concluiu a tarefa).
- I4 (rede caída ao cadastrar) e I11 (prova da data da família) integrados no #328. B1 (Administradora sem vínculo escreve no Diário) segue com o dono.
- Manter o nome "Anamnese" na seção. A tabela de textos reserva "História do cuidado" ao resumo da Visão.

## Decisões vigentes

- Reaproveitar rotas e protocolos existentes; nada de migration ou permissão nova sem decisão.

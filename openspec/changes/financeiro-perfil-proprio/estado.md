# Estado · financeiro-perfil-proprio

## Ajuste do catálogo de profissionais

- A conta Financeiro criada diretamente aparecia nos seletores como histórico. A migration `20261213700000` acrescenta ao catálogo um booleano calculado a partir da existência de turno encerrado ou valor por turno registrado. O catálogo obtém a marca de uma função privada do papel de apuração e não recebe acesso às tabelas de turno ou valor.
- O seletor mantém profissionais ativos, profissionais inativos e contas Financeiro com histórico comprovado. A conta Financeiro ativa segue disponível para indicar o responsável pela despesa. A lista de Notas fiscais reutiliza o mesmo seletor.
- Passaram 38 testes focados de tela e composição de API. `scripts/local/com-trava.sh banco scripts/testar-financeiro-perfil-proprio-producao-local.sh` passou as fases A–E e as provas de concorrência, incluindo catálogo sem histórico, profissional ativo, convertido com turno e ausência de EXECUTE direto. O Chromium conferiu os seletores a 390 e 1440 px com catálogo simulado.
- Revisão independente de `b74207e2...cbbb9a2a` aprovou o isolamento da RPC e dos grants. A prova foi ampliada para cobrir valor sem turno encerrado, turno aberto e conta inativa. Notas fiscais reutiliza o filtro testado nas outras duas abas. A reversão do catálogo e do auxiliar é provada antes da reversão do #219.
- Ordem do release autorizado: migration, Edge `api` e site. A migration preserva o formato anterior quando a Edge não pede o histórico. A Edge nova só pede e envia a marca a versões do frontend que solicitam o campo por cabeçalho. Na reversão, publique a Edge compatível com a RPC anterior antes de revertê-la.

**Onde está:** todas as tarefas concluídas no PR #219 (fora de draft), branch `claude/financeiro-perfil-proprio`, base `origin/main` sincronizada por merge normal (Agenda #214 e pilhas #216 incluídas). Migrations renumeradas para `20261206400000` e `20261206400100` (faixa da fatia 7, acima da maior da main). Aguarda aprovação visual e de merge do dono.

**Decisões vigentes:** D1 do dono de 04/12/2026 (perfil próprio, sem clínico, sem vínculo). Rodada 3 de 04/12 (base da fatia 8) registrada em `design.md`. Nenhuma conta de produção muda sozinha; conversão é ato do Administrador.

## Evidência (fatos verificados na VM, 04/12/2026)

- `scripts/local/verificar-banco.sh` (com `FFCM_BANCO_SEM_PULO=1`): 2/3 suítes ok e 1 falha esperada já registrada (`testar-cadeia-migrations-sem-superusuario-local.sh`, dívida da cadeia em `20261124160000`). Em seguida `base-producao.sh` aplicou as migrations novas, inclusive `20261206400000` e `20261206400100`, como `postgres` sem superusuário sobre o esquema de produção, e passaram todas as provas `*_producao`, com as cinco fases de `financeiro_perfil_proprio_producao.sql`:
  - A: Financeiro sem vínculo lê despesas de P1 e P2, registra despesa, abre comprovante, consulta valor; catálogo com 3 casos só com `paciente_id` e `nome_cifrado`, equipe sem família, auditado.
  - B: Diário, Anamnese, Plano, Saúde, Tarefas e Meu turno negados ao Financeiro com vínculo forçado; contraprova: profissional vinculado lê os seis.
  - C: profissional sem marca, família e profissional marcado fora do vínculo negados e auditados; marcado continua com o caso vinculado.
  - D: conversão negada a Financeiro, à própria conta e com vínculo ativo (`vinculo_ativo`), versão divergente e conta sem marca (`conflito`); conversão ok encerra sessões, apaga a marca, é idempotente; sessão nova do convertido lê P2 e é negada nos seis clínicos.
  - E: impacto e reversão nos rascunhos.
- Vitest focais: `financeiro.test.tsx` 30, `financeiro-concessao-administracao.test.ts` (com conversão), `financeiro-perfil-nativo.test.ts` 6, `navegacao-casca.test.tsx` 13, simulador e tabela de encaminhamento 14: todos passaram.
- Playwright: `administracao-carregamento`, `administracao-primitivas`, `administracao-capturas`, `financeiro-controles-proprios`, `conforto-celular`, `administracao-indice` passaram após a troca de campos por listas; `agenda-financeiro.mjs financeiro` passou.
- Capturas por perfil e pranchas: `/home/lucas/.orca/bots/devinho/reports/francescapp-financeiro-perfil/`.

## Revisão independente (codex, relatório em `francescapp-financeiro-perfil/revisao-independente.md`)

Três bloqueantes e cinco importantes sobre `7af2ae44`. Tratados:
1. Lista de habilitação de crise quebrava com concessão `financeiro`: contrato aceita o perfil e a tela o mostra sem marca (Vitest de contrato e de tela).
2. Helper de negativa aceitava 22023 por NULL: agora `is not true`, com autoteste; a correção revelou que o Plano respondia 55000 por falta do segredo HMAC na fixture, corrigido.
3. Reversão aceitava função divergente: confere contagem da âncora e aborta antes de mexer em conta; fase E confere convite, policy e gatilho.
4. Corrida com concessão de vínculo: trava da conta antes da leitura de vínculos e gatilho que recusa vínculo de conta Financeiro (inserção e reabertura provadas).
5. Conta de acesso gerenciado: conversão recusada (provado), consulta de impacto marca `acesso_gerenciado_nao_convertivel`; nova entrada do convertido provada pela admissão real (`api.admitir_sessao_nativa`).
6. Caminhos de turno só por vínculo: fechados pelo gatilho (conta Financeiro não tem vínculo vigente).
7. Histórico de ex-profissionais: catálogo com `ativo` e listas com "(histórico)"; valor novo só para ativo (Vitest).
8. Limite do catálogo: documentado em `design.md` (P7), sem paginação nesta fatia.
Também acrescentadas: autoconversão do Administrador e conversão de outro Administrador recusadas. Prova SQL A–E verde depois das correções.

### Rerrevisão (`revisao-independente-2.md`, sobre `58963d64`)

1. Bloqueante, gate comum de turno só por vínculo: `operacao.autorizar_execucao_turno` passa a recusar o perfil `financeiro` (troca por âncora; reversão correspondente). Prova B ampliada com catálogo da execução e recibo de exportação de turno: negados ao Financeiro com vínculo forçado, contraprova do profissional vinculado ok.
2. Limite do catálogo: recorte registrado em P7 (sem paginação nesta fatia).
3. Conta gerenciada: tela explica que conta de Acessos e conta com marca de crise não são convertidas e indica o convite novo.
4. Valor novo para inativo: registrado em P7 como orientação de interface, não regra; o banco segue como antes.
5. Fase A ganhou a apuração com auditoria; fase B ganhou a Carteira (negada ao Financeiro, lida pelo profissional vinculado). A disputa conversão × concessão de vínculo foi provada com duas conexões reais (`financeiro_perfil_concorrencia_producao.sql`, dblink), nas duas ordens, com a espera conferida: concessão primeiro → conversão recusada com `vinculo_ativo`; conversão primeiro → concessão relê a conta e é recusada; escrita direta depois → gatilho recusa.

Terceira passada do revisor (`revisao-independente-3.md`): bloqueante resolvido, nenhum outro bloqueante; ajuste menor da mensagem de conversão aplicado.
Prova SQL A–E verde após esta rodada.

## Gate de ativação (05/12/2026, base mesclada `dcc3552f`)

`verificar:ativacao` com Deno no PATH: rc=0 (Vitest 210 + 137 + 372 + 853 + 1.215 ok, pulados os já previstos; Playwright 263 ok e 14 pulados). Uma rodada anterior teve 2 timeouts em `ficha-casca.pw.ts` enquanto o worktree era editado; o arquivo isolado passou 15/15 e a rodada limpa passou inteira. `verificar-banco`: 2/3 ok + 1 falha esperada já registrada; `base-producao.sh` com todas as provas `*_producao` verde, inclusive concorrência e fases A–E.

## Selo e CI (05/12/2026, HEAD `6e2d3b73`)

`verificar:pr` (com `VITEST_MAX_WORKERS=2`): Vitest 2.282 ok, Playwright 263 ok e 14 pulados, Deno ok, banco 2/3 + 1 falha esperada, `base-producao.sh` com concorrência e fases A–E verdes; selo gravado. Uma rodada anterior teve um timeout em `acesso-casca-sistema.pw.ts` com a VM em carga ~100; a rodada com a VM calma passou inteira. `scripts/pr-pronto.sh` tirou o PR de draft. CI: `verificar-ativacao` e `verificar-banco` verdes (ffcmapp-old ignorado por instrução).

## Próximo passo

Aprovação visual e de merge do dono. Nada aplicado em produção; a conversão das contas reais depende dele.

## Pendências e bloqueadores

- Login por senha para a conta do Financeiro (acessos gerenciados) não coberto; convite por Google Workspace.
- A sessão segue entregando `consultar_pacientes_vinculados` ao perfil (sem efeito de autorização).
- Produção: migration não aplicada; conversão das contas reais depende do dono (rascunho de impacto em `supabase/drafts`).

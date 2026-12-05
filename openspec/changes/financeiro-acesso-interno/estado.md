# Estado · financeiro-acesso-interno

**Onde está:** PR #248 (draft), branch `claude/financeiro-interno`, base `origin/main` `dabc8c1e`. Tarefas 1.1 a 3.1 concluídas, com os achados da revisão independente tratados. Falta 3.2: `verificar:pr` com selo, `pr-pronto` e CI.

**Decisões vigentes:** perfil próprio do #219 (D1 de 04/12/2026). Entrada interna com os mesmos controles das demais contas internas (Orca 27). Financeiro gerenciado só por e-mail e senha; por Google, o caminho é o convite de Equipe do #219. Revogar uma sessão corta só aquela sessão, como nas demais contas internas; para cortar a entrada da pessoa, revoga-se a concessão ou desativa-se a conta. Migration na faixa reservada `20261210100000–20261210199999`.

## Evidência (fatos verificados na VM, 05/12/2026, após as correções)

- `scripts/testar-financeiro-acesso-interno-producao-local.sh` (trava `banco`, esquema de produção + migrations novas como `postgres`, contêiner próprio): rc=0, marcas A–F e `FASE_F_FREIO_OK`.
  - A: profissional e a própria conta Financeiro não criam conta Financeiro (negado, auditado, nada gravado). Financeiro gerenciado por Google pela Administradora: `entrada_invalida`, sem acesso nem concessão. Criação interna pela reserva e confirmação atestadas. Entrada recusada antes do OTP; depois dele, sessão com perfil e função `financeiro`, concessão `financeiro`/`interno` vinculada sem marca, quatro passos auditados. Família interna criada para as negativas.
  - B: despesas de P1 e P2 conferidas por identificador, leituras auditadas. Registro com comprovante e upload dos bytes como `authenticated` pela policy do Storage, com a sessão interna; recusados: upload por profissional sem marca, upload repetido e objeto avulso. Leitura dos comprovantes pela policy, negada ao profissional sem marca. O ensaio não traz `storage.objects`, então a prova usa um stub com as mesmas policies de `20261126200500`. Valor, apuração e catálogo aceitos e auditados (a conta aparece no catálogo como `financeiro` ativo); o conteúdo de valor e apuração é provado nas suítes próprias. Vínculo novo recusado. Com vínculo forçado, nove leituras clínicas negadas; contraprovas lidas por profissional Google e por profissional INTERNO vinculados (isola perfil, não método).
  - C: profissional interno vinculado a P1: negado sem marca, vê P1 com marca (P2 negado), negado de novo sem marca. Família interna negada em despesa, catálogo e comprovante (decisão e policy). Gate do turno falso para a conta Financeiro e verdadeiro para o profissional interno.
  - D: OTP no lugar da senha, sessão alheia e sessão inexistente negados. Um fator por vez, desfeito e reconferido na mesma sessão: concessão revogada, conta desativada, e-mail trocado e e-mail desconfirmado no Auth cortam despesa, catálogo e leitura do comprovante (auditados) e a entrada nova. Sessão revogada, encerrada ou expirada: a antiga segue negada e uma entrada nova legítima é admitida e opera.
  - E: a conta Financeiro não converte alvo conversível (contraprova: a Administradora converte o mesmo alvo). Conversão recusada (`conflito`) para a conta Financeiro interna e para profissional interno marcado; perfis e função conferidos com `IS DISTINCT FROM`.
  - F, como `postgres`: com conta Financeiro existente, a reversão aborta com `FAI_REVERSAO_COM_CONTAS_FINANCEIRO`, exigido pelo runner na saída. A trava agora lê como dono de acessos, por causa do FORCE RLS. Sem ela, a reversão desfaz e preserva dono, ACL, SECURITY e configuração das duas funções.
- `scripts/testar-financeiro-perfil-proprio-producao-local.sh` (com a reversão desta fatia encadeada antes da do #219): rc=0, A–E e concorrência.
- Vitest: `web/acessos-administracao.test.tsx` 15 ok (inclui Google desabilitado para Financeiro); `auth-nativo/interno.test.ts` 13 ok (o caso novo falha sem o contrato).
- `verificar:rapido`: typecheck e lint ok.

## Próximo passo

`verificar:pr` com selo no HEAD final, `scripts/pr-pronto.sh`, CI verde.

- Rerrevisão (`revisao-independente.md`, seção Rerrevisão): sem bloqueante; os três pontos restantes foram tratados (Storage pela policy, auditoria de P2, valor e apuração, mensagem exata do freio, troca conferindo `prosecdef` e `proconfig`).

## Pendências e bloqueadores

- Não existe tela de revogação de conta de equipe para nenhuma conta; a revogação está provada no banco.
- Storage provado por stub com as policies da migration, não pelo Storage real da plataforma. No roteiro "Como testar", enviar e abrir um comprovante com a conta interna cobre o caminho real.
- Arquivamento: depende do arquivamento de `financeiro-perfil-proprio`, porque o delta modifica FR-094, que entra por ele.
- Produção: migration não aplicada; nada criado fora do banco descartável.

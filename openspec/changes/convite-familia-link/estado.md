# Estado — convite-familia-link

**Atualizado em:** 15/12/2026 · **Branch:** `claude/convite-familia-link` · **Por:** Claude (worker do Devinho)

## Onde está

PR #375. A revisão independente (`revisao-375.md`, sobre `5781f9c4`) liberou o merge desligado com ressalvas. As correções dos achados 1 a 3 estão no código e nas provas e aguardam a nova rodada de banco, e2e, selo e CI (tarefa 1.7).

## Última tarefa concluída

- Correções da revisão (parte da 1.7): `testar-convite-familiar-link-producao-local.sh` exit 0 em 15/12 14:17–14:18 (as 4 marcas mais o ticket em claro recusado e a chave do banco fechando o aceite; reversão incluindo `link_convite_familiar_fechado`). E2e conectado no slot 3 exit 0 em 15/12 14:18–14:20 (as 3 marcas; o conteúdo lido de `prova_cifrada` não ativa; o ticket resgatado recebe 403 com a chave do banco desligada). Vitest: `link-convite-familiar.test.ts` (só o token abre) e `rotas-convite-familiar.test.ts` (desativar passa do interruptor da Edge).

- `tasks.md` 1.4 Prova conectada.
- Evidência: `scripts/testar-convite-familiar-link-producao-local.sh` exit 0 em 14/12 21:08–21:09 (ensaio sobre o esquema de produção: marcas `CONVITE_LINK_GERACAO_RESGATE_AUTORIZACAO_OK`, `CONVITE_LINK_REGENERACAO_REVOGACAO_OK`, `CONVITE_LINK_EXPIRACAO_CANCELAMENTO_USO_UNICO_OK`, `CONVITE_LINK_AUDITORIA_TETO_OK`; prova do #348 intacta; reversão e reaplicação duas vezes, guarda de reaplicação e bloqueio com link gravado). `FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/convite-familiar-link.sh` exit 0 em 14/12 21:13–21:15 (marcas `CONVITE_LINK_CM_NEGADO_OK`, `CONVITE_LINK_TELA_ACEITE_PORTAL_USO_UNICO_OK`, `CONVITE_LINK_REGENERAR_REVOGAR_UNIFORME_INTERRUPTOR_OK`; negativo de outro caso no portal; capturas 390 e 1440 px fora do repositório). Vitest da página (`web/convite-familiar-link.test.mjs`, `web/convite-familiar-retomada.test.mjs`) e de cabeçalhos/rotas verdes.

## Próximo passo

- `tasks.md` 1.7: rodar de novo `testar-convite-familiar-link-producao-local.sh` e o e2e conectado (janela), refazer o selo `verificar:pr` (Node 22) e o `pr-pronto.sh` no HEAD novo, CI verde.

## Bloqueadores

- Selo `verificar:pr` e CI ainda não rodaram depois das correções da revisão. Banco e e2e já rodaram de novo (ver abaixo).

## Achados baixos da revisão (registrados, sem mudança de código)

- **4 · OTP de produção:** antes de ligar, ler o OTP de e-mail no painel do Auth de produção e gravar o mesmo valor em `FFCM_AUTH_OTP_VALIDADE_SEGUNDOS`, ou deixar ausente se for 3600. Se a Edge prometer mais do que o Auth cumpre, a tela mostra uma validade maior que a real (falha fechada, mas confunde).
- **5 · Teto global de resgate (60 por minuto):** pode ser esgotado por qualquer um, o que atrasa famílias legítimas em até um minuto e gera auditoria de negados. Risco aceito, já no `design.md`. Antes de divulgar em escala, acompanhar `convite_familiar.resgatar_link` negado e, se houver abuso, acrescentar limite por origem na borda.
- Notas 6 a 8 da revisão: a limpeza do link depois do aceite fica para a política de retenção. Faltam as provas de família e de profissional recusados na rota (a mesma checagem de perfil da CM, já provada) e de dois aceites concorrentes (trava do #348 e OTP de uso único).

## Decisões vigentes nesta mudança

- 14/12/2026, dono: link copiável no lugar do e-mail real (proposal).
- 14/12/2026, coordenador: só a Administradora gera e desativa; CM titular em fatia seguinte (design, decisão 5).
- 14/12/2026, coordenador: validade configurável, padrão e teto 24 h, limitada pelo OTP do Auth (design, decisão 4).
- 15/12/2026, coordenador sobre a revisão do #375: o banco não guarda ticket reapresentável (design, decisão 2), desativar com a Edge desligada segue a spec e a chave do banco fecha também o aceite (design, decisão 8).

## Pendente de confirmação do solicitante

- Ajuste do OTP de e-mail do Auth em produção (hoje 1 h no padrão) e o valor de `FFCM_AUTH_OTP_VALIDADE_SEGUNDOS`; até lá o link de conta nova vale 1 h.

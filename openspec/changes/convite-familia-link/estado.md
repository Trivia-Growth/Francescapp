# Estado — convite-familia-link

**Atualizado em:** 14/12/2026 · **Branch:** `claude/convite-familia-link` · **Por:** Claude (worker do Devinho)

## Onde está

O convite por link copiável funciona de ponta a ponta na bancada local, com os interruptores ligados só lá: a Administradora gera o link na ficha, a família abre, cria a senha e entra no portal do caso. Em produção nada muda até ligar as chaves.

## Última tarefa concluída

- `tasks.md` 1.4 Prova conectada.
- Evidência: `scripts/testar-convite-familiar-link-producao-local.sh` exit 0 em 14/12 21:08–21:09 (ensaio sobre o esquema de produção: marcas `CONVITE_LINK_GERACAO_RESGATE_AUTORIZACAO_OK`, `CONVITE_LINK_REGENERACAO_REVOGACAO_OK`, `CONVITE_LINK_EXPIRACAO_CANCELAMENTO_USO_UNICO_OK`, `CONVITE_LINK_AUDITORIA_TETO_OK`; prova do #348 intacta; reversão e reaplicação duas vezes, guarda de reaplicação e bloqueio com link gravado). `FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/convite-familiar-link.sh` exit 0 em 14/12 21:13–21:15 (marcas `CONVITE_LINK_CM_NEGADO_OK`, `CONVITE_LINK_TELA_ACEITE_PORTAL_USO_UNICO_OK`, `CONVITE_LINK_REGENERAR_REVOGAR_UNIFORME_INTERRUPTOR_OK`; negativo de outro caso no portal; capturas 390 e 1440 px fora do repositório). Vitest da página (`web/convite-familiar-link.test.mjs`, `web/convite-familiar-retomada.test.mjs`) e de cabeçalhos/rotas verdes.

## Próximo passo

- `tasks.md` 1.5: selo `verificar:pr` (pedir janela), PR fora de draft por `scripts/pr-pronto.sh`, CI verde.

## Bloqueadores

- `verificar:pr`, `verificar:ativacao` e a CI ainda não rodaram no HEAD.
- Revisão independente de segurança pendente.

## Decisões vigentes nesta mudança

- 14/12/2026, dono: link copiável no lugar do e-mail real (proposal).
- 14/12/2026, coordenador: só a Administradora gera e desativa; CM titular em fatia seguinte (design, decisão 5).
- 14/12/2026, coordenador: validade configurável, padrão e teto 24 h, limitada pelo OTP do Auth (design, decisão 4).

## Pendente de confirmação do solicitante

- Ajuste do OTP de e-mail do Auth em produção (hoje 1 h no padrão) e o valor de `FFCM_AUTH_OTP_VALIDADE_SEGUNDOS`; até lá o link de conta nova vale 1 h.

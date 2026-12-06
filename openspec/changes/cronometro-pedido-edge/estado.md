# Estado — cronometro-pedido-edge

**Atualizado em:** 06/12/2026 · **Branch:** `claude/server-timing` · **Por:** Claude (worker Orca)

## Onde está

Aprovado na reconferência independente e com a ativação local verde. Sai de draft.

## Última tarefa concluída

- `tasks.md` 1.6b.
- Evidência: `verificar:ativacao` (`PATH` com `~/.deno/bin`) em `cd4b3ccb`, exit 0. Contratos 215, cadastro 137 (+9 pulados), funções 396 (+6), web e proxy 930 (+16), mais 1.324; prova de celular: 275 cenários passaram.
- **Limitação:** sem mudança de SQL, as provas de RLS não são selecionadas. O cronômetro não toca em decisão de autorização.

## Próximo passo

- 1.6c: CI; merge pela coordenação. O #258 entra depois, empilhado sobre este PR.

## Bloqueadores

- Merge depende da autorização do solicitante.

## Decisões vigentes nesta mudança

- `FFCM_SERVER_TIMING` desligado por padrão. Cabeçalho e registro levam só etapa, contagem, ms e o padrão de rota (`proposal.md`).

## Pendente de confirmação do solicitante

- Ligar o cronômetro em produção, e em que modo (`registro` não expõe nada ao navegador), fica para quando o dono liberar.

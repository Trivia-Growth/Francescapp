# Estado — cache-chaves-vault-isolate

**Atualizado em:** 05/12/2026 · **Branch:** `claude/cache-chaves-vault` · **Por:** Claude (worker Orca)

## Onde está

Versão simples aprovada na reconferência final. `main` integrada com o #275 já mergeado, base `main`, ativação local verde. Sai de draft.

## Última tarefa concluída

- `tasks.md` 1.3h: `verificar:ativacao` em `09246f3e`, exit 0. Contratos 215; cadastro 137 (+9 pulados); funções 398 (+6); web e proxy 942 (+16); mais 1.324; prova de celular: 275 cenários passaram.
- **Limitação:** sem SQL no diff, as provas de RLS não são selecionadas. O cache não carrega identidade.
- **Produção, sem o #258** (cronômetro ligado só para diagnóstico em 06/12/2026): o `cofre` custa p50 de 48 ms, p90 de 79 ms e máximo de 986 ms por pedido, em 104 pedidos da Visão.

## Próximo passo

- 1.3i: CI; merge e publicação da Edge `api` com a coordenação.
- 1.4: medir em produção com `Server-Timing` (`cofre;dur` perto de 0 no aquecido), uma sessão só e com autorização.

## Bloqueadores

- Merge e release dependem da autorização do solicitante.

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).
- Revogação pode levar até 15 min (dono, 06/12/2026): a janela limita a aquisição, sem guarda a cada uso.

## Pendente de confirmação do solicitante

- Nenhuma.

# Estado — cache-chaves-vault-isolate

**Atualizado em:** 05/12/2026 · **Branch:** `claude/cache-chaves-vault` · **Por:** Claude (worker Orca)

## Onde está

Versão simples por ordem da coordenação (06/12/2026), empilhada sobre o #275, já aprovado. É um `Map` por isolate com janela de 60 s pelo relógio monotônico, falha fechada em erro e teto de 8. Falta a reconferência final.

## Última tarefa concluída

- `tasks.md` 1.3f: simplificação.
- Evidência:
  - `cofre-nativo`, `compor-pacientes-nativo` e `concessoes-equipe-rota`: 52 testes passaram.
  - Testes curtos cobrem: fresco e vencido; erro sem gravar; carga vencida; relógio civil recuando; pedido termina com o material que recebeu; descarte por falha de verificação; destino e teto; cópias de idempotência.
- A medição local (1.3d) continua válida para o ganho no aquecido: sem pedidos simultâneos, a taxa de acerto não muda.

## Próximo passo

- 1.3g: reconferência final; depois ativação, sair de draft (depois do #275) e CI.

## Bloqueadores

- Revisão independente pendente.
- Nada em produção nesta etapa (suspensão de 06/12/2026).

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).
- Revogação pode levar até 15 min (dono, 06/12/2026): a janela limita a aquisição, sem guarda a cada uso.

## Pendente de confirmação do solicitante

- Nenhuma.

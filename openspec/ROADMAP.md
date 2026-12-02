# Roadmap do OpenSpec

## Idempotência ao criar orientações e encaminhamentos

Pendente de detalhamento e implementação em change própria. Referências FR-018 e FR-019.

Como profissional que registra uma orientação ou um encaminhamento, quero repetir o envio após uma falha de rede sem criar dois registros.

Hoje os dois runtimes validam `x-chave-idempotencia` nessas rotas. A criação aceita a mesma chave mais de uma vez e pode criar entidades distintas. A revisão de uma entidade existente usa a versão esperada e recusa uma versão desatualizada com `409 conflito_versao`.

Na futura change, provar que repetir a criação com a mesma chave e o mesmo conteúdo devolve a entidade original. Reusar a chave com conteúdo diferente deve devolver `409 conflito_idempotencia`, inclusive sob concorrência. Manter a autorização vigente e a proteção por versão nas revisões.

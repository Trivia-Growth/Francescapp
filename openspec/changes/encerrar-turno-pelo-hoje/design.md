## Context

FR-055 e FR-057 exigem turno próprio, vínculo vigente, passagem publicada e confirmação do encerramento.

## Decisions

- O botão no Hoje abre diretamente a seção de passagem da ficha, após a verificação de vínculo do fluxo de Retomar turno.
- O assistente coleta resumo em atividade e pendências em próximo passo. A área vem da configuração de passagem já validada pelo servidor. A data civil acompanha o dia da passagem em America/Sao_Paulo. Esses valores são apresentados na revisão. O instante do encerramento continua sob responsabilidade do servidor.
- A confirmação publica a passagem e em seguida usa a mesma barreira e RPC da ficha. Em caso de recusa ou resposta perdida, a recuperação usa a versão e as chaves existentes. Uma passagem já publicada pode ser usada ou revisada.
- A síntese permanece uma evolução publicada para a equipe. Conteúdo já registrado no turno continua consultável, sem cópia automática para a passagem.

## Risks / Trade-offs

Publicação e encerramento são operações distintas. Uma falha no encerramento pode deixar a passagem publicada e o turno aberto para recuperação. Configuração de área ausente continua bloqueando publicação.

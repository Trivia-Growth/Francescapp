## Por que

Achado 4 da revisão independente do #258 (05/12/2026). Em `configuracao-servidor.ts`, quando a releitura da configuração falha, o mapa anterior valia **sem limite de idade**. Um interruptor `ffcm.*` desligado na tela podia continuar ligado enquanto a leitura falhasse. Além disso, num processo frio com o banco fora, valia o padrão de ambiente, e um ambiente `true` mantinha o módulo aberto sem confirmação do banco.

A coordenação decidiu em 05/12/2026: idade máxima e falha fechada para os interruptores. O módulo fica desligado se não der para confirmar dentro do limite.

## O que muda

- **Idade máxima de 60 s** desde a última leitura confirmada pelo banco. A janela normal de cache de 30 s continua.
  - Dentro da idade, uma releitura que falha mantém a última leitura.
  - Depois disso, o mapa antigo deixa de valer.
- **`servicoAtivo` (interruptores):** sem leitura confirmada dentro da idade, devolve `false`. Vale para banco fora, processo frio sem leitura e releitura falhando há mais de 60 s. Com leitura confirmada, o padrão de ambiente só vale para chave ausente ou de tipo errado, como antes.
- **`numeroConfigurado`, `listaConfigurada` e `textoConfigurado`:** sem leitura confirmada dentro da idade, caem no padrão de código, que é a faixa segura.
- A decisão substitui a regra de 11/11/2026 ("o ambiente é o interruptor de última instância quando o banco não responde"). Agora, sem banco, o módulo fica desligado.

## Impacto a observar

- **Na Nano, sob swap, mais módulos podem aparecer como indisponíveis.** Com o banco em swap, a leitura de configuração (prazo de 3 s) falha mais. Quando a releitura falhar por mais de 60 s, os módulos com interruptor aparecem como indisponíveis em vez de abertos. É o efeito pedido (falha fechada), mas aumenta a chance de tela "indisponível" enquanto o banco estiver degradado.
- A retentativa no processo frio (13/11/2026) continua.

## Requisitos

FR-085 e S2 preservados: a configuração pode baixar o teto, nunca subir, e a faixa continua sendo a interseção. A disponibilidade de serviço não é autorização: as rotas continuam validando sessão, concessão e atestado.

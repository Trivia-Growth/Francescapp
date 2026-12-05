## Por que

O dono apontou a montagem da página como a maior causa da sensação de lentidão: a tela só pinta depois do backend, sem carregamento progressivo. A bancada de 05/12/2026 (build de produção, dublês com 250 ms por leitura e 230 ms na sessão, CPU 4× mais lenta) confirmou três causas comuns a todas as telas e uma da Central:

- a casca só pede `/api/sessao` depois de avaliar o pacote principal (~1 s com CPU 4×; 1,0–1,3 s em produção anônima);
- quem já tem sessão na aba vê a tela de entrada piscar nesse intervalo e, depois, regiões que entram empurrando o conteúdo (CLS de 0,07 a 0,16, e 1,32 no Portal da família);
- várias regiões trocam o conteúdo por uma frase "Carregando…" sem a forma do que vem;
- a Central da Administradora só pede casos em atenção e indicadores, que são a primeira dobra dela, depois de os avisos responderem.

## O que muda

Fatia 1 (este PR), abertura e telas da equipe e do Financeiro:

- `web/abertura.ts`, entrada mínima e com `blocking="render"`, pede a mesma consulta de sessão antes do pacote principal e troca a tela de entrada pela forma da casca enquanto a sessão presumida da aba é confirmada. `ClienteFFCM` adota a resposta uma vez, com toda a validação atual.
- A casca reserva o lugar da barra e da lateral desde a forma, e o rodapé fica abaixo da dobra enquanto as regiões carregam.
- Espera com forma (`EsperaComForma`) no lugar dos "Carregando…" de Seu dia, Central e resumo da carteira; a lista de Casos reserva a dobra.
- A Central pede casos em atenção e indicadores sem esperar os avisos. A prioridade de Seu dia (`priorizar-seu-dia-login`) continua.
- O gesto sobre Agenda e áreas administrativas pré-carrega só o código da tela.
- Bancada `scripts/prova-celular/carregamento-progressivo.mjs` para medir antes e depois.

Fatias seguintes, cada uma em PR próprio: Ficha/Visão (regiões abaixo da dobra sob demanda) e Portal da família (CLS de 0,6 a 1,3).

## Capacidades

### Capacidades modificadas

- `interface-e-navegacao` recebe o requisito de abertura progressiva da casca.

## Impacto

Casca web, Central, Seu dia, Casos e provas com dados fictícios. Sem migration, sem mudança de contrato de API, de CSP, de Trusted Types, de audiência ou de política de cache: dado clínico continua no "mostra o guardado e relê" de 60 s, e a troca de conta continua descartando tudo.

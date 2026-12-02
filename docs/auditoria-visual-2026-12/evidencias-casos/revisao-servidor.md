# Casos · revalidação dos servidores de etapas e lista

A árvore local descartável `fac55b6f6845544b0a68d8e8145911e6d1a755ac` combina `d596965` (#179) com `0f57cf1` (#180). Os resultados anteriores de `c5b3217` documentam aquela versão. Esta rodada repete as provas na árvore revisada.

## SQL na árvore revisada

As duas suítes passaram em 25 s, com código 0, 2/2 e nenhuma falha esperada. O executor usou PostgreSQL 17.12.0.002, contêiner exclusivo sem rede, temporários em disco, guarda e trava do banco. A verificação também executou o ensaio do esquema referenciado de produção localmente. [Registro SQL](fac55b6f/sql.txt)

```sh
FFCM_BANCO_SEM_PULO=1 FFCM_BANCO_PARALELO=2 scripts/local/guarda-local.sh \
  pnpm run verificar:banco scripts/testar-lista-casos-rica-local.sh scripts/testar-etapas-e-andamento-local.sh
```

A suíte de etapas cobre permissões de leitura e escrita por vínculo, histórico, andamento, recusa de operador restrito e prazo local de aquisição de locks. Para leituras agregadas permitidas, verifica a quantidade e o digest do conjunto auditado e a ausência de recorte em recusas. A suíte de lista rica mantém o exercício de escopo, atestado, Agenda Workspace e revogação com dados fictícios.

## Comparação de catálogo administrativo

A repetição no build histórico de frontend `0ea7ea63` usou a fixture com `responsavel_nome` já presente para cada linha elegível, inclusive `null` quando sem nome. A entrada fez **9 GETs e 1 POST**, com **1 GET de catálogo**, embora a tabela já tivesse recebido a projeção. Abrir Filtros fez zero pedidos novos nessa versão, porque o catálogo já estava disponível. Essa rodada de interface simulada fornece a comparação para o próximo SHA, sem executar os handlers antigos. [Trilha histórica de catálogo](fac55b6f/catalogo-historico-0ea7ea63.json)

Na rodada integrada, o mesmo roteiro deve conferir zero GETs de catálogo na entrada rica com projeção completa e um GET ao abrir o filtro. O caso com nome omitido deve manter uma leitura inicial de fallback. OFF mantém a fonte de nomes da Carteira compatível. A captura R4 e os resultados conectados aguardam o SHA final de frontend.

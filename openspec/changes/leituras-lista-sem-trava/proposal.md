## Por que

A coordenação pediu em 06/12/2026 a análise das RPCs da lista de casos (`POST /api/pacientes/casos` e `GET /api/pacientes/resumo`). Em produção, `enriquecer_lista_casos` tem média de 1.011 ms, `consultar_resumo_carteira` 631 ms e `etapas_caso` 340 ms, com ~6 casos no banco. O volume não explica.

Na pilha local, por abertura da Lista, o maior custo é a conferência de sessão **dentro** das RPCs:

- `identidade.sessao_nativa` soma 148 ms em 8,4 chamadas;
- a instrução mais cara é `select … from identidade.concessao_equipe … for update`, com 17,9 ms de média numa tabela de poucas linhas, ou seja, espera de trava.

A causa é o achado aberto de `consulta-sessao-por-pedido` (design, "Achados"): `identidade.perfil_leitura_carteira` e `api.etapas_caso` conferem a sessão pela porta antiga `api.consultar_sessao_nativa`. No ramo Google, essa porta faz `FOR UPDATE` na concessão e `FOR SHARE` em usuário e sessão até o commit da RPC. As leituras paralelas da mesma pessoa se enfileiram nessa linha. É a equipe real que entra pelo Google; as contas gerenciadas de teste passam por um caminho sem trava.

## O que muda

Migration `20261214350000_leituras_lista_sem_trava.sql`. Só a conferência de sessão das leituras passa para a porta revisada sem trava, `api.consultar_sessao_pedido_nativa` (D2 de `consulta-sessao-por-pedido`). Ela tem as mesmas condições e o mesmo JSON (paridade provada naquela mudança) e grava um evento `consultar_sessao_pedido` por consulta, com a rota declarada.

- **`identidade.perfil_leitura_carteira`**, que serve `enriquecer_lista_casos`, `consultar_resumo_carteira` e `confirmar_vinculo_paciente`. Só equipe, como antes. Rota declarada: `GET /api/carteira/leitura`.
- **`api.etapas_caso`, nas operações de leitura** (`consultar`, `historico`, `lote`, `distribuicao`, `andamento`). Equipe e família, como antes. Rota `GET /api/etapas/<operação>`.
- **A escrita `api.etapas_caso('registrar')` continua com a porta com trava** (D3: a trava serializa a escrita com a revogação).

Autorização de caso, vínculo, atestado e evento próprio de cada RPC não mudam.

## Fora do escopo

- `api.tela_lista` (BFF da lista), que é a fatia 2.
- As demais RPCs que ainda usam a porta antiga: vínculos profissionais e fluxos familiares de convite e preautorização. Não estão no caminho da lista.
- `contexto_acesso_vigente` repetido dentro das RPCs (~2 por RPC) e o HMAC do e-mail no banco: ficam para a fatia 2, que admite uma vez.

## Requisitos

- **FR-039** (registrar consultas com identidade, data e objeto) é preservado: cada leitura grava o evento de sessão e o evento da própria RPC. O evento de sessão passa de `consultar_sessao_nativa`/`consultar_sessao_gerenciada` para `consultar_sessao_pedido`, agora com a rota.
- **Revogação:** a checagem continua no banco, em cada leitura. Uma revogação, encerramento ou desativação **confirmada antes** de uma leitura nega essa leitura e todas as seguintes. Uma leitura que já passou pela checagem antes do commit da revogação termina com o snapshot que a autorizou (regra D2, `READ COMMITTED`). O pedido seguinte já é recusado. É a janela da operação em curso, limitada pelo `statement_timeout` de 8 s de `authenticated` e dentro dos 15 min aceitos pelo dono. Provado com duas conexões reais em `leituras_lista_sem_trava_concorrencia_producao.sql`.

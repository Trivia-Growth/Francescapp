## Resumo

A mudança tira duas coisas do caminho de leitura: a trava exclusiva da consulta de sessão e a segunda autenticação depois da RPC. O risco a vigiar é uma sessão encerrada ou revogada continuar lendo dados. Esse risco segue fechado no banco. Toda RPC de negócio reconfere sessão, concessão e revogação na própria transação. O que muda é só o instante que vale como decisão: o da leitura, e não o fim da resposta.

## Escopo e premissas

- Netlify Function ou Edge Function com o JWT do usuário → PostgREST → RPC `SECURITY DEFINER`.
- Premissa confirmada pelo dono em 03/12/2026: basta um registro de auditoria por pedido.
- Premissa do código: as RPCs `*_privado` e as leituras da Carteira conferem `auth.sessions`, `identidade.sessao` (`revogada_em`/`encerrada_em`), a concessão vinculada e o perfil ativo dentro da transação. Exemplo: `identidade.listar_carteira_privada` usa `bloqueios_auth.travar` e `FOR SHARE`.
- A sessão familiar dedicada entra na mesma porta no Plano (lista) e na Carteira/Paciente familiar. As RPCs continuam verificando o vínculo do caso solicitado. Entradas próprias e `getClaims` ficam para outras entregas.

## O que o `revalidar` pós-RPC protegia

Em GET, o `revalidar` rodava depois que a RPC já tinha lido. Ele descartava a resposta quando a sessão ou a concessão eram revogadas durante a RPC (janela de 50 a 150 ms) ou quando o perfil mudava nesse intervalo. Ele não impedia a leitura no banco, só a entrega. A RPC tinha lido num snapshot em que a sessão estava vigente. Sem ele, o pedido se comporta como se tivesse terminado antes da revogação. Pedidos seguintes falham na porta de sessão e na RPC.

Em escrita, o `revalidar` continua. Ele classifica o resultado de uma mutação concorrente com perda de autoridade como `pendencia_externa`. O teste `compor-edicao-contato-perfil.test.ts` segue cobrindo esse caso.

## Por que a revogação continua imediata

- A porta do pedido nega sessão encerrada, revogada, removida ou expirada no Auth, concessão revogada, perfil inativo, método trocado e sessão de outro usuário. Ela lê no snapshot do comando, sem esperar trava, e cada caso tem teste SQL.
- A RPC de negócio reconfere tudo na própria transação. A revogação confirmada antes do início dela já é vista.
- O `FOR UPDATE` da consulta antiga, chamada por HTTP, durava só a transação da própria consulta (autocommit do PostgREST). Ele não protegia a leitura seguinte, só serializava as consultas paralelas do mesmo usuário. As RPCs que chamam a consulta antiga dentro da própria transação continuam com a trava (D3).

## Ameaças

| Ameaça | Caminho | Controle e evidência | Prioridade |
|---|---|---|---|
| TM-001 | Sessão revogada durante a RPC de leitura recebe a resposta. | O dado foi autorizado no snapshot da RPC, e o próximo pedido é negado. Escrita mantém o `revalidar`. Teste da memorização: `pedido.test.ts` (POST/PUT/PATCH/DELETE chamam de novo). | Baixa: a janela é a duração da RPC, e o dado era visível à sessão naquele instante |
| TM-002 | Divergência entre a consulta nova e a antiga, aceitando uma sessão que a antiga negaria. | Paridade de JSON em 10 contas (Google legado, técnica e 4 funções × 2 métodos gerenciados). Os 7 negativos usam a antiga como controle. Mutação removendo `encerrada_em` reprova a prova. | Alta se ocorrer, mitigada pela prova |
| TM-003 | Perda de autoria ou registro de sessão. | A porta grava um evento por consulta. Nas composições migradas, GET/HEAD chamam a porta uma vez, incluindo a decisão final da sessão familiar dedicada. A negativa gerenciada sem perfil registra `ator_auth_id` do JWT. Falha no INSERT aborta a consulta. A configuração indisponível pode abortar antes da gravação. O resultado da operação de negócio segue no evento da própria RPC. | Média |
| TM-004 | Dado pessoal ou termo de busca na coluna `rota`. | `rotaDoPedido` descarta a query string e resolve os literais pelo cadastro de rotas. Parâmetros, inclusive IDs, viram `~`. Caminho desconhecido vira `/api/~`. A função e o CHECK validam o formato recebido. O teste cobre um nome digitado como parâmetro ou caminho desconhecido. | Média |
| TM-005 | Cliente direto no PostgREST declara uma rota no próprio evento. | A origem do campo `rota` permanece declarada pelo chamador. O banco deriva ator, sessão e decisão da sessão, e a rota fica sem valor como prova de passagem pelo servidor. A verificação de origem ficou para outra entrega. | Baixa |
| TM-006 | Execução da porta ou das leituras internas por `anon`, `service_role` ou chamada direta. | `EXECUTE` só para `authenticated` na porta. As leituras internas não têm grant. Dono `ffcmapp_auth_nativo_owner`, membership temporária revogada. Provas de ACL e `insufficient_privilege`. | Média |

## Foco da revisão independente

- `supabase/migrations/20261203100000_consulta_sessao_por_pedido.sql`: equivalência com `identidade.sessao_nativa` e `identidade.sessao_tecnica_nativa` no caminho de consulta, roteamento e ACL.
- `netlify/functions/_shared/auth-nativo/pedido.ts` e o uso em `compor-*`: memorização só em GET/HEAD, `request` correto e nenhum fluxo de escrita via GET.
- `supabase/tests/consulta_sessao_por_pedido_local.sql`: cobertura dos negativos.

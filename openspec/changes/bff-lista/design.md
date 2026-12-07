# Design

## Contexto

Base: `origin/main` `8160a179`, com os #292 e #293 em andamento. O padrão é o de `bff-ficha`: decisões 1 a 10 e "Ajustes da implementação".

Fatos que condicionam:

- **`POST /api/pacientes/casos`** (`netlify/functions/_shared/lista-casos.ts`) faz, em série:
  - `api.listar_pacientes`: página e sinal operacional por caso, atestado `api.listar_pacientes`;
  - `api.enriquecer_lista_casos`: metadados, com atestado próprio e consumo contra repetição em `operacao.lista_casos_atestado`, de novo quando há agenda Google;
  - `api.etapas_caso` (`lote`);
  - em paralelo com Etapas, a revalidação da sessão.
  Com busca ou motivo, varre até 10 lotes de 50.
- **Resumo** (`api.consultar_resumo_carteira`) e **distribuição** (`api.etapas_caso`, `distribuicao`) são pedidos próprios, cada um com admissão e transação.
- As leituras de sessão já usam a porta sem trava D2 (#284). O plano genérico (#292) e a RLS com contexto por instrução (#293) reduziram a execução: com 200 casos, o resumo da Administradora caiu de ~1 s para ~0,1 s.

## Decisões

### 1. Um pedido para a primeira dobra da Lista

- **Rota:** `POST /api/telas/lista`. É POST, como a rota rica, porque leva filtros no corpo; corpo limitado a 4 KB.
- **Corpo:** `{ "limite": 1..50, "filtros"?: { responsavel?, situacao?, revisao?, pendencia? } }`, com os mesmos valores e restrições por perfil da rota rica. **Sem `busca`, `motivo` ou `cursor`:** esses casos continuam na rota rica.
- **Resposta 200:**

```jsonc
{
  "versao": 1,
  "perfil": "administrador" | "profissional",
  "pagina": Bloco<PaginaListaCasos>,          // itens já enriquecidos e com etapa; proximo_cursor selado pela Edge
  "resumo": Bloco<ResumoCarteira>,
  "distribuicao_etapas": Bloco<DistribuicaoEtapas>,
  "agenda": "nao_requer" | "consultar"        // "consultar": algum item precisa da interseção com a agenda Google
}
```

- **Bloco:** `{ estado: 'ok', dados } | { estado: 'sem_permissao' } | { estado: 'indisponivel' } | { estado: 'erro' }`, como na ficha. A recusa do pedido inteiro segue a tabela da ficha: 401 `nao_autenticado`, 403 `sem_permissao`, 422 `entrada_invalida` e 404 `indisponivel` com o interruptor desligado.

### 2. Agregadora no banco

- `api.tela_lista(p_sessao_id uuid, p_request_id uuid, p_comando jsonb) returns jsonb`, com owner novo `ffcmapp_tela_lista_owner` sem `BYPASSRLS`. Ela tem `EXECUTE` só nas funções que já servem cada leitura e `INSERT` só no evento de auditoria.
- **Admissão única** por `api.consultar_sessao_pedido_nativa` (D2), rota `POST /api/telas/lista`, com o perfil em variável local. Financeiro e Família são recusados antes de qualquer leitura.
- **Atestado único** da operação `api.tela_lista` sobre a entrada canônica `{limite, filtros?, request_id}`, válido por 30 s.
- **Leituras, cada uma num subbloco** (savepoint) com estado próprio:
  1. página: mesma consulta de `identidade.listar_carteira_privada` (corte, filtros e sinal resumido);
  2. enriquecimento detalhado das ids da página: mesma projeção de `api.enriquecer_lista_casos`;
  3. etapas das ids da página: mesma regra de `api.etapas_caso` `lote`;
  4. resumo: mesma consulta de `api.consultar_resumo_carteira`;
  5. distribuição: mesma regra de `api.etapas_caso` `distribuicao`.
- **Regra única, garantida por prova**, como no ajuste da ficha: a agregadora reaproveita as funções internas onde já existem (`cadastro.sinal_operacional_caso`, `identidade.resumir_sinal_carteira`). Onde a regra está no corpo de uma RPC, ela é extraída para uma função interna chamada pelas duas, sem mudar resposta, grants ou auditoria da RPC antiga. A prova SQL de paridade, por perfil e por bloco, compara dados e eventos com as RPCs separadas.
- **Plano genérico** (`plan_cache_mode = force_generic_plan`) na agregadora, como no #292.

### 3. Edge

- O domínio `telas` ganha a rota. Fluxo: autenticação no ponto único, interruptor, atestado, **uma** RPC, decifra (nome, preferência, responsável, ações) com falha isolada por item, como na rota rica, e o cursor selado da página.
- A projeção e a decifra saem de `lista-casos.ts` para funções exportadas usadas pela rota rica e pela tela.
- `agenda: "consultar"` quando algum item da página vier com `agenda_requer_consulta`. A tela não fala com o Google.

### 4. Front

- Com o interruptor incluindo o perfil, a abertura da Lista sem busca pede a tela no lugar de `casos`, `resumo` e `distribuicao-etapas`.
- A busca, o filtro por motivo e a página seguinte continuam na rota rica.
- Com `agenda: "consultar"`, o front pede a rota rica só para a página atual e substitui a próxima ação desses itens.
- 404 da tela vale para a sessão: rotas atuais, sem novo pedido à tela. 401/403 seguem o fluxo de acesso perdido. Bloco com `erro` mostra o erro só nele, e a nova tentativa vai à rota atual do bloco. Não há queda silenciosa geral (decisão 10 da ficha).

### 5. Auditoria

Os mesmos eventos de negócio das rotas separadas: `api.listar_pacientes`, `api.enriquecer_lista_casos`, `api.etapas.lote`, `api.consultar_resumo_carteira` e `api.etapas.distribuicao`. Usam o mesmo `request_id`, com um só evento de sessão `consultar_sessao_pedido`. A recusa na admissão grava um evento `api.tela_lista` negado, sem bloco.

## Ameaças (resumo)

| Caminho de abuso | Controle | Evidência |
|---|---|---|
| Profissional vê caso sem vínculo | regra de cada leitura, inalterada; página recortada pelo vínculo | SQL: S sem o caso 1; P com vínculo revogado entre dois pedidos |
| Chamada direta a `api.tela_lista` | atestado obrigatório da operação | SQL: sem atestado, expirado, de outra operação ou de outra entrada → `sem_permissao` |
| Financeiro ou Família | admissão nega antes das leituras | SQL: 403, um evento, nenhuma leitura |
| Divergência da regra da tela e da rota | funções internas compartilhadas e prova de paridade por perfil e bloco | SQL de paridade (dados e eventos) |
| Sessão encerrada ou revogada | D2 na mesma transação | SQL: revogar e pedir de novo → 401 |
| Repetição do atestado | consumo em `operacao.lista_casos_atestado`, como no enriquecimento | SQL: mesmo atestado duas vezes → `sem_permissao` |

## Plano de testes

- **SQL:** prova `tela_lista_producao.sql`, sobre o esquema de produção, com positivos e negativos por perfil (A, C, P, S, F, M), paridade de dados e eventos com as RPCs separadas, filtros por perfil, atestado, sessão, grants do owner e interruptor.
- **Edge (Vitest):** contrato, estados de bloco, 401/403/404/422, decifra que falha num item, `agenda`, cursor.
- **Front (Vitest de integração com dublês):** pedidos por abertura com a tela ligada e desligada, 404 por sessão, bloco com erro, busca pela rota rica, agenda.
- **Conectada:** medição (`medir-telas`) de antes e depois, e o roteiro "Como testar" com contas fictícias, incluindo um caso negativo.

## Virada e reversão

Migration aditiva, ensaiada sobre o esquema de produção. Edge publicada com o interruptor vazio. Ligar por perfil só com autorização. Reverter é esvaziar o interruptor, com efeito no pedido seguinte.

## Ajustes da implementação (grupo 1, banco, 06/12/2026, comunicados à coordenação)

- **Enriquecimento:** é o único miolo extraído. `identidade.casos_enriquecidos(p_ator, p_perfil, p_ids, p_detalhar, p_eventos)` tem owner `ffcmapp_carteira_owner` e é chamada por `api.enriquecer_lista_casos`, que mantém atestado, consumo, admissão, auditoria e o plano genérico do #292, e pela tela. A Edge não consegue pré-assinar o enriquecimento, porque os ids vêm da página. A função confere `p_ator = uid`, o perfil e, para Profissional, o vínculo vigente com todos os casos. O `EXECUTE` é só do owner e da tela.
- **Página, etapas, resumo e distribuição:** a tela chama as **mesmas RPCs** de hoje, na mesma transação e cada uma num subbloco. A página usa `api.listar_pacientes`, com o transporte assinado pela Edge no mesmo recorte da tela, o que a tela confere. Não há regra copiada, e a auditoria é idêntica à das rotas separadas, no mesmo `request_id`.
- **Custo aceito:** cada RPC chamada faz a própria conferência de sessão, pela porta sem trava D2, então são até 5 admissões dentro da transação, não uma. Se a medição mostrar peso, extrair as demais.
- **Recusa da página = recusa do pedido** (403/401/422). Sem a página, a Lista não tem conteúdo.
- **Sem consumo próprio do atestado da tela:** o atestado vale 30 s, para a mesma sessão e o mesmo `request_id`, como na ficha. A página e as demais leituras seguem as regras das RPCs chamadas.

## Ajustes da revisão (06/12/2026)

- **Enriquecimento na tela:** a mesma decisão auditada da rota separada. Recusa do miolo, teto de 400 ou quantidade diferente gravam `negado`; só a resposta completa grava `permitido`. A Edge trata a recusa como recusa do pedido (403) e a falha como 503, como a rota rica.
- **Etapas:** o lote só é pedido quando algum caso veio com código (leitura clínica), como na rota rica. A sessão técnica passa pela carteira sem etapa por caso (prova `TL_SESSAO_TECNICA_OK`). Recusa de Etapas → 403; falha → 503; desligado ou não pedido → página sem a coluna.
- **Front:** 401/403 e falhas da tela seguem para o resumo e para a distribuição sem reserva, e o bloco `sem_permissao` vira 403, como nas rotas. Só o 404 da tela, ou o bloco indisponível ou com erro, volta às rotas. A promessa compartilhada usa o `session_id` na chave e é descartada junto com as leituras da carteira.
- **Grant de D2 ao owner da tela:** é usado. `identidade.perfil_leitura_carteira` é SECURITY INVOKER e chama `api.consultar_sessao_pedido_nativa` com o papel da tela.

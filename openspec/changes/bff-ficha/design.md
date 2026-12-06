# Design

## Contexto

Base: `origin/main` `56d6b7e4`. Fontes: relatório de arquitetura de 06/12/2026 (fatias F3–F5), revisão independente do mesmo dia e o código da ficha (`web/main.ts`, `secoesDaFicha` e `abrirFicha`; `web/visao-caso.tsx`; tabela de encaminhamento em `netlify/functions/_shared/encaminhamento-api.ts`). Números de produção são da medição de 05/12 (Administradora); a divisão por perfil vem do código e ainda não foi medida por perfil (tarefa 1.1).

Fatos que condicionam o desenho:

- Os blocos da Visão já autorizam cada um no banco, por funções `api.*_privado(p_transporte jsonb)` com owner próprio, `security definer`, `row_security = on`, atestado da Edge e auditoria. Nenhuma tabela tem acesso direto para `authenticated`.
- O padrão novo (J3/J4a: `operacao.central_admitir`, `api.meus_casos`, `api.etapas_caso`) já recebe `p_sessao_id` e confere sessão, atestado e alcance na mesma transação, sem a RPC de sessão separada.
- A leitura administrativa (D5, PR #215, migration `20261207900000`) libera à Administradora a anamnese de qualquer caso, com `pode_editar = false` e auditoria da ação `api.ler_anamnese`.
- O Financeiro (D1) não tem ficha: a casca o leva ao Financeiro. A família não tem Visão: a ficha dela é o Portal.

## Inventário: o que a ficha pede hoje, por perfil

Rota `#paciente/:id/visao`, depois da fatia 2 de `carregamento-progressivo` (blocos abaixo da dobra sob demanda). "Dobra" indica se o pedido sai na abertura (1ª) ou ao rolar (sob demanda).

### Moldura e caminho até a ficha (todo perfil da equipe)

| # | Pedido | Traz | Nível | Nesta mudança |
|---|---|---|---|---|
| 1 | `GET /api/sessao` | sessão, perfil, capacidades | 1 | fica |
| 2–7 | `financeiro/audiencia`, `cadastro/barreira`, `avisos` (403 para a Administradora), `tour`, `pacientes/edicao/disponibilidade`, `pacientes/substituicao-case-manager/disponibilidade` | itens do menu e sondagens | 2 | fica (F4) |
| 8 | `GET /api/pacientes` | lista inteira, só para achar o caso | 2 | **sai** do caminho: a tela devolve o cabeçalho |
| — | 3 abortados e refeitos na primeira carga (`edicao/disponibilidade`, `substituicao/disponibilidade`, `pacientes`) | — | 2 | o de `pacientes` some; os outros, F4 |

### Blocos da ficha (nível 3)

| Pedido | Traz | Perfis que pedem | Dobra | Vai para |
|---|---|---|---|---|
| `GET /pacientes/:id/retrato-equipe` | foto do acolhimento (cifrada) | equipe | 1ª | tela · `cabecalho.retrato` |
| `GET /pacientes/:id/vinculo` | confirma o vínculo antes de reagir a uma recusa | equipe (só após 403) | — | some: a tela decide o caso inteiro |
| `GET /pacientes/:id/etapa` (`api.etapas_caso`) | etapa atual, versão | equipe | 1ª | tela · `blocos.etapa` |
| `GET /pacientes/:id/andamento` | andamento da etapa | equipe | 1ª | tela · `blocos.andamento` |
| `GET /pacientes/:id/pendencias` (`api.pendencia_operacao_privada`) | sinal operacional: pendências, acordo, próxima revisão, última mudança | equipe | 1ª | tela · `blocos.pendencias` |
| `GET /pacientes/:id/linha-tempo` (`api.linha_tempo_operacao_privada`) | primeira página do histórico | equipe | 1ª | tela · `blocos.linha_tempo` |
| `GET /pacientes/:id/documentos` (`api.documento_operacao_privada`) | documentos recentes; a recusa tira a aba Documentos | equipe | 1ª (`imediato`) | tela · `blocos.documentos` |
| `GET /pacientes/:id` (`api.consultar_paciente_edicao_privado`) | situação e responsável (leitura de edição) | Administradora com `administrar_cadastro` | 1ª | tela · `blocos.situacao` |
| `GET /admin/concessoes-equipe` | catálogo de responsáveis | Administradora com `administrar_concessoes` | 1ª | **sai** da abertura: só ao abrir a troca de responsável |
| `GET /pacientes/:id/plano` (`api.plano_cuidado_privado`) | objetivos ativos | equipe | sob demanda | blocos · `plano` |
| `GET /pacientes/:id/rede-cuidado` (`api.rede_cuidado_privado`) | rede de cuidado | equipe | sob demanda | blocos · `rede` |
| `GET /pacientes/:id/tarefas` (`api.tarefa_cuidado_privado`) | próximos passos | só Profissional (e CM) | sob demanda | blocos · `tarefas` |
| `GET /pacientes/:id/anamnese` (`api.anamnese_privada`) | resumo da anamnese | equipe; Administradora via D5 | sob demanda | blocos · `anamnese` |
| `GET /pacientes/:id/previa-relatos` | 3 últimos relatos da família | equipe | sob demanda | blocos · `relatos` |

**Contagem.** Administradora: 1 + 6 + 1 + 9 na abertura (com os 3 refeitos, 20) e mais 4 ao rolar; chega a 23 com a carga inteira. CM e Profissional: 1 + 6 + 1 + 7 na abertura e 5 ao rolar (o Profissional e o CM pedem `tarefas`). Os números exatos por perfil saem da tarefa 1.1.

### Família (Portal, ficha da família)

8 pedidos em 3 níveis: `familiar/sessao` → `familiar/pacientes` → `familiar/pacientes/:id/avisos`, `/rede`, `/portal`, `pacientes/:id/plano` (visão familiar), `familiar/pacientes/:id/acompanhamento`, `pacientes/:id/ultimo-turno-compartilhado`. Tudo já filtrado no servidor para o que está publicado à família. Vai para a fatia 2 desta mudança (decisão 9).

### Financeiro

Nenhum pedido de ficha. A tela nova recusa o perfil (decisão 8).

## Decisões

### 1. Duas rotas por tela: primeira dobra e sob demanda

- `GET /api/telas/ficha/:paciente_id` monta a primeira dobra: o que a pessoa vê sem rolar e o que decide a estrutura da ficha (a recusa de Documentos tira a aba; a recusa do caso derruba a ficha).
- `GET /api/telas/ficha/:paciente_id/blocos?nomes=plano,rede,…` monta os blocos abaixo da dobra pedidos pelo front. O front junta num pedido só os blocos que entram na margem de 300 px no mesmo quadro; na prática, 1 ou 2 pedidos por abertura com rolagem.
- **Por que não uma rota só com tudo:** a fatia 2 de `carregamento-progressivo` tirou da abertura seis leituras clínicas que a pessoa muitas vezes não vê, com menos eventos de auditoria clínica para um caso aberto de passagem. Uma rota única desfaria isso. **Por que não manter um pedido por bloco abaixo da dobra:** cada pedido paga sessão, atestado e transação; a lista fechada de nomes mantém a leitura sob demanda com um pedido.
- `nomes` aceita só os valores do contrato, sem repetição, até 5. Nome desconhecido ou bloco da primeira dobra é `422`.

### 2. Montagem: uma função agregadora sobre a regra única de cada bloco

Alternativas avaliadas:

| | A. Agregadora sobre funções internas por bloco (escolhida) | B. Agregadora chamando as `*_privado` existentes na mesma transação |
|---|---|---|
| Sessão | 1 admissão | 1 por bloco (até 9), cada uma com até 4 `contexto_acesso_vigente` |
| Atestado | 1, da operação `api.tela_ficha` | 1 por bloco, cada um lendo a chave do Vault dentro do banco |
| Regra de autorização | a mesma função interna usada pela rota antiga | a própria rota antiga |
| Mudança no banco | extrair o miolo de leitura de cada `*_privado` | nenhuma nas funções de bloco |
| Custo no banco | ~1 admissão + N leituras | ~N admissões + N decifras + N leituras |

**Escolha: A.** B atende "uma transação" mas não "sessão uma vez", e mantém a maior parte do custo dentro do banco. A só é segura se a regra de cada bloco tiver uma fonte só; por isso:

- Para cada bloco, o miolo de leitura (autorização do caso e do bloco, consulta, projeção) vira uma função interna `<esquema do domínio>.ler_<bloco>(p_ator uuid, p_perfil text, p_paciente_id uuid, p_opcoes jsonb) returns jsonb`, `security definer`, **com o owner do próprio domínio** (o mesmo da `*_privado`), `search_path = ''`, `row_security = on`.
- A `*_privado` existente passa a chamar essa função depois da sua própria admissão. A resposta, os grants e a auditoria dela não mudam; as provas SQL existentes de cada bloco são a prova de equivalência (tarefa 2.1).
- A função interna confere `p_ator = auth_privado.uid()` na primeira linha e nega se diferir. `EXECUTE` só para o owner da `*_privado` do domínio e para o owner da agregadora; revogado de `public`, `anon`, `authenticated` e `service_role`.
- A agregadora `api.tela_ficha(p_sessao_id uuid, p_request_id uuid, p_comando jsonb) returns jsonb` tem owner novo `ffcmapp_tela_ficha_owner`, sem `BYPASSRLS`, sem acesso a tabela clínica: só `EXECUTE` nas funções internas e na admissão. Um erro nela não lê nada que as funções de bloco não leriam para o mesmo ator.
- Cada bloco roda num subbloco `begin … exception` dentro da agregadora: a recusa de bloco (`PZ001`, `42501`) vira `sem_permissao`; outro erro vira `erro`, sem texto do erro na resposta. O subbloco é um *savepoint*; não abre transação nova.
- Os blocos que já seguem o padrão novo (`api.etapas_caso`) recebem a mesma extração; não chamam a própria admissão de novo.

### 3. Sessão conferida uma vez, no banco, na transação da leitura

- **Edge:** verifica o token pelo ponto único de autenticação. Com as chaves assimétricas ligadas, `getClaims()` local (token de 15 min, renovado pelo cookie `HttpOnly`); até lá, o caminho atual. A Edge só escolhe `session_id`, `usuario_id` e `request_id` que vão no atestado.
- **Banco:** a agregadora admite uma vez — `auth_privado.uid()` presente, `p_sessao_id` igual ao `session_id` do JWT verificado pelo PostgREST, sessão vigente em `auth.sessions` e `identidade.sessao` (sem encerramento ou revogação), concessão e perfil ativos — e guarda ator e perfil **em variáveis locais**. Nada em `set_config` (revisão, seção 1).
- **Sem trava de linha na leitura:** a admissão usa a leitura sem `FOR SHARE`/`FOR UPDATE` de `consulta-sessao-por-pedido` (D2) e as funções internas de leitura também. Escrita não passa por esta tela.
- **Revogação continua imediata nesta tela.** O dono aceitou até 15 min de atraso para o que depender só do token; aqui a checagem no banco já está na mesma transação e custa uma consulta indexada, então não há motivo para gastar essa folga em dado clínico. Fica registrado como interpretação a confirmar (seção "Pendente de confirmação").
- **Sem `db_pre_request`** e sem a RPC `api.consultar_sessao_pedido_nativa` na rota da tela.

### 4. Atestado e cifra

- Um atestado por pedido, operação `api.tela_ficha` (primeira dobra) ou `api.tela_ficha_blocos`, sobre a entrada canônica `{paciente_id, nomes?, request_id}`, validade de 30 s, como hoje. A chave de verificação é lida uma vez por transação.
- Os campos cifrados saem do banco como estão gravados. A Edge decifra com as chaves do cofre (janela de 60 s do PR #258). Falha de decifra num bloco vira `erro` só naquele bloco (como `projetarAtencao` já faz com nomes) e registra o código da falha no log sem conteúdo.
- O front nunca recebe chave nem campo cifrado.

### 5. Contrato

Esquema Zod em `packages/contracts/src/tela-ficha.ts`, reaproveitando o esquema de cada bloco (`etapaCasoAtualSchema`, `sinalOperacionalSchema`, linha do tempo, documentos, plano, rede, tarefas, anamnese, `relatosEquipeSchema`, `retratoEquipeSchema`). Cada bloco:

```ts
type Bloco<D> =
  | { estado: 'ok'; dados: D }
  | { estado: 'sem_permissao' }   // o perfil vê o caso, mas não este bloco
  | { estado: 'indisponivel' }    // fatia desligada por configuração
  | { estado: 'erro' };           // falha isolada, com nova tentativa pela rota de blocos
```

Primeira dobra (`GET /api/telas/ficha/:paciente_id`, 200):

```jsonc
{
  "versao": 1,
  "paciente_id": "uuid",
  "audiencia": "equipe",
  "perfil": "administrador" | "profissional",
  "gere_caso": true,                    // CM responsável: libera seções de gestão no menu
  "cabecalho": { "nome": "…", "preferencia": "…", "retrato": { "foto": … } | null },
  "blocos": {
    "etapa": Bloco, "andamento": Bloco, "pendencias": Bloco,
    "linha_tempo": Bloco,               // primeira página, até 10 itens
    "documentos": Bloco,                // até 5 recentes
    "situacao": Bloco                   // só presente para a Administradora com administrar_cadastro
  },
  "sob_demanda": ["plano", "rede", "anamnese", "relatos"] // + "tarefas" para Profissional/CM
}
```

Sob demanda (`GET …/blocos?nomes=`, 200): `{ "versao": 1, "paciente_id": "uuid", "blocos": { "<nome>": Bloco } }` só com os nomes pedidos.

Respostas de recusa, sem bloco nenhum e sem dado do caso:

| Situação | HTTP | Código |
|---|---|---|
| sem token, token inválido ou expirado, sessão encerrada/revogada, usuário inativo, `p_sessao_id` divergente | 401 | `nao_autenticado` |
| perfil sem ficha (Financeiro), sem vínculo vigente com o caso, caso de outra família | 403 | `sem_permissao` |
| atestado ausente, expirado, de outra operação ou de outra entrada | 403 | `sem_permissao` |
| `paciente_id` não é UUID, `nomes` fora da lista | 422 | `entrada_invalida` |
| interruptor desligado para o perfil | 404 | `indisponivel` |

`Cache-Control: no-store`; `Server-Timing` com as etapas `auth`, `cofre`, `banco`, `decifra` (duração apenas, sem identificador nem dado pessoal). O caso inexistente e o caso sem vínculo respondem igual (403), para não revelar existência.

**`gere_caso` e `sob_demanda` são orientação de interface, não autorização:** cada rota de gestão e cada bloco continuam negando no servidor.

### 6. Autorização por perfil

A tela **não cria regra nova**: cada bloco aplica a regra vigente da sua função interna. A matriz abaixo é a esperada pelo código do front e pelas decisões registradas; a tarefa 1.1 a confirma com prova SQL contra as rotas atuais antes de qualquer implementação, e qualquer divergência volta à coordenação.

| Bloco | Administradora | CM responsável | Profissional com vínculo | Profissional sem vínculo | Família | Financeiro |
|---|---|---|---|---|---|---|
| caso (admissão) | qualquer caso | casos com vínculo | casos com vínculo | 403 | fatia 2, só o vinculado | 403 |
| cabeçalho, etapa, andamento, pendências, linha do tempo, documentos | ok (regra vigente) | ok | ok | — | — | — |
| situação (edição) | ok com `administrar_cadastro` | ausente | ausente | — | — | — |
| plano, rede, relatos | ok (regra vigente) | ok | ok | — | — | — |
| tarefas | ausente (o front não pede hoje) | ok | ok | — | — | — |
| anamnese | ok via D5, `pode_editar = false`, auditoria `api.ler_anamnese` sem vínculo | ok | ok | — | — | — |

### 7. Auditoria: paridade com as rotas separadas

- **Regra:** um pedido de tela grava, na mesma transação e com o mesmo `request_id`, **exatamente o conjunto de eventos de bloco** (ação, resultado, tipo de objeto, paciente) que as rotas separadas gravariam para os mesmos blocos, **menos** os eventos de sessão `consultar_sessao_pedido` repetidos. A leitura administrativa da anamnese (D5) continua com a mesma ação e o mesmo resultado.
- Recusa na admissão (401/403 do caso) grava **um** evento da tela (`api.tela_ficha`, `negado`) e nenhum de bloco. Entrada inválida (422) falha antes de gravar, como em D1 de `consulta-sessao-por-pedido`.
- O evento só existe se a leitura aconteceu, e vice-versa: estão na mesma transação.
- **Por que paridade e não um evento por pedido com a lista de blocos:** não muda a tabela `auditoria.evento` (que não tem campo de detalhe), mantém as consultas de auditoria existentes e não decide política de dados no lugar do dono. Reduzir a auditoria é decisão do dono (revisão, seção 5, decisão 2) e fica fora desta mudança.

### 8. Financeiro e perfis sem ficha

A admissão nega o perfil `financeiro` antes de chamar qualquer função de bloco: 403, um evento `negado`, nenhum bloco tentado. A prova SQL confere que nenhuma função interna foi executada (contadores de `pg_stat_user_functions` na sessão de prova).

### 9. Família na mesma rota (fatia 2)

- Com sessão familiar, a mesma rota devolve `audiencia: "familia"` e os blocos do Portal: `portal` (acolhimento), `avisos`, `rede` (visão familiar), `plano` (visão familiar), `acompanhamento`, `ultimo_turno`. Só conteúdo publicado à família, pelas mesmas funções familiares de hoje, extraídas como na decisão 2.
- A admissão familiar é a mesma das rotas familiares (sessão dedicada ou geral, vínculo familiar vigente e opt-in, como em `consulta-sessao-por-pedido` D1).
- A escolha entre pessoas acompanhadas (`familiar/pacientes`) continua um pedido próprio, que já é o primeiro da entrada da família.
- Fatia própria porque muda outra casca (`portal-familia.tsx`) e outra admissão. Meta: Portal de 8 para 3 pedidos em 2 níveis.

### 10. Front

- Com o interruptor ligado para o perfil, `abrirFicha` pede a tela junto com a moldura, sem esperar `GET /api/pacientes`; a carteira continua guardando a primeira página para a lista, não para a ficha.
- `TelaVisaoCaso` recebe as `fontes` montadas a partir da resposta (mesmo componente, mesmos estados por bloco). `Bloco` sob demanda passa a pedir pela rota de blocos, juntando os nomes que entram na margem no mesmo quadro.
- 401/403 da tela segue o caminho atual de acesso perdido (`aoPerderAcesso`, uma vez só); `sem_permissao` de Documentos chama `negarSecaoDaFicha('documentos')` como hoje.
- Cache só em memória, pelo guardado de 60 s já existente, limpo ao sair e na troca de sessão.
- Sem queda automática para as rotas antigas quando a tela falha: falha mostra erro com nova tentativa. A queda silenciosa dobraria a carga justamente quando o banco está apertado e esconderia o defeito.

## Orçamento

Medido na pilha local (M1, M2 do relatório) e confirmado em produção só com autorização.

| Por pedido de tela | Orçamento |
|---|---|
| Idas HTTP da Edge ao Supabase | 1 (PostgREST) + 0 de GoTrue com verificação local (1 até lá) |
| Transações no banco | 1 (`xact_commit` por pedido = 1) + 0 do cofre com a janela aquecida |
| `contexto_acesso_vigente` / admissão | 1 |
| Leitura de chave de atestado no banco | 1 |
| Tempo no banco, primeira dobra, Administradora, pilha local | p50 ≤ 60 ms, p95 ≤ 150 ms |
| Tempo na Edge, primeira dobra, pilha local aquecida | p50 ≤ 150 ms |
| Tamanho da resposta | ≤ 64 KB na primeira dobra (linha do tempo ≤ 10, documentos ≤ 5) |

| Por abertura da ficha (equipe) | Hoje | Orçamento |
|---|---|---|
| Pedidos | 20–23 | ≤ 10 (1 sessão + 6 moldura + 1 tela + 1–2 blocos); ≤ 4 depois de F4 |
| Níveis em série | 3 | 2 |
| Eventos de auditoria | ~20 | blocos lidos + moldura (sem os de sessão repetidos) |
| Tempo até a primeira dobra em produção, 1 pessoa | 1,9–2,9 s | p50 ≤ 1,5 s (alvo). p95 é observação, não meta, enquanto o banco for a Nano |

Se a primeira dobra passar de 150 ms p95 no banco local, o bloco mais caro (linha do tempo ou documentos) sai para a rota de blocos antes de qualquer otimização de SQL.

## Ameaças (resumo de `security-threat-model` para esta mudança)

Ativos: dado clínico dos blocos, vínculo de caso, trilha de auditoria, chaves de cifra. Fronteiras: navegador → Netlify (cookie `HttpOnly`, regra assinada) → Edge `api` (token, atestado, decifra) → PostgREST (`api.tela_ficha`) → funções internas por bloco (owner por domínio, RLS).

| Caminho de abuso | Controle | Evidência esperada |
|---|---|---|
| Profissional pede a ficha de caso sem vínculo, ou família de outro paciente | admissão do caso na agregadora + regra de cada bloco | SQL: 403, um evento `negado`, nenhum bloco tentado |
| Chamada direta a `api.tela_ficha` com o próprio JWT, pulando a Edge | atestado obrigatório da operação | SQL: sem atestado, expirado, de outra operação ou de outra entrada → `sem_permissao` |
| Chamada direta a uma função interna com `p_ator` forjado | `EXECUTE` só para owners; `p_ator = auth_privado.uid()` | SQL de grants: `anon`, `authenticated`, `service_role` sem `EXECUTE`; ator divergente nega |
| Agregadora com erro lê além do bloco | owner da agregadora sem acesso a tabela; leitura só pelas funções internas | SQL de grants do owner; teste de que o owner não lê `cadastro.*` |
| Sessão encerrada, concessão revogada ou vínculo revogado continuam lendo | admissão na mesma transação, sem cache de autorização | SQL: revogar e pedir de novo → 401/403 no pedido seguinte |
| Divergência entre a regra da tela e a da rota antiga | uma função interna por bloco usada pelas duas | SQL de paridade por conta da fixture e por bloco; provas antigas dos blocos inalteradas |
| Auditoria perdida ou inflada | eventos na mesma transação; paridade | SQL: conjunto de eventos da tela = soma das rotas separadas − eventos de sessão |
| Financeiro chega a dado clínico | admissão nega antes dos blocos | SQL: 403 e zero chamadas às funções internas |
| Vazamento por resposta parcial | `sem_permissao`/`erro` sem mensagem nem dado; 403 sem blocos | contrato e e2e |
| `Server-Timing` vaza identificador | só nomes fixos de etapa e duração | teste de contrato |
| Nova regra assinada derruba o deploy | regra por prefixo, sem passar de 199 | contagem no `netlify.toml` e deploy de rascunho |

Hipóteses que afetam a classificação: a produção mantém `row_security = on` e owners sem `BYPASSRLS` como na referência versionada (que está atrás da produção, segundo a revisão); o atestado continua necessário enquanto a cifra morar na Edge.

## Plano de testes

Contas fictícias da fixture; nenhum dado real. Cada teste novo cobre uma falha que os existentes não pegam.

**SQL (`scripts/testar-tela-ficha-local.sh`, roda em `verificar:banco`)**

| Perfil / situação | Positivo | Negativo |
|---|---|---|
| Administradora | todos os blocos da primeira dobra e `situacao` com `administrar_cadastro`; `anamnese` sem vínculo com `pode_editar = false` e evento D5 | sem `administrar_cadastro`: `situacao` ausente |
| CM responsável | todos os blocos, `gere_caso = true`, `tarefas` | caso de outro CM sem vínculo: 403 |
| Profissional com vínculo | blocos e `tarefas`, `gere_caso = false` | vínculo revogado entre dois pedidos: 403 no segundo |
| Profissional sem vínculo | — | 403 igual ao do caso inexistente; um evento `negado`; zero funções internas chamadas |
| Família (fatia 2) | só publicado; rascunho não aparece | outro paciente, vínculo revogado, sem opt-in: 403 |
| Financeiro | — | 403, um evento, zero funções internas chamadas |
| Sessão | — | encerrada, revogada, usuário inativo, `p_sessao_id` divergente, sem `auth.uid()`: 401 |
| Atestado | — | ausente, expirado, > 30 s, de `api.tela_ficha_blocos` usado na primeira dobra, de outra entrada: 403 |
| Grants | owner da agregadora executa as internas | `anon`, `authenticated`, `service_role` sem `EXECUTE` nas internas; owner da agregadora não lê `cadastro.*` direto; interna com `p_ator` divergente nega |
| Paridade | por conta e por bloco: dados da tela = dados da rota separada; eventos de bloco iguais, sem os de sessão | — |
| Custo | `track_functions = 'pl'`: uma admissão e uma verificação de atestado por pedido; `pg_locks` sem trava de linha em leitura | — |

As provas SQL existentes de cada bloco passam sem alteração depois da extração (equivalência das `*_privado`).

**Contrato e Edge (Vitest)**: esquema de sucesso por perfil e de cada estado de bloco; 401/403/404/422; `nomes` desconhecido, repetido, da primeira dobra ou acima de 5; decifra que falha num bloco vira `erro` só nele; interruptor desligado responde 404 sem chamar o banco; `Server-Timing` só com nomes fixos; `Cache-Control: no-store`.

**Playwright (dublês)**: pedidos por perfil na abertura e na rolagem; recusa do caso; Documentos recusado; bloco com erro; interruptor desligado; família (fatia 2).

**Conectada (pilha local)**: o roteiro "Como testar" do PR, com as contas fictícias por perfil e um caso negativo de permissão, e as medições M1/M2 de antes e depois.

## Virada e reversão

1. **Banco:** migration aditiva. Primeiro a extração das funções internas, com as `*_privado` passando a chamá-las (provas antigas de cada bloco passam sem alteração). Depois a agregadora, o owner e os grants. Ensaiada sobre o esquema de produção (`verificar:base-producao`). Aplicação remota só com autorização.
2. **Edge e Netlify:** domínio `telas` publicado com o interruptor desligado. As rotas por bloco continuam publicadas.
3. **Interruptor `ffcm.telas.ficha.perfis`** no catálogo administrado (lista de perfis; vazia = desligado; exposição `servidor`; lido pela rota e devolvido em `/api/sessao` para o front escolher o caminho). Ordem sugerida: conta técnica de teste da Administradora → Administradora → Profissional/CM → família (fatia 2).
4. **Medir** antes e depois em cada passo (M1, M2; M3 só se o Docker rootless aceitar o limite).
5. **Reverter:** tirar o perfil da lista (efeito no pedido seguinte, sem deploy). Se a falha for no banco, reverter as Functions e então a migration (remover agregadora, owner e grants; as funções internas podem ficar, pois as `*_privado` as usam). Nenhum dado é migrado, então não há reversão de dado.
6. **Arquivar** a mudança só depois de uma semana com a tela ligada para todos os perfis da equipe sem regressão; então remover do front o caminho antigo da Visão. As rotas por bloco ficam, porque outras seções e o Portal as usam.

## Ajustes da implementação (fatia 1, servidor, 06/12/2026)

A tarefa 1.1 mostrou que o portão de autorização já está copiado dentro de cada função de bloco (10 a 25 KB de PL/pgSQL cada) e que a leitura de cada bloco, depois do portão, é uma projeção pequena ou uma função interna já existente (`cadastro.sinal_operacional_caso`, `cadastro.linha_tempo_caso`, `cadastro.previa_relato_equipe`). Por isso a fatia 1 ficou assim, sem mudar o que o dono aprovou:

- **Migration só aditiva.** `api.tela_ficha` e `api.tela_ficha_blocos` (com `operacao.tela_ficha_montar`, `_bloco` e `_atestado`) têm owner exclusivo `ffcmapp_tela_ficha_owner`, sem `BYPASSRLS`, com `SELECT` só das colunas projetadas, policies próprias e `INSERT` só no evento de auditoria (padrão da Central J3). As funções e rotas por bloco não mudam; reverter é esvaziar o interruptor e, se preciso, remover as funções.
- **Regra única garantida por prova, não por extração.** As projeções da tela repetem as das rotas (e chamam as mesmas funções internas onde existem). A equivalência é a prova SQL de paridade por perfil e bloco (dados e eventos). Apontar as funções antigas para projeções compartilhadas fica para a etapa "autenticação num lugar só", que já vai mexer nesses portões.
- **Admissão única pela porta revisada** `api.consultar_sessao_pedido_nativa` (leitura sem trava de `consulta-sessao-por-pedido`): um evento de sessão por pedido de tela, no lugar de um por bloco.
- **Recusa do caso** grava `api.tela_ficha`/`api.tela_ficha_blocos` negado **sem o id do caso**, como Etapas e a Ficha da equipe; caso inexistente e caso sem vínculo respondem igual.
- **Família na fatia 1** recebe 401, como nas rotas só da equipe (retrato, relatos, vínculo); o ramo familiar é a fatia 2.
- **Interruptor no banco:** perfil fora de `ffcm.telas.ficha.perfis` recebe `indisponivel` (404) depois da admissão, sem ler o caso; Financeiro e Família recebem a recusa antes do interruptor.
- **Andamento** lê todos os objetivos vigentes de uma vez (a rota lia o plano página a página, com um evento por página); grava os eventos `api.etapas.andamento` e `api.ler_plano_cuidado`.
- **Interruptores de serviço** que as rotas decidem na Edge (`ffcm.linha_tempo.ativa`, `ffcm.documentos.ativo`, `ffcm.anamnese.ativa`, `ffcm.rede_cuidado.ativa`, `ffcm.plano.ativo`, catálogo com padrão do ambiente) são decididos pela Edge da tela com a mesma função e chegam na entrada atestada (`desligados`): o bloco vem `indisponivel`, sem leitura nem evento. Os que as rotas decidem no banco (Etapas, Plano, Diário, Portal) são conferidos no banco.
- **Linha do tempo** com limite 5 (a prévia da Visão). **Documentos** com a lista inteira, como a rota.
- **Serviço desligado no banco** (Diário para os relatos, Plano para o andamento) deixa o bloco `indisponivel` sem evento; a rota antiga gravava a recusa do bloco nesse caso. Fica assim de propósito: nada foi lido.
- **Cabeçalho** (nome e preferência cifrados; situação para a Administradora) sai na mesma transação sem evento próprio; antes vinha da lista (`api.listar_pacientes`). O caso fica auditado pelos eventos dos blocos do mesmo pedido.
- **Dívida registrada:** como as projeções são cópias, uma mudança futura numa rota por bloco precisa ser repetida na tela; a prova de paridade falha quando isso não acontece (conferido por mutação em documentos e no portão de vínculo). A extração para uma fonte só fica para a etapa "autenticação num lugar só".
- **Exceção num bloco vira `erro` só nele** (subbloco desfaz a leitura e o evento dele); `sem_permissao` só vem da regra explícita do bloco.
- **Documentos na Edge (PR seguinte):** o estado de compartilhamento no Drive chega como `carregando` e é buscado sob demanda no bloco Documentos, sem atrasar a abertura (coordenação, 06/12/2026).
- **Registro da rota na Edge depende da frente de prefixo:** a tabela de encaminhamento gera o `netlify.toml` e o teste exige regra para todo domínio; a rota `/api/telas/*` entra na tabela quando a regra por prefixo daquela frente estiver na `main`.

## Ajustes da implementação (fatia 1, Edge, 06/12/2026)

- **Rota:** domínio `telas` na agregadora `api`, linhas na tabela de encaminhamento sob o prefixo `/api/telas/*` (#276); o `netlify.toml` não muda (mesma regra por prefixo e variável). Atendimento em `netlify/functions/_shared/tela-ficha.ts`, portas em `tela-ficha-dependencias.ts`.
- **Uma fonte por projeção na Edge:** a decifra de documentos, plano, rede, tarefas, anamnese, retrato e relatos saiu das rotas para funções exportadas (`abrirDocumento`, `abrirObjetivo`, `abrirDocumentoPaciente`, `abrirTarefas`, `abrirAnamnese`, `projetarRetrato`, `projetarRelatos`), usadas pela rota e pela tela; cada bloco é validado pelo mesmo esquema privado da rota (que normaliza nulos).
- **Interruptores de serviço:** a Edge decide os mesmos que as rotas por bloco decidem nela (`ffcm.pacientes.ativo` para retrato e relatos, `ffcm.pendencias.ativas`, `ffcm.linha_tempo.ativa`, `ffcm.documentos.ativo`, `ffcm.cadastro.edicao_ativa`, `ffcm.plano.ativo` para plano e andamento, `ffcm.rede_cuidado.ativa`, `ffcm.tarefas.ativas`, `ffcm.anamnese.ativa`, com o ambiente como padrão) e os manda atestados em `desligados`. A migration `20261214300000` amplia a lista aceita (a prova ponta a ponta mostrou que retrato, relatos e situação também têm interruptor na rota).
- **Documentos:** a primeira dobra traz `compartilhamento: 'carregando'` e não fala com o Google; `/blocos?nomes=documentos` lê de novo (mesma regra e evento) e confere no Drive. A mesma migration aceita `documentos` em `/blocos`.
- **Plano** na tela: primeira página (até 20) e `mais`; a continuação é a rota do Plano (o cursor selado é da rota).
- **Cabeçalho** que não decifra derruba o pedido (503), como a lista; bloco que não decifra vira `erro` só nele.
- **Tempo por etapa:** o `Server-Timing` é o da borda (cronômetro do #275, que mede auth, cofre, config e rpc); a tela não escreve o seu. A janela de 60 s do cofre (#258) vale para ela.
- **Autenticação:** ainda `getUser` no ponto atual; a troca pela verificação local do token (15 min) é a etapa "autenticação num lugar só".

## Ajustes da implementação (fatia 1, front, 06/12/2026)

- **Adaptador por abertura de ficha** (`web/tela-ficha-cliente.ts`): as fontes da Visão continuam as mesmas (mesmos componentes, mesmos formatos); cada uma pede a sua parte ao adaptador, que lê `/api/telas/ficha/:id` na primeira necessidade (um pedido compartilhado) e junta os blocos de baixo de uma mesma rolagem em `/blocos` (janela de 120 ms). Cada bloco recebe a parte da tela uma vez; releitura (nova tentativa, invalidação, volta à Visão) vai à rota do bloco, com dado novo.
- **Reserva:** 404 da tela (interruptor sem o perfil) vale para a sessão inteira: rotas por bloco, sem perguntar de novo; com a primeira dobra em voo, `/blocos` espera a resposta dela. Bloco `indisponivel` vai à rota dele (mesmo estado visível da rota); bloco `erro` mostra o erro só nele, e a nova tentativa vai à rota; `sem_permissao` chega como a recusa da rota; 401/403 da tela inteira chegam aos blocos como antes. Outras falhas da tela não caem na reserva (decisão 10).
- **Retrato** pela tela só quando a ficha abre na Visão; noutra seção, a rota dele (a tela inteira não vale o retrato). A leitura de edição da Administradora continua a da abertura pelo id (#274).
- **Sem remontar:** o adaptador vive fora da árvore React (por abertura), e a chegada de `meus-casos` (Gestão tardia) não remonta a Visão (teste do #274 mantido).
- **Plano** na Visão com até 20 objetivos vem da tela; com mais, a rota do Plano (que traz o cursor). **Documentos** na Visão sem o compartilhamento do Drive (`carregando` não entra na Visão; a seção Documentos confere).
- **Banco:** a prova conectada achou o bloco Plano recusado sem a linha `ffcm.plano.ativo` no catálogo, onde a rota o entrega; a migration `20261214420000` tira essa exigência do bloco (o Andamento continua exigindo, como Etapas).

## Decisões confirmadas pela coordenação (06/12/2026, dentro do aprovado pelo dono)

1. **Uma admissão de sessão no banco**, dentro da transação da agregadora: dá o contexto da RLS e da auditoria e mantém a revogação imediata. O teto de 15 min vale para o token validado localmente na Edge, sem `getUser`.
2. **Família na mesma rota**, com `audiencia: "familia"`, na fatia 2 (decisão 9).
3. **Auditoria por paridade** com a de hoje (D5 e leituras clínicas), sem registro extra (decisão 7).

Implementação: a fatia 1 sai só pelo lado servidor (banco e Edge, atrás do interruptor desligado), num PR próprio; o front e a regra da Netlify são de outras frentes (a rota entra no prefixo `/api/telas/*` da migração por prefixo).

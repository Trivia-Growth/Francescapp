## Por que

A ficha do caso é a tela mais lenta do app. Medição em produção de 05/12/2026 (Administradora, 390 px): **20 a 23 pedidos em 3 níveis em série**, cerca de 80 idas ao banco por abertura, de 1,9 a 2,9 s com uma pessoa e até 24 s com 2 ou 3 pessoas na Nano. Cada pedido confere a sessão até 3 vezes e abre cerca de 4 transações em 3 filas de conexão (relatório `francescapp-arquitetura-requisicoes.md`, seções 1 e 2).

O dono aprovou em 06/12/2026 a arquitetura **BFF por tela** (item 32): a Edge `api` atende **uma chamada por tela**, montada numa transação só, com a checagem de sessão feita uma vez e a mesma autorização, cifra e auditoria de hoje. A ficha é a primeira tela. Esta mudança é só a especificação; nenhum código é alterado nela.

Decisões do dono que esta mudança aplica (06/12/2026):

- **Token de 15 minutos, validado localmente na Edge, com renovação.** A Edge deixa de perguntar ao serviço de login (`getUser`) a cada pedido.
- **A revogação pode levar até 15 minutos** para o que depender só do token. Esta mudança não usa essa folga para dado clínico: a sessão continua conferida no banco, na mesma transação da leitura (design, decisão 3).
- **BFF = Edge `api` com uma chamada por tela.**

Base técnica: fatias F3 a F5 do plano de arquitetura, com os ajustes da revisão independente (`francescapp-arquitetura-revisao-fable.md`): sem `db_pre_request`, resultado da sessão em variável local e não em `set_config`, leituras sem trava de linha, autenticação num ponto único antes de mexer nas composições, metas de tempo como alvo e não como promessa na Nano.

## O que muda

- **Rota nova `GET /api/telas/ficha/:paciente_id`** (primeira dobra): cabeçalho do caso, etapa, andamento, pendências e próxima revisão, primeira página da linha do tempo, documentos recentes e, só para a Administradora, a situação de cadastro. Cada bloco vem com `ok`, `sem_permissao`, `indisponivel` ou `erro`.
- **Rota nova `GET /api/telas/ficha/:paciente_id/blocos?nomes=…`** (abaixo da dobra, sob demanda): plano, rede de cuidado, próximos passos (Profissional), resumo da anamnese e prévia dos relatos, pedidos pelos blocos que chegam perto da vista, como hoje.
- **Uma função agregadora no banco, `api.tela_ficha`**, que admite a sessão uma vez, verifica um atestado só e chama a regra de cada bloco já existente, extraída para uma função interna única (a mesma usada pela rota separada). Uma transação por pedido.
- **Auditoria com paridade:** os mesmos eventos de bloco que as rotas separadas gravariam hoje, com um único `request_id`, sem os eventos de sessão repetidos. A leitura administrativa da anamnese (D5) continua identificável.
- **Família (fatia 2):** a mesma rota devolve à família só o que está publicado para ela, montado das funções familiares existentes. O Financeiro recebe recusa, sem tocar em nenhum bloco clínico.
- **A ficha deixa de esperar `GET /api/pacientes`** (a lista inteira) para abrir.
- **Virada por configuração e reversível:** interruptor por perfil no catálogo administrado. As rotas por bloco continuam publicadas e o front antigo continua no código até a mudança ser arquivada.

Metas desta mudança, medidas antes e depois na pilha local (design, "Orçamento"):

| Medida | Hoje | Com esta mudança | Com F4 (moldura em 1) |
|---|---|---|---|
| Pedidos na abertura da ficha (equipe) | 20–23 | ≤ 10 | ≤ 4 |
| Níveis em série | 3 | 2 | 2 |
| Transações por pedido da tela | ~4 | 1 | 1 |
| Idas ao banco para os blocos da ficha (12 blocos + lista de pacientes) | ~50–55 | ≤ 3 (1 por pedido de tela) | ≤ 3 |
| Idas ao banco na abertura inteira (sessão e moldura incluídas) | ~80 | ≤ 30 | ≤ 6 (com F1–F3) |
| `contexto_acesso_vigente` por pedido da tela | 1–4 por bloco | 1 | 1 |

## Capacidades

### Novas capacidades

Nenhuma.

### Capacidades modificadas

- `interface-e-navegacao`: requisito novo de tela montada em um pedido, com primeira dobra e sob demanda.
- `sigilo-e-governanca`: requisito novo de autorização, cifra e auditoria preservadas na montagem agregada.

## Impacto

- **Banco:** migration aditiva com `api.tela_ficha`, funções internas por bloco e owner próprio sem `BYPASSRLS`. As funções `*_privado` dos blocos passam a chamar a mesma função interna, sem mudar resposta, grants ou auditoria.
- **Edge `api`:** domínio novo `telas`; uma regra assinada na Netlify por prefixo `/api/telas/*` (o limite comprovado é de 199 regras; ver dependências).
- **Front:** `web/main.ts` (seção Visão) e `web/visao-caso.tsx` passam a consumir a tela quando o interruptor está ligado para o perfil.
- **Contratos:** esquema de resposta em `packages/contracts`, reaproveitando os esquemas de cada bloco.
- **Fora:** moldura em um pedido (F4), lista de casos (F6), consolidação de RLS, chamada direta ao PostgREST, `db_pre_request`, troca do Vault por segredo da Edge. Nenhuma regra de quem vê o quê muda.

## Dependências

- **Autenticação num ponto único** (etapa 3 da revisão): a tela usa o ponto único. Enquanto as chaves assimétricas do Auth não estiverem ligadas em produção (operação que exige autorização do dono), o ponto único usa o caminho atual e a tela continua com uma transação no banco; o ganho do `getUser` vem quando a verificação local for ligada.
- **Cofre em janela de 60 s** (PR #258): sem ele, a tela ainda faz a leitura do cofre por pedido (uma transação extra no pooler).
- **Regras assinadas da Netlify:** `netlify.toml` tem 200 blocos de redirecionamento e o limite comprovado de regras assinadas é 199 (PR #269). A rota da tela só entra com uma regra por prefixo (F7) ou trocando regras existentes, nunca acrescentando uma 200ª.

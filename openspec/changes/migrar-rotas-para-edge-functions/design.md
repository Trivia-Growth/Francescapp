# Design

## Context

Decisão, medição e desenho em `executar-funcoes-no-supabase`. Este documento trata só da execução.

Ponto de partida medido em 17/11/2026: 39 arquivos de rota, 104 caminhos, 28 com parâmetro, 2.809 linhas. A composição — 21.270 linhas em `netlify/functions/_shared`, 2.106 em `packages/cadastro/src` e 5.143 em `supabase/functions/_shared` — não muda.

## Decisions

### E1 — O proxy é o mecanismo de migração, não só um guardador de cabeçalhos

A decisão D6 manteve a Netlify como proxy de `/api/*` por segurança — mesma origem, cookie selado, cabeçalhos num arquivo versionado. A consequência operacional é maior que o motivo original: com uma **tabela de encaminhamento por caminho**, cada um dos 104 caminhos escolhe seu destino de forma independente.

Isso elimina o corte único. Um caminho migra, é verificado, e os outros 103 continuam onde estavam. Se falhar, volta alterando uma linha da tabela — sem republicar função, sem tocar no cliente, sem janela de indisponibilidade.

*Consequência de ordem:* a granularidade do encaminhamento é o caminho, não o domínio. Uma função de domínio pode ser publicada no Supabase e receber só parte dos seus caminhos enquanto a verificação avança.

### E2 — Identidade migra por último, e isso só funciona por causa do proxy

`auth` é a rota de maior risco: 9 caminhos, sessão, CSRF, atestado. Fica no último lote.

O que torna isso possível: como o proxy preserva a mesma origem, o cookie de sessão selado emitido pelas rotas Netlify chega ao proxy e é encaminhado à Edge Function junto com o resto da requisição. A Edge Function lê a mesma sessão, pela mesma cadeia de validação, sem saber que quem a emitiu está em outra plataforma.

Logo, durante toda a transição há **uma só autoridade de sessão**, e as 38 rotas restantes migram contra uma identidade conhecida e estável. Trocar isso de ordem — migrar `auth` primeiro — colocaria emissão nova e consumo novo no mesmo passo, sem referência para atribuir uma regressão.

**Exceção autorizada em 04/12/2026.** O corte de identidade (9.4) foi executado antes do lote 6 (8.4). O lote 6 aguarda a decisão do dono sobre a conferência do frontend com o #157. A ordem reduz o risco operacional. A Agenda tem callback próprio em `/api/agenda/google/callback`, ainda na Netlify, e usa seu cookie selado para restaurar `x-sessao` e `x-fluxo` no retorno do Google. As demais chamadas continuam enviando esses cabeçalhos. O cookie de auth por fluxo preserva o host, `Path=/`, `Secure`, `HttpOnly` e `SameSite=Lax`. A Agenda valida a sessão pelo Auth e pelo banco sem requisitar as rotas HTTP cortadas. A entrada e a saída passaram para `auth`; a leitura de sessão permanece na `api` do passo 1.

### E3 — Lotes por risco crescente, com a matriz reexecutada a cada lote

Sete lotes, do menos arriscado ao mais. Cada um fecha com a matriz de autorização do seu domínio reexecutada **contra as Edge Functions**, não contra o runtime antigo (D5).

| Lote | Rotas | Caminhos | Conteúdo | Por que nesta posição |
| --- | --- | --- | --- | --- |
| 1 | 5 | 5 | `configuracao-sistema`, `regras-atendimento`, `auditoria`, `preautorizacoes-familiares`, `solicitacoes-titular` | Um caminho cada, nenhum parâmetro. Valida a infraestrutura comum com o menor dano possível se estiver errada |
| 2 | 4 | 16 | `barreira-acesso`, `barreira-contato`, `barreira-equipe`, `barreira-tarefa` | São as próprias barreiras. Migrar cedo e com atenção total, ainda com volume pequeno e zero parâmetro |
| 3 | 9 | 19 | `plano`, `aprovador-plano`, `aprovar-objetivo`, `campo-extra-plano`, `habilitacao-plano-crise`, `plano-crise`, `orientacao`, `encaminhamento`, `tarefas-cuidado` | Primeiro domínio com parâmetro no path. Exercita o parseamento de sufixo em volume real |
| 4 | 9 | 21 | `pacientes`, `edicao-paciente`, `contato`, `acesso-paciente`, `vinculos-profissionais`, `concessoes-equipe`, `convites-familiares`, `cancelar-convite-familiar`, `consulta-convite-familiar` | Cadastro, vínculo e concessão. Depende das barreiras do lote 2 já estarem provadas |
| 5 | 8 | 17 | `anamnese`, `diario`, `saude`, `linha-tempo`, `contexto-cuidado`, `rede-cuidado`, `pendencias`, `documentos` | Conteúdo clínico com audiência familiar. Precisa dos lotes 2 e 4 provados |
| 6 | 3 | 18 | `agenda-google`, `transcricao`, `exportacoes` | Integrações externas. `agenda-google` tem 13 caminhos em 40 linhas, mas depende de OAuth e Vault |
| 7 | 1 | 9 | `auth` | Maior risco, migra com todo o resto já provado (E2) |
| | **39** | **105** | | |

### E10 — Lote 8: rotas acrescentadas após o inventário inicial

Em `5c13ec41`, os 39 nomes da tabela E3 correspondem a funções Netlify existentes. Das 51 funções Netlify na base, 28 já têm entrada Edge. As 12 abaixo ficaram fora da tabela e nenhuma tem entrada Edge na base.

| Domínio | Funções |
| --- | --- |
| Jornada de trabalho | `turnos`, `turno-execucao`, `ficha-plantao`, `realizacao-compromisso` |
| Cuidado e operação | `avisos`, `conversao-diario-tarefa`, `estado-emocional`, `substituicao-case-manager` |
| Governança | `financeiro`, `acessos`, `papel-declarado`, `segredos-integracoes` |

A preparação de código deste lote ocorre em paralelo aos lotes 5 a 7, mantendo a ordem de corte aprovada e a emissão de identidade por último. `anamnese`, `linha-tempo`, `pendencias` e `documentos` pertencem ao lote 5. O #183 mantém os caminhos e métodos atendidos pelas funções `turnos` e `turno-execucao`. Em `96279bb1`, o redesign acrescenta registro e último turno compartilhado, ambos atendidos pela Edge `pacientes`, e amplia os metadados de cifra para esses registros.

O lote prepara 59 padrões. Para `turno-execucao`, os 16 caminhos concretos seguem `turnoExecucaoHttp` e recebem chaves distintas por padrão. O wildcard legado continua atendendo na Netlify até o corte. No mesmo commit do corte, remover tanto os padrões individuais quanto o wildcard de `config.path` e conferir a precedência e a recusa de caminhos desconhecidos na CDN.

A borda autoriza a origem do rewrite e escolhe a chave por padrão. A composição compartilhada preserva sessão, atestado, perfil, vínculo e demais controles da RPC. O isolate usa o Supavisor em modo transação, inclusive no caminho de Auth Admin de `acessos`, que continua condicionado ao perfil administrador. A negativa sem vínculo deve ser provada para as operações que o exigem, inclusive financeiro e aprovador.

### E4 — Cada lote é reversível por linha de tabela até o corte final

Enquanto as rotas Netlify existirem, reverter um lote é editar o encaminhamento. As funções Netlify só são removidas na tarefa final, depois da matriz completa.

*Custo aceito:* o repositório carrega as duas implementações durante a transição, e uma correção de defeito nesse período pode precisar ser aplicada nos dois lados. Esse é o preço da reversão barata, e é menor que o de um corte único que não volta.

### E5 — Medir a partida a frio, não transpor a medição antiga

`configuracao-servidor.ts` tem cache de 30 segundos e uma cicatriz documentada: em 13/11/2026, mediu-se em produção que a primeira requisição a um processo novo às vezes não concluía a leitura de configuração, e o serviço inteiro respondia "indisponível".

Essa medição é de outro runtime. No isolate, o ciclo de vida do cache é outro. O lote 1 existe também para medir isso com rotas de baixo impacto, antes que qualquer rota de autorização dependa do comportamento.

*Regra:* nenhuma falha de leitura de configuração pode **ligar** um serviço. O comportamento atual — falha mantém o que o ambiente já dizia — é preservado literalmente.

### E6 — O que a execução de 19/11/2026 apurou, e onde o desenho precisou ser corrigido

Grupos 1 e 2 executados no que não depende de operação remota. Três coisas mudaram de entendimento.

**O cookie selado não é o que atravessa o proxy nas 38 rotas.** `supabase/functions/_shared/sessao/nucleo.ts` emite o cookie de sessão com `Path=/api/sessao`. O navegador só o envia para `/api/sessao/*`. Nas outras rotas a identidade que viaja é o cabeçalho `x-sessao`, mais `x-csrf` nos comandos. A conclusão de E2 — uma só autoridade de sessão durante a transição — continua de pé, mas o mecanismo é o cabeçalho, não o cookie. Quem for executar o lote 7 precisa saber disso: é na rota `auth` que o cookie realmente atravessa.

**O caminho é derivado da URL, nunca de um cabeçalho.** A Edge Function reconstrói `/api/*` removendo o prefixo `/functions/v1/<nome>` do próprio `pathname`. A alternativa — o proxy informar o caminho original num cabeçalho — foi recusada: cabeçalho é entrada controlável pelo cliente, e aceitar um viraria desvio de roteamento por requisição. Pelo mesmo motivo o proxy descarta `authorization` e `apikey` vindos do cliente antes de acrescentar os seus.

**O cache de 30 segundos vira estado por isolate.** `cache` e `emVoo` de `configuracao-servidor.ts` são estado de módulo. No processo Netlify a janela de 30 s cobre muitas requisições; no isolate, efêmero e numeroso, ela tende a cobrir pouquíssimas, e a retentativa de 150 ms do caminho frio passa a ser exercitada com muito mais frequência. Nada foi alterado: mexer nisso antes da medição na plataforma real repetiria exatamente o erro que E5 descreve. A decisão fica para 3.4, com o número em mãos.

*Limite desta passagem:* o módulo de encaminhamento existe (`netlify/functions/_shared/encaminhamento-api.ts`), mas não há arquivo de função registrando o proxy em `/api/*`, e `netlify.toml` não foi alterado. A ligação é o primeiro passo de quem retomar. Nenhuma Edge Function de domínio foi criada — isso é o grupo 3.

### E8 — O que a execução de 20/11/2026 apurou no lote 1

**Não existe implantação na Netlify deste repositório.** Com a sessão da CLI autenticada, nenhum dos 12 projetos das três equipes do solicitante é o FFCMApp. Isso derruba a premissa de 2.5 ("mover as variáveis da Netlify") e redefine o que "estado anterior" significa nas tarefas de paridade: o lado antigo é o módulo de rota executado, não uma implantação servindo tráfego. A reversão por tabela (E4) continua correta como mecanismo, mas hoje reverte para um destino não publicado.

**A migração abre uma porta fora da mesma origem.** D6 manteve a Netlify como proxy para preservar a mesma origem. A Edge Function publicada, porém, também responde em `https://<ref>.supabase.co/functions/v1/<nome>/...` a quem tiver a chave anônima, que é pública por construção. `verify_jwt` barra quem não a tem (401 sem a função ser invocada), e a barreira real continua sendo sessão, concessão e atestado no banco — não é escalonamento. Mas os controles que dependiam de origem passam a ter um caminho que não atravessa o proxy, e isso precisa de tratamento antes de encaminhar qualquer caminho em produção.

**A paridade de cabeçalho não é automática.** A plataforma acrescenta 17 cabeçalhos à resposta, entre eles `sb-error-code: EDGE_FUNCTION_ERROR` — numa resposta de negócio legítima — e um `set-cookie` da Cloudflare com `Domain=supabase.co`. O proxy repassa a resposta inteira, inclusive `set-cookie`, por decisão deliberada de 2.2. Corpo e status ficam idênticos; o cabeçalho, não.

**A partida a frio real é uma ordem de grandeza maior que a de 1.4.** Função de domínio publicada, bundle de 1,5 MB: 369-498 ms no primeiro pedido após a publicação, 89-142 ms quente — de ~280 a ~400 ms de custo de isolate, contra os ~28 ms medidos localmente com cache de módulo quente e função mínima. E esse número ainda não inclui banco: as respostas medidas pararam no gate de interruptor.

**O gate de interruptor e o roteamento trocam de ordem.** Na Netlify o roteamento é da plataforma (`config.path`) e acontece antes do gate; na Edge o roteamento é da própria função e `criarFuncaoEdge` o aplica antes do gate. A diferença não é observável pelo cliente porque o proxy casa o caminho contra a tabela antes de encaminhar — mas é observável por quem chamar a função direto, e aí o envelope de API substitui o 404 do site.

### E9 — Decisões de 01/12/2026: Netlify só frontend, encaminhamento na CDN, sessão antes

**Direção do dono.** A Netlify serve só o frontend, como no Sinergica; toda função de servidor vai para o Supabase. A pré-condição 0.1 foi levantada por ele. O motivo é o que o usuário sente: em produção, uma partida a frio de Netlify Function custa ~1,5–2 s, e a carga fria tem duas camadas seriais delas (`/api/sessao`, depois as leituras de Seu dia) — 4–6 s na primeira abertura do dia (medição de 01/12/2026, mesmo método de `reports/francescapp-latencia-sp-pos-125.md`).

**O proxy não pode ser uma função.** E1 continua: a tabela por caminho é o mecanismo de migração. Mas o proxy por `fetch` dentro de uma Netlify Function manteria uma partida a frio na frente de toda rota migrada. O encaminhamento passa a ser regra `[[redirects]]` de rewrite no `netlify.toml`, gerada da tabela. Consequências:

- *Precedência.* A primeira regra de rewrite com `force` que casar vence o `config.path`, como medido no corte do lote 4. O corte retira o caminho do `config.path` no mesmo commit, e o simulador verifica a ordem e o destino final. Para reverter um caminho à Netlify, restaurar sua linha de `config.path`, atualizar a tabela, regenerar o bloco e publicar. Para reverter um lote inteiro sem build, restaurar a publicação anterior.
- *Porta direta (E8) fechada por assinatura.* A Netlify acrescenta o JWS HS256 `x-nf-sign` por `signed`. Antes de chamar a composição, a Edge seleciona a chave pela função e pelo padrão de caminho casado. Exige `iss=netlify`, `deploy_context=production`, `site_url` da origem configurada e `exp` de até 10 minutos no futuro, com 30 segundos de tolerância de relógio. Assinatura recusada dá `404`. A composição recebe os cabeçalhos da rota sem `x-nf-sign`. `verify_jwt` permanece desligado e a composição continua validando sessão e autorização.
- *Região.* A regra acrescenta `x-region: sa-east-1`: a função executa perto do banco, não perto de quem chama.
- *Cabeçalhos.* `[[headers]]` não se aplica a conteúdo proxiado, e medido em produção também não se aplica hoje à resposta de função. A paridade é a dos cabeçalhos da rota. Os cabeçalhos que a plataforma Supabase acrescenta (E8) continuam passando; são achado registrado, não mudança de corpo ou status.

**Ordem: `/api/sessao` antes, `/api/auth/*` no fim.** Desvio deliberado de E2, decidido pela coordenação em 01/12/2026. O GET de `/api/sessao` só **lê** a sessão do Supabase Auth pelo mesmo cookie `sb-<ref>-auth-token` e pela mesma cadeia de validação; não emite nada. O risco que E2 nomeia — emissão nova e consumo novo no mesmo passo — fica com `/api/auth/*` (entrada, callback Google) e com as saídas, que continuam no último lote. Revisão independente de auth no lote da sessão.

**Isolamento das chaves após a revisão do #134.** Criar um novo `FFCM_PROXY_ASSINATURA_MESTRA` somente nos segredos do Supabase. Para cada regra, `derivarSegredoDaRegra` calcula a chave que a Netlify recebe sob o nome gerado por `variavelAssinaturaDaRegra`, exclusivamente em `production` e escopo Runtime. O verificador novo recusa as chaves do contrato antigo e aceita somente contexto `production`; `FFCM_PROXY_CONTEXTOS` foi desativada. A [carga assinada pela Netlify](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/#signed-proxy-redirects) não traz caminho nem método. A chave distinta impede reuso entre regras, inclusive dentro da mesma função. Valores de parâmetros e métodos sob a mesma regra continuam sujeitos à autorização da composição. Antes do primeiro corte, conferir no provedor a separação de contextos e os campos `site_url` e `exp` de uma assinatura real, sem expor o token. O valor compartilhado antigo deve ser retirado junto com a publicação dos verificadores que deixam de aceitá-lo, com autorização explícita para essas operações.

**Gate do preview no #138.** O corte de `GET /api/sessao` fica bloqueado até validar login em um preview que não tenha acesso às chaves de produção, ou até o dono aprovar e registrar outra forma de testar o login antes do corte. Enquanto isso, o `config.path` entrega `/api/sessao` pela Netlify. A simples remoção de `config.path` encaminharia previews à Edge de produção e quebraria a leitura da sessão com `404`.

### E11 — Agregadora `api` com import preguiçoso (adotada pelo dono em 03/12/2026; medir em produção antes do corte)

**Por que mexer em D7.** D7 fixou uma Edge Function por domínio. O plano de otimização de 03/12/2026 (item Orca 17) mediu que a partida a frio na Edge custa o mesmo que na Netlify: 1,26–1,9 s no primeiro pedido de um isolate, contra 12–45 ms quente. O que pesa é quantas funções diferentes uma tela acorda. A Ficha/Visão faz três níveis seriais (sessão → sondagens e listas → dados do caso). Com uma função por domínio, ela acorda ~8 funções frias, e cada nível espera a mais lenta. Numa função só, a sessão do nível 1 aquece o isolate que atende os níveis 2 e 3.

**O que muda.** Uma função publicada a mais, `supabase/functions/api`, atende os padrões de todas as funções de domínio presentes na base: identidade (sessão e, desde o lote 7, entrada e saída) e lotes 1–5 e 8, 48 domínios. Uma função de domínio nova entra no catálogo, ou o teste de cobertura falha. Nada mais muda de desenho:

- *Borda igual.* `criarFuncaoEdge` casa o caminho e confere `x-nf-sign` com a chave derivada de `api` + padrão (E9). A chave de uma função de domínio não vale na `api`, e a da `api` não vale numa função de domínio.
- *Padrão → domínio pela tabela de encaminhamento*, na ordem da tabela. É a mesma precedência das regras da Netlify. O teste existente mantém cada padrão da tabela declarado no `index.ts` do seu domínio. O teste novo prova que cada padrão chega, na `api`, ao mesmo domínio e ao mesmo padrão que a função de domínio casaria.
- *Import preguiçoso.* O domínio só é importado (`import()` com especificador literal) depois de casar o caminho e conferir a assinatura: um import por domínio e por isolate. Pedidos simultâneos esperam o mesmo import, e uma falha não fica guardada. Pedido sem assinatura ou com caminho desconhecido não importa nada.
- *Composição única (D3).* Os 19 domínios com gate próprio no `index.ts` passaram o atendimento, sem alterar uma linha, para `<domínio>/rota.ts`, que a função de domínio e a `api` importam. Nos outros 21, a `api` monta a mesma `criarRotaX(fonte, configurarDependenciasEdge)` que o `index.ts` do domínio.
- *Reversão (E4).* As funções de domínio continuam publicadas. Voltar um caminho da `api` para a função de domínio é uma linha de tabela, e voltá-lo para a Netlify continua como em E9.
- *Contratos por subcaminho* (item 10 do plano). As composições e `packages/cadastro` deixaram de importar o barril `packages/contracts/src/index.ts`, que construía todos os esquemas de todos os domínios em toda partida.

**Corte em duas etapas.** O passo 1 encaminha a sessão e as leituras prioritárias. Cada publicação exige:

1. decisão do dono sobre este desenho;
2. o gerador aceitar o destino `api`: a regra passa a apontar para `/functions/v1/api/...`, e o nome do segredo vira o de `api` + padrão;
3. provisionar esses segredos na Netlify `production` (alteração de secrets);
4. publicar `api` (deploy);
5. medir a partida a frio na plataforma pelo método de 3.4;
6. trocar as linhas lote a lote, com a autorização de cada lote.

O passo 2 prepara o restante dos lotes 2, 3, 4, 5 e 8 na agregadora. Os 11 caminhos de identidade continuam em `auth`, o lote 6 permanece na Netlify e a consulta individual familiar continua fora do inventário Edge. Preservam-se a ordem dos padrões e as variáveis do passo 1 e do lote 7. A preparação do PR e a liberação do tráfego são decisões separadas.

**Medições locais** (Deno 2.9.8 e Edge Runtime v1.79.5 locais, VM compartilhada com carga 6–10; valem como comparação, não como número da plataforma):

*Pacote e avaliação.* `deno bundle --minify`. A avaliação é o `import()` do pacote com `Deno.serve` neutralizado: mediana de 7 execuções com cache de código; a primeira, sem cache, custa ~2×.

| Função | Antes: bytes / avaliação | Depois: bytes / avaliação |
| --- | --- | --- |
| `auth` | 724.670 / 46 ms | 724.700 / 48 ms |
| `pacientes` | 1.071.444 / 187 ms | 1.047.125 / 177 ms |
| `turno-execucao` | 1.579.925 / 223 ms | 1.560.209 / 217 ms |
| `plano` | 969.016 / 201 ms | 946.430 / 173 ms |
| `financeiro` | 963.078 / 215 ms | 940.017 / 164 ms |
| `avisos` | 949.055 / 195 ms | 925.837 / 177 ms |
| `concessoes-equipe` | 953.646 / 200 ms | 929.336 / 172 ms |
| `barreira-acesso` | 923.444 / 162 ms | 879.394 / 121 ms |
| `configuracao-sistema` | 947.192 / 207 ms | 922.900 / 170 ms |
| `api` (só o topo; domínios por demanda) | — | 2.075.813 / 92 ms |

O barril sozinho custava 105 ms, contra 71 ms de `rpc.ts`. Os subcaminhos tiraram de 10 a 50 ms por função. O resto é a própria composição: `rpc.ts`, `pg` e `@supabase/ssr`. No topo da `api`, ~28 ms vêm de `node:crypto`, que a tabela da Netlify importa para nomear os segredos. Separar os dados da tabela do gerador tiraria esse custo, mas não foi feito aqui para não colidir com o corte dos lotes.

*Pedido assinado, do zero até a resposta, no Deno CLI e sem banco:*

- `api`: sessão em ~125 ms (avaliação de 94–102 ms + 26–31 ms). O segundo domínio (`pacientes`) custa +98–136 ms; o terceiro (`avisos`), +6–14 ms, porque os módulos comuns já estão avaliados.
- Antes, num isolate próprio cada: `auth` 52–55 ms e `pacientes` 207–231 ms.

*Edge Runtime local.* `scripts/medir-partida-frio-api-edge.sh`: imagem da CLI, `per_worker`, contêiner reiniciado (isolates novos, cache de código quente), 4 a 5 repetições, medianas:

| Cenário | Por domínio (hoje) | `api` |
| --- | --- | --- |
| Visão, primeira subida (compila) | 4.096 ms (níveis 1.935 / 1.354 / 807), 8 funções | 2.868 ms (2.594 / 236 / 37), 1 função |
| Visão, isolates novos | 2.683 ms (603 / 1.272 / 807) | **1.297 ms** (1.043 / 222 / 34) |
| Visão, quente | 115 ms | 129 ms |
| Só a sessão, isolate novo | **620 ms** | **1.086 ms** |

A Visão usa os 12 GETs dos lotes presentes na base. Os 5 do lote 5 (pendências, linha do tempo, rede, documentos e anamnese) ficaram de fora até ele chegar à `main`.

**Leitura da medição local.**

- A frio, a Visão caiu à metade.
- Quente, não muda.
- A sessão sozinha ficou ~470 ms mais lenta. O worker local monta o grafo inteiro ao nascer: 361 módulos locais e 1,9 MB de fonte, contra 30 módulos e 205 KB da `auth`. É o número a conferir na plataforma antes do corte.

**Concorrência no mesmo worker.** A sonda dispara 10 pedidos simultâneos que seguram a resposta por 300 ms.

- Com o worker vivo, um único isolate atendeu os 10 ao mesmo tempo, com 10 em voo e 318–342 ms cada.
- Sem worker vivo, o runtime subiu 10 isolates, de 1,14–1,27 s cada.

O runtime atende pedidos paralelos no mesmo worker quando ele já existe. Pedidos simultâneos que chegam antes de existir um worker sobem um worker cada, pelo menos no runtime local. Na Visão, o nível 1 é um pedido só, e os níveis 2 e 3 caíram no isolate dele. Se o front disparar sessão e dados juntos (item 2 do plano), a primeira rajada fria pode subir vários workers. O tempo fica perto de uma partida só, mas o comportamento da plataforma também precisa ser medido.

**Riscos e limites conhecidos.**

- O pacote da `api` leva todos os domínios: ~2 MB contra 0,7–1,6 MB por domínio.
- No Edge Runtime local, a partida do worker carrega o grafo inteiro, mesmo avaliando por demanda. A sessão sozinha, a frio, fica mais lenta que a função `auth`. Na plataforma o eszip é montado na publicação, e esse custo precisa ser medido lá antes do corte.
- `turno-execucao` (`pdf-lib`) e outras rotas raras podem ir para uma segunda função se a medida da plataforma pedir. O plano já previa essa saída.

## Riscos

- **Barreiras migradas cedo (lote 2).** É deliberado: elas são o controle, e migrar com volume pequeno dá atenção total. Mas um erro aqui é o pior erro possível. A matriz deste lote é a mais exigente, com prova de acesso direto ao servidor e ao banco.
- **Duas implementações no repositório durante a transição (E4).** Mitigado pelo tempo curto por lote e por nenhum lote começar antes do anterior fechar.
- **Segredos mudando de lugar.** Variáveis da Netlify viram segredos do projeto Supabase; o Vault continua com a chave de provedor. A fronteira muda e precisa ser conferida, não assumida.
- **Comportamento observável mudando sem ninguém notar.** Qualquer diferença é defeito, não requisito novo. Os testes existentes de cada domínio rodam contra a plataforma nova sem alteração de expectativa — se um teste precisar mudar para passar, isso é o achado.
- **Ambiente de verificação inexistente.** ~~Sem Supabase local com Docker, não há onde provar antes do corte.~~ **Resolvido em 19/11/2026** (0.2): o Supabase local sobe nas portas 55421-55425, com Supavisor em transaction mode e Edge Runtime. O risco mudou de lugar: o host tem ~1,9 GiB de memória para Docker e divide com a pilha de outro projeto, então **a pilha completa não cabe** — o Supavisor entra em laço de reinício. Prova-se banco, pooler e Edge Runtime, um conjunto enxuto por vez.
- **A cadeia de migrações não aplica limpa num banco novo.** Parou em `20261125160000_contexto_acessos_gerenciados.sql` com `permission denied for function cadastro_gerenciado_proprio`: a migração troca o dono da função antes de revogar a ACL, e o migrador tem a membership com `inherit false`. 207 de 234 migrações aplicaram. O teste de cadeia do repositório não pega isso porque roda como superusuário e cobre só as ~20 primeiras migrações. Sem banco novo reconstruível não há como provar a migração de rotas em cima dele.

### E12 — Domínio novo pode nascer exclusivamente na agregadora

Rota sem versão legada pode ser declarada com destino `api` e carregador de domínio em `dominiosDaApi`. Usa a mesma assinatura por padrão. A guarda de inventário mantém uma lista explícita desses domínios, inicialmente `agenda`. A reversão dessa rota repõe a publicação anterior, pois ela não tem runtime legado.

### E7 — O que a execução de 19/11/2026 mediu no ambiente local

**Partida a frio, medida no Edge Runtime, não transposta (E5).** Função mínima, política `per_worker`: 402,8 ms na primeira requisição com o módulo ainda não compilado; 51,1-51,2 ms na primeira requisição a um isolate novo com cache de módulo quente; 22,4-23,4 ms nas requisições seguintes do mesmo isolate. Ou seja, criar isolate custa de ~28 ms a ~380 ms **acima** do atendimento quente, para código que não importa nada e não toca no banco. A conexão ao banco entra por cima: 64,3 ms na primeira consulta de um processo frio pelo Supavisor, contra 9,7-13 ms quente. O número de uma rota de domínio real continua sendo tarefa de 3.4 — o daqui é piso, não teto.

**Consequência para o cache de 30 s.** O isolate é barato de criar, logo será criado com frequência, e a janela de 30 s de `configuracao-servidor.ts` cobrirá pouquíssimas requisições por isolate. Isso confirma a leitura de E6 com número, mas não autoriza mexer: a decisão espera 3.4, como E5 manda.

**Supavisor em transaction mode provado localmente (D8).** `supabase start` passou a subir o pooler (bloco `[db.pooler]` em `supabase/config.toml`, porta 55425, `pool_mode = "transaction"`). O adaptador do isolate conecta, executa consulta autorizada, recebe negativa de papel sem grant, mantém `SET LOCAL ROLE` dentro da transação e devolve o papel de login entre invocações. A RPC `api.consultar_regras_atendimento` foi executada ponta a ponta por esse caminho, com atestado verificado pelo banco contra a chave do Vault — é a parte que faltava em 2.3.

**Portas locais deslocadas.** 55321-55324 colidiam com a pilha local de outro projeto do solicitante. O conjunto foi movido +100, de forma previsível (API .21, banco .22, Studio .23, SMTP .24, pooler .25), e `major_version` corrigido de 15 para 17, que é o do projeto remoto e o mínimo exigido pela sintaxe `grant ... with inherit false` das migrações. `scripts/validar-configuracao-local.mjs` ainda afirma 15 e passa a falhar: pendência registrada em `tasks.md` 0.2, não corrigida aqui por ser de outra frente.

## Migration Plan

Ordem em `tasks.md`. Reversão por lote conforme E4; reversão depois do corte final exige republicar as rotas Netlify a partir do histórico, e por isso o corte só ocorre após a matriz completa.

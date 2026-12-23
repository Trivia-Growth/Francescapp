# Estado da fila de acesso familiar

23/12/2026 · item 117 · base 19e58c55 · branch codex/117-pedido-acesso-familiar.
Banco de 2.1b aprovado localmente em 26e6e3c64d5513666517b44f65b95b59e9066796. Segunda janela reprovada em 08e169df na abertura da fila do CM em 390. Corrigida a fixture P31 em memória e preparada a coleta por etapa. Aguardar prova conectada, sem ativação. Versão 20261223121700 livre no histórico e worktrees locais, acima da última 20261223111900. Confirmar novamente na composição. Decisões e3147 e e3205. A janela de banco foi devolvida. Aguardar novo repasse do Devinho para a pilha e o navegador.

## 2.1a · revisão e limites

Parecer independente revisao-117.md sobre 7445a3fc liberou a preparação. Sem grants novos, a RPC serializa o familiar entre casos e a inclusão com a decisão no caso. Cinco recibos pendentes de vínculos vigentes por familiar, vinte pendências únicas por caso. Retomar não consome vaga. Aprovar ou recusar libera a contagem. Sem carência. A negativa após sessão válida não grava alvo, e-mail ou digest. O Portal preserva o campo em falha recuperável. A revisão final na emissão continua administrativa, com aviso geral de origem possível, sem marcador por linha.

- Com Node 22.23.5 e pnpm 9.15.9, `scripts/local/guarda-local.sh scripts/local/com-vez-js.sh pnpm exec vitest run --reporter=minimal --silent=passed-only web/pedidos-familiares.test.tsx supabase/functions/api/pedido-familiar.test.ts` passou, 12 testes em 4,11 s. A Edge simulada e a tela confirmaram o erro genérico de limite. A contagem exige a prova SQL.
- `scripts/local/guarda-local.sh pnpm run verificar:rapido` passou em 140,45 s, com ambiente, 356 versões ordenadas, lint e typecheck. `pnpm exec openspec validate pedido-acesso-familiar --strict`, `git diff --cached --check` e `sh -n scripts/testar-pedido-familiar-producao-local.sh` passaram. O seletor estático de banco associou a migration à suíte focal.
- Preparadas as provas com dados fictícios e atestados assinados da fixture oficial. Incluem catálogo, acesso direto, chaves, alçadas, revogação, conflito, aceite, auditoria, duplicatas, retomada nos tetos, vaga após decisão e duas sessões com bloqueio observado para cada disputa. Sem execução SQL, navegador, selo, publicação ou envio.

### Correção da matriz após revisão de fd734d13

Corrigidos somente os delimitadores nas linhas 81, 126 e 129 de `pedido_familiar_producao.sql`. Sob guarda local, inspeção estática em Python confirmou os quatro pares de `$$` (8–78, 81–126, 129–236 e 239–336), sem delimitador interno, com aspas, parênteses, colchetes e blocos internos balanceados. Passaram `sh -n` do runner focal, seleção da suíte pela matriz, OpenSpec estrito e diff-check. Sem parser PostgreSQL disponível no runtime do projeto. A inspeção não valida a gramática PL/pgSQL nem executa as asserções.

Os tetos dependem de `READ COMMITTED` para a contagem após as travas enxergar a inclusão vencedora. Não há guarda de isolamento e `REPEATABLE READ` pode conservar uma visão anterior. A revogação é coberta em sequência. Falta disputar a RPC real de revogação com inclusão e decisão do mesmo autor em duas sessões. Se a revogação vencer, esperar `sem_permissao` sem novo pedido ou convite. Também falta a disputa com decisão liberando vaga. A observação por `pg_blocking_pids` não identifica o tipo da trava.

### 2.1b · primeira janela e correção da matriz

Em 23/12/2026, sobre fe4a5fdafbaa6a86c6f695a2abb2e4eaba62b78d, a única execução de banco falhou na focal (58 s) e na base automática, exit 1. Trava devolvida às 16:55:08 BRT. O recibo `recibo-117-fe4a5fda-banco.md` registra catálogo, reversão vazia e guardas, tetos, retomada, alçadas, revogação sequencial e conflito alcançados. Primeiro erro em `pedido_familiar_producao.sql`, linhas 303–304, reportado no fim do bloco (336), “sem vínculo antes do aceite”.

A asserção exigia zero antes do aceite. Sem convite ativado para D, a função de 20261219220002 registra negativa sem objeto e retorna exatamente `ok=false` e o mesmo `request_id`, sem `materializados`. O campo ausente tornava a comparação SQL nula mesmo sem vínculo. O log combinado não demonstrou qual era o estado do vínculo. A matriz agora verifica separadamente ausência de qualquer vínculo de D ou do ID reservado, resposta exata e auditoria da negativa. Mantém a ativação separada, uma materialização no caso pelo decisor correto e zero na repetição, como nas provas de convite.

Correção conferida apenas estaticamente sob guarda local, com comparação do trecho pós-aceite contra fe4a5fda, delimitadores, seletor, sintaxe do runner, OpenSpec estrito e diff-check. Sem nova execução de banco.

### 2.1b · banco aprovado em 26e6e3c6

Em 23/12, das 17:48:03 às 17:50:39 BRT, `FFCM_BANCO_PARALELO=1 FFCM_TRAVA_ESPERA=0 pnpm run verificar:banco scripts/testar-pedido-familiar-producao-local.sh` passou com exit 0, focal 1/1 em 58 s e base automática. Trava livre e clusters próprios removidos às 17:50:50. Recibo da Home em `francescapp-revisoes-117-118/recibo-117-26e6e3c6-banco.md`. Ficam preservados o SHA de produto e as provas SQL.

- Catálogo, acesso direto, reversão em vazio e guardas com dados, alçadas e revogação sequencial passaram. `PEDIDO_CM_LINK_ACEITE_AUDITORIA_OK` confirmou antes do aceite a ausência de vínculo, retorno exato com ok falso e mesmo request_id e evento negativo mínimo. Após aceite, um vínculo da conta no caso correto, repetição sem duplicata, link de uso único e auditoria.
- `PEDIDO_TETOS_REPETICAO_LIBERACAO_ORFAO_OK` e `PEDIDO_DUPLICATA_RECUSA_APROVACAO_CONCORRENTES_OK` cobriram retomada e liberação sequencial, duplicata entre autores, decisões concorrentes e disputa da última vaga nos dois tetos.

### Portal e link local · primeira janela

Composição local 79a448b5, pais 1635e5d5 (preparação sobre 26e6e3c6) e d3ed5e982f941ffa949b842279273999b958f4c6 (#380). O delta de produto desde o banco é exclusivamente o da #380 em `.env.example`, `web/index.html`, `web/main.ts`, `web/public/convite-familiar/tela.js` e o teste `web/entrada-familiar-visivel.test.ts`. O build da prova espelha a entrada familiar ligada com `VITE_FFCM_AUTH_FAMILIAR_ATIVADO=true`, independente da chave do pedido que começa desligada. Conferir “Sou da família” aberto após convite e fechado em outro contexto, abrir e entrar novamente por “Seu e-mail” e “Sua senha”. Git confirmou igualdade contra 26e6e3c6 de todo `supabase/`, scripts de banco e fixtures de paridade. Recibo SQL preservado.

Em 23/12/2026, de 18:06:11 a 18:09:04 BRT, a chamada única de cfc76799657359221119e50d3b2827de07912eb1 chegou ao Chromium e terminou com exit 1. Slot 3 e vaga devolvidos às 18:09:09. Recibo preservado em `francescapp-revisoes-117-118/recibo-117-cfc76799-portal.md` na Home. O artefato de marcas estava vazio. Não se conhece a primeira asserção que falhou. Nenhum cenário conectado aprovado nem causa funcional estabelecida.

### Nova coleta · apenas validação inerte

O adaptador Bash usa pipeline síncrono e lê os dois valores de PIPESTATUS imediatamente. O coletor aceita exclusivamente códigos fixos de etapa, largura e asserção, grava até a primeira falha, drena o restante e sincroniza o arquivo antes do retorno. O diretório privado em /tmp informado pelo adaptador contém `marcas` e `saidas`. Sem stderr bruto, URLs, capturas, contas ou dados de sessão. Em caso de falha, preservar ambos os arquivos e não repetir. Largura 0 indica infraestrutura ou etapa compartilhada.

`scripts/local/guarda-local.sh bash scripts/e2e-conectado/pedido-familiar-prova-teste.sh` passou com Node 22.23.5, nove cenários e `COLETA_INERTE_OK`. Sucesso com última linha atrasada sem quebra, falha 23 registrada antes da secundária, ruído descartado e arquivo vazio 74, final incompleto 65, runner 17 mesmo com marca final, final ausente 65, falha declarada com runner zero 65, falha de escrita 74 e dupla falha 23/74 com resultado 23. Biome focal, sintaxe JS e shell, OpenSpec estrito e diff-check passaram. Comparação estática preservou os 11 literais SQL das chamadas do roteiro, fixture, produto e migrations. Sem nova pilha, banco, build, navegador ou selo.

### Janela de 08e169df · diagnóstico da abertura pelo CM

Em 23/12, 18:16:21–18:19:08 BRT, `scripts/local/guarda-local.sh bash scripts/e2e-conectado/pedido-familiar-prova.sh` em 08e169dfaafd621576646f032c478e8aa48070d8 registrou 104 marcas, runner 1, coletor 0, resultado 1. Oito OK, incluindo chave desligada nas duas larguras, habilitação local, recusa sem efeitos e privacidade entre contas/casos em 390. Primeira falha `PEDIDO_390_ALCADAS_FALHOU_ABRIR_FILA`, antes de RESPOSTA_ABERTURA. Sem aprovação das alçadas, convite, aceite, limites ou fluxo ativo de desktop. Bancada devolvida às 18:19:25. Preservado `francescapp-revisoes-117-118/recibo-117-08e169df-portal.md` na Home.

A #380 mudou a entrada familiar, mantendo a rota direta `#paciente/<caso>/acesso-familia`. Em `web/main.ts`, abrirFichaPelaRota precisa localizar o caso do profissional na carteira. A Administradora pode obtê-lo pela edição. O profissional aguarda a gestão via Meus casos. A fixture configura U2 como profissional com função case_manager, vínculo e titularidade de P1, U3 como substituto vigente. A substituição mantém o titular. Só o titular com essa função e a Administradora montam PedidosFamiliares. Seu efeito inicia o GET de pedidosEquipe. O predicado anterior conferia GET e pathname e era armado antes de goto. A espera conjunta não identificava qual operação falhou. Não há evidência de que o GET da fila tenha saído na execução anterior.

U2 também vê P31 do lote plano. O marcador de nome de P31 não é um envelope utilizável pela chave da fixture. Em Node 22.23.5 sob guarda local, `processarCarteiraExperimental` com cifra real efêmera e uma página P31 + P1 rejeitou a página inteira com o marcador extraído de plano.sql e projetou os dois casos ao cifrar o nome de P31 com o AAD do paciente. Marcas `P31_ORIGINAL_REJEITA_PAGINA` e `P31_CIFRADO_PAGINA_COM_DOIS_CASOS_OK`. A correção preenche só esse nome na fixture descartável do 117, como nas provas de ficha. Nenhum vínculo, grant, produto, migration ou SQL compartilhado alterado. A falha da projeção foi reproduzida isoladamente. O recibo não contém o status anterior da carteira e não comprova a causa da falha conectada.

A próxima prova mantém a rota direta. Antes de navegar instala observadores Playwright passivos para sessão, carteira, papel de P1 e GET da fila. Confere a função e o papel pelas respostas da própria página, a existência da aba, a seção visível, a emissão e resposta HTTP e a lista renderizada. Eventos fixos registram apenas tipo e status. Se sessão, carteira e papel titular passarem mas a seção não surgir, conferir a seleção após sondarGestaoDoCaso. Se a seção surgir sem GET, verificar a montagem do componente e seu efeito. Se houver GET, distinguir status da resposta e renderização. Não inferir defeito ou ampliar permissão antes dessas evidências.

O teste inerte de eventos falhou antes de incluir as marcas na lista permitida e passou depois, com dez cenários em `scripts/local/guarda-local.sh bash scripts/e2e-conectado/pedido-familiar-prova-teste.sh`. Verificou captura antecipada de GET, status 503 fictício, descarte de método, consulta, caso e status incorretos e remoção dos observadores. Sem simular permissão. Biome focal, sintaxe, OpenSpec estrito e diff-check passaram. Sem iniciar navegador, serviços, build, banco ou selo nesta correção.

### Próxima janela única · aguardar repasse do Devinho

Confirmar árvore limpa contendo 08e169df e d3ed5e98, Node 22.23.5, pnpm 9.15.9, Deno 2.9.8, CLI Supabase 2.114.0, imagem oficial instalada, Chromium em cache, espaço e guardas. Conferir duas amostras com carga até 12 e MemAvailable de pelo menos 6 GiB e monitorar durante a prova. Exigir slot 3 e uma vaga ffcm-testes livres, zero sockets 55461–55480 incluindo Auth 55469 e nenhuma pilha ou build concorrente no checkout. Preservar ffcm-pg. Manter reserva de 10–15 min. A observação adicional acompanha as respostas da navegação existente, sem consultas extras. Mesmos recursos, uma pilha descartável com Supavisor, um build:web interno e um Chromium, mais um processo leve de coleta. Não há nova medição conectada.

Executar somente o adaptador abaixo. Ele chama uma vez `pnpm run pilha rodar plano -- scripts/e2e-conectado/convite-familiar-link.sh --pedidos` com FFCM_PILHA_SLOT=3, FFCM_PILHA_SUPAVISOR=1 e FFCM_INTEGRACOES_REAIS_LOCAL=0. Não acrescentar filtros assíncronos.

```sh
scripts/local/guarda-local.sh bash scripts/e2e-conectado/pedido-familiar-prova.sh
```

1. Confirmar apenas o canal de link. Antes de habilitar a chave no descarte, testar 404 na consulta da família, na fila e na escrita, sem cartão ou pedido, em 390 × 844 com toque e 1440 × 900. Fechar os contextos. Habilitar uma vez e executar os passos 2 a 5 em cada largura, com novos contextos e destinos fictícios exclusivos. Verificar teclado, foco e largura.
2. Recusar como Administradora e conferir o protocolo recusado e contagens de contas, convites e acessos inalteradas. Dois familiares entram pelo Auth dedicado e indicam o mesmo destino com variação de caixa. Conferir uma pendência, protocolos diferentes, privacidade na tela e HTTP, ausência de endereço nos recibos e isolamento do segundo caso.
3. Substituto vigente e profissional sem vínculo não veem a fila nem decidem pela API. CM titular aprova, ambos os autores veem seu próprio estado, há um convite e uma decisão auditada, nenhum link e nenhum vínculo novo. Exigir negativa à emissão direta pelo CM.
4. Administradora reabre a tela e copia localmente. Comparar e limpar a área de transferência. Sem vínculo ao abrir ou definir senha. No primeiro login verificar vínculo único com conta, caso, acesso pré-autorizado e concedente certos, segundo caso negado, nova entrada sem duplicar e link usado recusado.
5. Em cada largura, preencher cinco pelo Portal e completar vinte pela API com familiares da fixture. Conferir 429 sem endereço, campo preservado e retomada privada nos tetos. Outro autor pode aderir ao pedido existente. Recusar um e preencher a vaga em sequência. Conferir o conjunto exato dos 20 destinos desta largura antes de encerrá-los pela API autenticada da Administradora. Conferir zero pendências antes e depois de cada rodada, sem apagar histórico nem reutilizar destinatário ou protocolo. Exigir os 13 resultados por largura, cinco compartilhados, `PEDIDO_PORTAL_LINK_CONECTADO_OK` e `runner=0 coletor=0 resultado=0`. Guardar somente horário, exit e marcas fixas por etapa e largura, sem capturas, URLs, corpos, tokens ou registros brutos. Parar na primeira falha e confirmar baixa do slot e da trava.

### Disputas de banco ainda pendentes e bloqueios

- Em janela própria, estender a matriz SQL com sessões autenticadas via dblink em READ COMMITTED. Manter aberta a transação da revogação do vínculo do autor, observar a espera da inclusão ou decisão por `pg_blocking_pids`, confirmar a revogação e exigir negativa sem recibo novo, decisão ou convite indevido. Conferir também a ordem inversa, preservando o histórico e eventual convite já aprovado.
- Nos tetos 5 e 20, manter a decisão de liberação aberta, observar a espera de duas inclusões na trava do caso ou do autor e confirmar a decisão. Exigir uma só vaga preenchida, outra negativa e contagens finais exatas. Com rollback, nenhuma vaga. A prova sequencial no navegador não substitui essas disputas nem a revisão independente.
- Produto. Confirmar tratamento definitivo de pendência sem autor e retenção. Por ora ela ocupa vaga do caso e só reaparece com recibo vigente. A revogação do autor não cancela convite aprovado. O teto foi decidido e não está pendente.

## Evidência local da 1.1

Base exata 19e58c55ea0c0200ddf2c34e08de1ef9b788c2b9 obtida de objetos locais, sem atualizar main ou origin/main. Worktree exclusivo em ~/worktrees/117-pedido-acesso-familiar. Node 22.23.5, pnpm 9.15.9, dependências offline.

- Com guarda-local e com-vez-js, Vitest minimal e silent passed-only passou em `supabase/functions/api/pedido-familiar.test.ts` (6) e `web/pedidos-familiares.test.tsx` (3). Cifra real com chaves efêmeras, casos fictícios, respostas de RPC e HTTP simuladas. O último focal HTTP exigiu completar a fixture com a sessão esperada e passou na repetição do arquivo.
- `deno check --config supabase/functions/deno.json --cached-only --frozen supabase/functions/api/pedido-familiar.ts`, `pnpm run verificar:rapido` (356 migrations únicas em ordem, ambiente, lint e typecheck), `pnpm exec openspec validate pedido-acesso-familiar --strict` e `git diff --cached --check` passaram. Biome focal passou também após o ajuste da fixture.
- Sem aplicação da migration. Permissões, concorrência, integração com o convite e renderização no navegador seguem sem prova. Sem envio, push ou PR.

## Roteiro de aceite pendente em ambiente local autorizado

1. Aplicar a migration aditiva sobre a base de referência com fixtures fictícias. Conferir 404 com interruptor desligado, acesso direto às tabelas negado inclusive a service_role e RPC sem atestado negada. Habilitar somente as chaves locais descritas no design.
2. Com F1 e F2 vinculados ao caso A, indicar pessoa@example.invalid no Portal, variando caixa e espaços, em paralelo. Esperar uma pendência, protocolos distintos, nenhum endereço em recibos, URL ou auditoria. Repetir F1 não duplica. Negar e-mail próprio e caso B sem vínculo.
3. Em Acesso da família, conferir a fila com Administradora e CM titular de A. Negar profissional comum, substituto, CM de B e sessão revogada. Trocar o titular e revogar o vínculo do autor selecionado entre leitura e decisão. A decisão obsoleta deve falhar mesmo após reconcessão.
4. Disputar aprovação e recusa em duas sessões válidas. Esperar só uma decisão auditada e no máximo um convite. Conferir recusa isolada sem efeito em Auth, convite, vínculo ou terceiros. Repetir com convite administrativo pendente e conferir que não foi substituído.
5. Aprovar como CM e, em outro pedido, como Administradora. Reabrir Acesso da família como Administradora, conferir Convites da família e copiar o link individual local. CM não gera link. Confirmar ausência de vínculo até aceite, expiração, revogação e uso único com conta fictícia nova e existente. Não enviar nada.

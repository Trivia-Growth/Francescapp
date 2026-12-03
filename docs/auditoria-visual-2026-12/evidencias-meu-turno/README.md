# Meu turno · 2.4

O [draft #183](https://github.com/Trivia-Growth/Francescapp/pull/183) compõe Meu turno sobre a Ficha aprovada. A árvore de `5c13ec41` é idêntica à de `a8cf62db`, o ponto de partida selado do #181. A revisão independente e a prova conectada do produto estão concluídas. O aceite visual de Lucas segue pendente.

## A guarda de saída sob a CSP de produção

No Chromium a 390 × 844, o build de produção de `6f4ef154` abre Meu turno com um turno fictício confirmado. Em Passagem e encerramento, digite uma síntese e acione Voltar aos casos. A inspeção da pilha de inserção confirmou que `Radix.Overlay` monta `RemoveScroll`, que acrescenta ao `head` uma folha inline com `body[data-scroll-locked]` por `react-style-singleton`. A primeira abertura disparou um evento `style-src-elem` com recurso `inline`.

O build de `957319fa` conserva a CSP `style-src 'self'`. Ao abrir a mesma guarda, a inspeção registra zero folhas inline inseridas e zero eventos de CSP. O teste focal abre a guarda duas vezes. Confere o foco inicial na ação segura, o ciclo de Tab, o clique no fundo sem dispensar a pergunta, Escape com retorno de foco e retenção do texto, o descarte explícito e a restauração da rolagem. Nenhum POST é enviado. No build anterior, o mesmo teste acusou dois eventos `style-src-elem inline`, um por abertura.

Com Node 22.23.5, guarda, trava e `TMPDIR` em disco, passaram os 17 cenários de `meu-turno.pw.ts` contra o build de produção corrigido e os 16 testes focais de `dialogo.test.tsx`, `trava-rolagem.test.tsx` e `confirmacao.test.ts`. O roteiro abaixo usa as fixtures HTTP e pode ser limitado à regressão com `--grep 'guarda de saída com síntese'`. A contraprova conectada é feita pela coordenação.

## Atualizar turno com a primeira passagem em consulta

No build `e89207d4`, Atualizar turno deixava a consulta de passagem em um único GET quando a resposta inicial ainda estava retida. A correção guarda a atualização mais recente na instância do turno e, ao concluir a consulta em andamento, executa a leitura pedida. Com a primeira projeção retida antes da ciência remota, um clique produziu exatamente dois GETs no total, manteve a projeção anterior fora da tela e publicou a ciência da segunda resposta. O foco escolhido fora do painel foi preservado e a prova registrou zero POST.

Sair de Meu turno cancela o GET e descarta a atualização pendente. Uma negativa na primeira resposta também descarta a atualização e aciona a perda de acesso existente. Passaram 16 cenários Chromium e 10 testes Vitest em Node 22.23.5 com guarda e trava locais, incluindo rascunho, ciência e negativas da Ficha. [Provas Chromium](../../../scripts/prova-celular/meu-turno.pw.ts)

## Ocorrência após encerramento e foco durante a abertura

Dois testes Chromium reproduziram os achados de Padrões em `36c38939`. Uma submissão chegou ao POST de execução depois de Atualizar turno confirmar o encerramento. A resposta de abertura também retirou o foco de **Voltar aos casos** depois que a pessoa já o havia movido para lá.

A edição vinculada ao turno encerrado mantém os campos legíveis e oferece descarte mediante confirmação. O editor e o comando de envio verificam o turno vigente. A conferência de uma tentativa já enviada conserva o protocolo existente. A resposta da abertura respeita o foco escolhido durante a espera e a recuperação preserva o foco previsto quando a pessoa permanece na operação. Com Node 22 e guarda e trava locais, passaram 18 cenários Chromium e 22 testes Vitest, incluindo a prova de ciência já existente, as negativas de acesso e a recuperação de resposta incerta. [Provas Chromium](../../../scripts/prova-celular/meu-turno.pw.ts)

## Registro de turno e opt-in de 02/12

| Tela | Comparação |
|---|---|
| 390 × 844 | [R13 e registro aberto em celular](registro-turno-comparativo-390.webp) |
| 1440 × 900 | [R11 e registro aberto em desktop](registro-turno-comparativo-1440.webp) |

Cada prancha reúne o recorte de referência, o viewport real após abrir o editor com Enter e a página inteira. A captura de uso mostra o caso confirmado, o período oficial, a chave desligada e o foco de teclado em Salvar registro. Em 390 × 844, a prova mediu a ação inteira acima da barra fixa. No desktop a chave e as ações ficam ao pé da descrição, na mesma linha quando há espaço. No telefone, a ação principal ocupa toda a largura. A captura mostra uma atividade fictícia e a chave desligada antes do primeiro salvamento. R11 e R13 mostram horas já preenchidas nos exemplos. Nesta prova o turno está aberto e o cabeçalho informa “Em aberto” para o término.

O teste Chromium `registro de turno confirma o opt-in e recupera o salvamento incerto` escolheu atividade, digitou descrição, acionou a chave por teclado e recebeu um 503 simulado após o salvamento. O reenvio conservou o mesmo corpo e comando. A recarga mostrou os campos salvos. Os focais também retiveram a leitura secundária e confirmaram que o turno volta e a execução inicia sua revalidação. Sair abortou o GET retido. Outro cenário confirmou o turno encerrado após 409 e manteve o rascunho legível para descarte. Na ordem inversa das respostas, o GET antigo de turno aberto não reativou Salvar, houve um único PUT e foi possível abrir um novo ID. Esses cenários usam fixtures de navegador.

A primeira rodada da [prova conectada do registro](../../../scripts/prova-celular/registro-turno-conectado.ts) usou Auth, PostgREST, Supavisor, Vault e a Edge `pacientes` em Deno local. O profissional fictício salvou e releu a descrição privada. A família recebeu vazio até o opt-in e continuou a receber o turno compartilhado anterior quando o registro mais novo estava privado ou teve o compartilhamento retirado. O retorno da Edge após opt-in continha só nome confirmado no cadastro, abertura e descrição. A RPC direta retornou envelopes, negou outro caso e equipe e recusou novamente após revogar vínculo e sessão com os mesmos tokens. O turno legado foi criado antes da migration. O reenvio manteve a versão, a troca de corpo com o mesmo comando recebeu 409 e a escrita sem atestado foi negada.

Para reproduzir, inicie uma pilha vazia do lote `plano` com `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha subir plano`. Rode `pnpm run build:web` e sirva `pacientes` em outro terminal pelo comando abaixo. Após executar a prova, encerre esse servidor e use `pnpm run pilha parar`.

```sh
pnpm run pilha servir pacientes FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA=
```

No terminal de prova, execute os comandos abaixo.

```sh
eval "$(scripts/local/pilha-edge-local.sh ambiente)"
scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh node --experimental-transform-types scripts/prova-celular/registro-turno-conectado.ts
```

A prova usa o esquema de produção restaurado, aplica `20261202220000` só no banco descartável e semeia dados fictícios. Os rewrites assinados foram exercitados pelo proxy local. A ativação remota precisa da migration, da publicação de `pacientes` e das assinaturas das duas regras no ambiente autorizado. A leitura na interface do Portal pertence à integração coordenada do #182.

O roteiro atualizado admite a sessão familiar dedicada pelo fluxo nativo e exige a mesma resposta na Edge para as duas modalidades. Revoga o único vínculo da sessão dedicada para verificar 403 e, após restaurar o vínculo, revoga as sessões para verificar 401. Exercita a recusa de chamadas diretas sem atestado, de `service_role` e de profissional vinculado que não é titular. Na janela do #182, esse roteiro do servidor de `96279bb1` terminou com código 0 em fixture `plano` limpa, com Auth, PostgREST, Supavisor, Vault e Edge locais. As duas modalidades receberam a mesma publicação e os estados vazio, revogação do único vínculo e revogação da sessão foram exercitados. As negativas de outro caso, profissional vinculado não titular, RPC sem atestado e `service_role` passaram. O roteiro cobre a fronteira HTTP de #183. A jornada composta do Portal é validada separadamente no #182.

## Revisão do #183 sobre `67d0d8ac`

A entrada no turno aberto consulta a projeção da passagem e apresenta a síntese pendente de ciência com autor e instante do turno anterior. A espera e a indisponibilidade ficam nessa região. O registro permitido segue operável e a ciência exige ação explícita. **Atualizar turno** relê a passagem no mesmo contexto e reflete a ciência já confirmada pelo servidor. Se o turno foi encerrado durante a edição, a tela permite revisar a cópia local e descartá-la mediante confirmação. O aviso explica o bloqueio da abertura enquanto o rascunho estiver pendente.

| Viewport | Botão antes, início–fim | Botão depois, início–fim | Início da barra fixa | Prancha com R13 |
| --- | ---: | ---: | ---: | --- |
| 390 × 844 | 772,4–816,4 px | 721,6–765,6 px | 773 px | [Original, antes e depois](revisao-r13-390.webp) |
| 320 × 844 | 772,4–816,4 px | 721,6–765,6 px | 773 px | [Original, antes e depois](revisao-r13-320.webp) |

A duração em linha única reduziu a altura do resumo móvel. A confirmação termina em y=713,6 e mantém 48 px de altura. O botão mantém 44 px de altura, com 7,4 px livres até a barra. As figuras usam a mesma fixture de turno encerrado e mostram o recorte R13 ampliado proporcionalmente à largura da captura. [Recortes nativos das referências](recortes-nativos.webp)

Quatro testes específicos reproduziram os quatro achados no build anterior. A revisão passou em 16 cenários Chromium e 22 testes Vitest focais, em Node 22.23.5. As fixtures separam o GET da passagem do POST explícito de ciência. O laboratório HTTP e a prova conectada seguem em trilha própria.

## R11 e R13 na primeira composição

As pranchas usam os [originais R11 e R13](../gabarito-visual.html) entregues para o redesign. A referência desktop reúne título, pessoa, data, início, fim, duração e um formulário de registro. O recorte móvel conserva caso e data, agrupa o período em duas colunas e dá largura inteira à ação final. No produto, o caso já está confirmado no cabeçalho da Ficha. O resumo põe data, horas e situação junto à ação disponível. A Passagem abre o editor textual por assunto e mantém a publicação junto à indicação de sua audiência.

| Largura | Comparação e capturas |
| --- | --- |
| 1440 px | [R11 e build lado a lado](comparativo-1440.webp) · [Turno aberto](turno-aberto-1440.webp) · [Editor de passagem](turno-passagem-1440.webp) |
| 390 px | [R13 e build lado a lado](comparativo-390.webp) · [Turno aberto](turno-aberto-390.webp) · [Editor de passagem](turno-passagem-390.webp) |
| 320 e 820 px | [320 px](turno-encerrado-320.webp) · [820 px](turno-encerrado-820.webp) |

Os [recortes nativos](recortes-nativos.webp) mantêm os pixels originais das áreas R11 desktop (565 × 394) e R13 móvel (179 × 248). As comparações ampliam cada recorte proporcionalmente até a largura do respectivo viewport. O build Vite foi aberto em Chromium 159.0.8154.6, proporção de pixel 1, com a mesma fixture fictícia de turno encerrado, 09:00–11:30 em 01/12/2026 no fuso America/Sao_Paulo. A duração real de 2 h 30 min difere das 3 h parametrizadas na fixture. Os retratos com o editor mostram a composição após a ação explícita.

| Viewport | Documento · scroll/client | Região Meu turno · scroll/client | Altura do grupo de horários |
| --- | ---: | ---: | ---: |
| 320 × 844 | 320/320 px | 288/288 px | 204 px |
| 390 × 844 | 390/390 px | 358/358 px | 204 px |
| 820 × 844 | 820/820 px | 788/788 px | 69 px |
| 1440 × 900 | 1440/1440 px | 1141/1141 px | 69 px |

A 390 px, Registrar atividade e Passagem e encerramento ficam acima da barra fixa no turno aberto. Enter leva o foco à região escolhida. No último turno encerrado, a caixa de confirmação aparece na dobra a 320 e 390 px. O botão de abertura vem logo abaixo e pode ser alcançado com Tab após a confirmação. A Ficha conserva sua faixa, índice, hash e guarda de saída.

| Recorte do inventário | Aplicação |
| --- | --- |
| A · turno próprio, execução e passagem | Profissional com vínculo vigente pode abrir ou retomar o turno, entrar na execução, consultar a síntese e registrar ciência explícita. O encerramento exige a síntese publicada. A Administração segue pela Execução e relatórios. |
| B · data, início, fim, duração e classificação de atividade | O relógio do servidor fornece os instantes. A interface formata data e hora no fuso do dispositivo. A duração usa a diferença entre os instantes oficiais, truncada ao minuto. Em aberto, o fim segue em aberto e a duração prevista aparece sob seu próprio rótulo. Os tipos e formulários de execução e passagem vêm das capacidades existentes. |
| C · lançamento retrospectivo, totalizadores e compartilhamento amplo | Permanecem no inventário. A audiência vigente continua por artefato, vínculo e fundamento familiar. |

## Consumo e desempenho

| Ação | Fonte específica de Meu turno |
| --- | --- |
| Entrada com turno aberto | 1 GET de barreira, 1 de turno atual e 1 de passagem por FR-057. |
| Entrada com ausência confirmada de turno aberto | Os mesmos 2 GETs e 1 do último para distinguir turno encerrado de caso sem histórico próprio. |
| Abrir Execução | Reconciliação da execução pela operação POST vigente, seguida de 1 GET de catálogo. |
| Abrir Passagem | Reaproveita a projeção do turno aberto. No último turno encerrado, 1 GET ao abrir. Ciência e publicação têm comandos próprios. |
| Retornar à aba | Após sessão e vínculo, o turno revalida barreira e estado. A passagem do mesmo turno revalida por região. A Execução revalida quando já aberta. |

A entrada dispensa catálogo, anexos, histórico e consentimento até a decisão de usar esses fluxos. A coleta opcional consulta consentimento vigente se a operação de turno a alcançar. A prova HTTP simulada separa a reconciliação do envio, consulta o turno do recibo antes de reconhecê-lo e verifica que Atualizar não repete abertura ou encerramento.

O estado de leitura e o rascunho ficam na instância em memória da seção. A casca confere usuário, sessão, caso e assinatura da audiência antes de reutilizá-la. Em um retorno, as projeções já abertas se confirmam antes de reaparecer. Uma resposta recusada ou de uma instância encerrada fica fora do próximo contexto.

### D8

| Build | JS inicial | Quatro módulos de turno |
| --- | ---: | ---: |
| Main `5c13ec41` | 224,78 KiB | 29,63 KiB |
| Meu turno `67d0d8ac` | 224,83 KiB | 31,42 KiB |
| Meu turno após revisão | 224,83 KiB | 32,24 KiB |

Medida com gzip -9, sem metadados do arquivo. O inicial soma o script e os preloads JS de `index.html`. A coluna de turno soma os módulos de integração, execução e os dois serviços HTTP, sem computar dependências compartilhadas. O saldo inicial sobre a referência de 179,1 KiB é +45,73 KiB. A revisão acrescenta +0,82 KiB aos quatro módulos sobre `67d0d8ac`. Usa as dependências do build de base. [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

## Reproduzir

Use Node 22 e um diretório `TMPDIR` em disco. Entre pela Carteira fictícia ou pelo hash da Ficha com seção `meu-turno`, abra os atalhos de escrita somente após a confirmação de acesso e mantenha os dados fictícios.

```sh
scripts/local/guarda-local.sh scripts/local/com-trava.sh build \
  pnpm exec vite build web --config web/vite.config.ts --outDir "$TMPDIR/build-turno"

DIST_MEU_TURNO="$TMPDIR/build-turno" CAPTURAS_MEU_TURNO="$TMPDIR/capturas-turno" \
  scripts/local/guarda-local.sh scripts/local/com-trava.sh testes \
  pnpm exec playwright test --config playwright.config.ts scripts/prova-celular/meu-turno.pw.ts
```

O Chromium usa as fixtures HTTP da prova. Os resultados documentam composição, foco, negação, consumo e sequência local. A validação do banco e da integração real pertence ao roteiro conectado.

Na primeira composição passaram 52 testes em sete arquivos no Vitest e 17 no Chromium nos arquivos `meu-turno.pw.ts`, `agenda-tarefas-turno-sistema.pw.ts`, `preenchimento-controles.pw.ts` e `relatorios-turno-familia.pw.ts`. A prova axe da tela de horários passou sem tolerâncias.

## Prova conectada e demonstração por perfil

O roteiro local percorre abertura e recuperação de resposta perdida, registro de atividade, publicação da síntese, encerramento e ciência pelo profissional seguinte. A comparação registra o tempo até a primeira ação, as requisições e o JavaScript carregado em cada largura. [Resultados, limites e comandos para testar com perfis fictícios](prova-conectada.md)

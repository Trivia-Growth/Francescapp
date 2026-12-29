# Estado — respostas orientadas na anamnese

**Base e passagem:** `d3ed5e982f941ffa949b842279273999b958f4c6`, branch `codex/anamnese-respostas-146`, despacho inicial `ctx_3636e222ec52` e correção `ctx_2bfaec82b5b2`. Worktree `~/worktrees/anamnese-respostas-146`.

## Entrega local

- FR-003 e FR-005. Contrato compartilhado, curadoria inicial e editor do roteiro, com primeira jornada na Anamnese da ficha e do guia. A gravação usa o documento cifrado e versionado existente. Uma definição fica associada à pergunta registrada. O servidor confere novas definições e impede apagar ou trocar a definição de uma resposta já registrada por meio da gravação comum.
- O histórico de texto livre permanece legível e editável. As versões com respostas orientadas mantêm os rótulos quando o roteiro é alterado. As incorporações da pré-anamnese continuam nas alçadas vigentes do CM e da Administradora ativa, referenciando seus originais.
- Superfícies conferidas no código da base. O relato autenticado é montado em Dados do Portal e aparece no painel de relatos do CM. A pré-anamnese por link tem dez campos narrativos, mantém original próprio e revisão por campo. A ativação em ambiente publicado não foi verificada.

## Evidência

- Node 22.23.5. Vitest focal sob `scripts/local/com-vez-js.sh`, 61/61 em quatro arquivos, saída 0 às 11:47 (horário de Brasília). Após ajustes pontuais, 16/16 no servidor (11:48) e 30/30 na tela (11:48), ambos saída 0.
- A prova da tela usa dados fictícios e persistência simulada. A prova do servidor usa a cifra real com chave fictícia e a operação de banco simulada. Conferem a validação, salvamento, reabertura, versão e proteção de novas escolhas ou definições alteradas.
- `pnpm run verificar:rapido` saiu 0 às 11:50, incluindo lint, typecheck, coerência de ambiente e verificador estático de migrations.
- `pnpm exec openspec validate anamnese-respostas-orientadas --strict` e `git diff --check` saíram 0.

## Correção da revisão de ae5e65e0 (28/12)

- A colisão por rótulo na incorporação do link preserva a resposta orientada original, com definição, escolhas, fonte e data, e grava a cópia narrativa com origem própria. O painel resolve a cópia vigente pelo mesmo contrato. O legado mantém a substituição no rótulo canônico. A revisão do segundo relato atualiza a cópia vigente e a versão anterior preserva a autoria registrada.
- O roteiro confirma leitura, edição e histórico sem vínculo individual para a Administradora ativa, e prevê negativas da familiar, do profissional sem vínculo ou revogado e da Administradora desativada ou rebaixada sem vínculo. As evidências conectadas dessas alçadas aguardam bancada.
- Vitest focal sob semáforo com Node 22.23.5 reproduziu as duas substituições indevidas (relato da família e do paciente), saída 1 às 09:41. Após a correção, os três arquivos focais passaram, 53/53, saída 0 às 09:42. A regressão conferiu também rótulo alternativo reservado, reuso da cópia vigente e substituição legada.
- Reteste focal da localização da cópia vigente, 7/7, saída 0 às 09:43. `pnpm run verificar:rapido` saiu 0 às 09:44, incluindo lint e typecheck. OpenSpec estrito e `git diff --check` saíram 0 nesta rodada.

## Correção do painel e proposta familiar (28/12)

- No despacho `ctx_9e3e71ee5306`, sobre `193b03d2`, a comparação de Rotina voltou a reunir a resposta orientada e as referências de Organização, Autonomia e Suporte necessário. O painel mantém a apresentação dos estados Informado, Desconhecido e Não se aplica e as referências legadas.
- O Vitest focal em jsdom sob `scripts/local/com-vez-js.sh` reproduziu a ausência de Organização nos três estados às 09:49. Após o ajuste, o mesmo arquivo passou 3/3 às 09:50, com a narrativa original e as quatro respostas profissionais no painel. Os focais adjacentes de Anamnese e pré-anamnese passaram 37/37 às 09:51. `pnpm run verificar:rapido`, OpenSpec estrito e `git diff --check` saíram 0.
- O desenho propõe dados guiados primeiro no Portal autenticado, com três temas opcionais, observação livre, definição fixada no rascunho e no original e revisão explícita pela equipe autorizada. O link permanece narrativo neste recorte. A proposta descreve compatibilidade com convites já emitidos se houver versão nova para futuros convites.
- A adoção familiar aguarda confirmação do dono sobre a curadoria e o recorte. Nesta rodada só houve alteração de comportamento no painel profissional.

## Fechamento profissional local (28/12)

- Sobre `6109d3f0`, o despacho `ctx_1ffcd6866793` tratou o foco e a descrição de erro na ficha e no guia, a descrição acessível do exemplo, a mensagem de limite do roteiro com número de linha e a derivação de origem etária no servidor. As respostas já registradas e os formatos legados seguem legíveis. A curadoria textual usa uma observação de humor no campo inicial Percurso até aqui e em Observações de humor, quando configurada.
- Sem uma indicação explícita na lista, remover a última linha de uma faixa produz o mesmo valor de uma configuração que nunca definiu essa faixa. O comportamento histórico da faixa foi preservado. Qualquer mecanismo futuro para distinguir os estados precisa de decisão sobre a configuração.
- Vitest sob semáforo com Node 22.23.5. Os testes de configuração e servidor passaram 13/13 e 16/16 após reproduzir os problemas. Os focais de Anamnese, guia e roteiro compartilhado passaram 49/49, incluindo foco, associação de erro e exemplo, progresso do guia com origem anterior e leitura da curadoria legada. O reteste final da tela passou 33/33. Verificação rápida, OpenSpec estrito e `git diff --check` saíram 0.
- A ambiguidade visual de dois rótulos iguais em seções diferentes, descrita na reconferência C, segue para a prova de experiência. O contraste e a experiência responsiva aguardam a prova real em 390 e 1440 px.

## Preparação da bancada conectada (28/12)

- Despacho `ctx_55fd775f5433`, sobre `ca142927`, após o parecer independente D. O [mapa da prova 146](../../../scripts/e2e-conectado/anamnese-146.md) registra as fontes, comandos, marcadores e estimativas. O modo `FFCM_PROVA_ANAMNESE_ORIENTADA=1` estende a pré-anamnese conectada no slot descartável. Usa fixtures fictícias, os dois destinatários do link, a API real e as telas da ficha e do guia em 390/1440 px.
- O roteiro passou a esperar histórico HTTP autorizado e alçada da Administradora ativa sem vínculo, conforme os grants e a revisão de 14/12. As provas separadas de RLS, os casos de revogação, acesso direto e as verificações manuais de leitor de tela e teclado virtual estão mapeados.
- Evidência estática em Node 22.23.5: Biome nos três módulos de prova, `node --check` nos módulos JS/TS, `sh -n` no launcher, OpenSpec estrito e `git diff --check`, todos com saída 0. Importar o módulo sem chamar a jornada validou a fixture com o parser do produto (`FIXTURE_ROTEIRO_146_VALIDA`). A pilha, o navegador, o banco e a prova do Portal aguardam execução.

## Correção da fixture conectada (28/12)

- A primeira execução do bloco 1, em `a673967e`, saiu com código 1 no controle positivo de `GET /api/familiar/pacientes`. A resposta foi HTTP 503 com `servico_indisponivel`, antes da negativa da família na Anamnese e sem os três marcadores finais.
- O roteiro agora cifra os nomes fictícios dos casos 031 e 032 com `fixture-v1` e AAD de `cadastro.paciente`, campo `nome`, formato 1 e ID do próprio caso. O vínculo da família 8 com ambos os casos expunha o envelope de teste do 032 à projeção de toda a carteira. A conferência estática confirmou as chaves e os IDs, os dois vínculos, as flags e os controles HTTP já vigentes, incluindo o 200 com o caso 031 e todas as negativas.
- Vitest focal sob `scripts/local/com-vez-js.sh` em `supabase/functions/api/pre-anamnese.test.ts` e `packages/cadastro/test/carteira-experimental.test.ts`, 15/15 com saída 0. `node --check` e Biome no roteiro, OpenSpec estrito e `git diff --check` também saíram 0. A resposta da carteira com a fixture corrigida aguarda a prova conectada.

## Preflight do catálogo na fixture conectada (28/12)

- A repetição do bloco 1 sobre `e365ba72` confirmou HTTP 200 da carteira familiar com o caso 031 e avançou até a primeira leitura do roteiro. Saiu 1 às 11:21:20 BRT com lista vazia ao fim de 36 s, antes das três marcas. O `UPDATE` não registrava quantas linhas havia afetado. A hipótese estática foi ausência da chave na bancada restaurada sem os dados da migration anterior ao corte.
- No despacho `ctx_21bafa801191`, a fixture passou a observar a chave e conferir seus metadados antes da escrita, semear apenas se ausente e exigir exatamente uma linha `lista`/`servidor` com o conteúdo da etapa no retorno e após o commit. O GET exige HTTP 200 com conteúdo exato pela mesma sessão fictícia do CM em 36 s. A falha do polling expõe apenas status, quantidade e se o conteúdo confere. As cinco linhas iniciais, as duas mudanças seguintes e as alçadas permanecem no roteiro.
- Em Node 22.23.5, passaram a importação inerte do módulo, 14 cenários com dublês de SQL e HTTP, os 9 focais de `roteiro-anamnese.test.ts` sob `scripts/local/com-vez-js.sh`, `node --check` e Biome nos dois módulos, OpenSpec estrito e `git diff --check`. A escrita em PostgreSQL e o HTTP reais aguardam a próxima janela conectada.

## Prova do foco e do alvo visual (28/12)

- A prova conectada sobre `856a3edc` confirmou a carteira HTTP 200 com o caso 031 e a primeira escrita e leitura após commit do catálogo, incluindo GET HTTP 200 com as cinco linhas. Saiu 1 às 12:00:35 BRT, na ficha a 390 px. O rádio nativo recebeu foco e a medição de viewport do `input` com `sr-only` retornou proporção 0. Ainda faltam as duas atualizações e GETs do catálogo, o restante da ficha e do guia, histórico orientado, revogação final e as três marcas do bloco.
- No despacho `ctx_485343ab3223`, o runner passou a exigir foco, erro e descrição no controle nativo e visibilidade, área na viewport e hit-test no rótulo e glifo reais. O envio por teclado também exige o contorno visível antes de selecionar com Espaço. O focal com dublês HTTP usa a ficha e o guia reais em 390 e 1440 px e compartilha as mesmas asserções com o bloco conectado.
- Em Node 22.23.5, `playwright test --list` coletou os quatro cenários focais. Checagem de sintaxe, Biome nos dois arquivos de prova, OpenSpec estrito e `git diff --check` saíram 0.
- A execução dos quatro focais sobre `c920f53e` saiu 1 às 13:39:10 BRT. Ficha e guia a 390 px e guia a 1440 px passaram. Na ficha a 1440 px, após Enter, o rádio tinha foco e o glifo exibia o contorno. O hit-test do rótulo falhou e o quadro do trace mostrou a borda superior atrás do cabeçalho.
- No despacho `ctx_e2e308d3f2a1`, a ficha e o guia passaram a focar o rádio ou a caixa nativos com `preventScroll` e a rolar o rótulo associado para o centro da área visível. A alteração está no tratamento do primeiro erro da Anamnese. O `typecheck:web` sob semáforo, Biome no módulo, OpenSpec estrito e `git diff --check` saíram 0. A revisão independente e a repetição dos quatro cenários, com o mesmo hit-test, aguardam a próxima autorização.

## Precedência da data e foco na pergunta múltipla (28/12)

- Em `627536c4`, os quatro focais de rádio passaram em 390 e 1440 px. O bloco conectado confirmou a carteira HTTP 200 com 031, a primeira escrita e releitura do catálogo, seu GET HTTP 200 com as cinco linhas, além do rádio e do erro de data na ficha a 390 px. A execução saiu 1 às 13:52:22 BRT no primeiro Salvar da múltipla, com a caixa esperada inativa e sem `aria-invalid` no log. O elemento ativo não foi registrado. As duas etapas posteriores do catálogo e as três marcas ficaram pendentes.
- No despacho `ctx_42e7c8e46cc4`, a prova com dublês na ficha a 390 px passou a exigir a precedência da data inválida com a múltipla em Informado. Após corrigir a data pela interface, exige o ISO no input nativo, a fonte do rádio, o estado da múltipla e a transferência do erro e foco para a caixa. Anexa `focusin`, `focusout`, `submit`, campo ativo e status. A prova conectada passa a conferir o `fill` antes e depois da troca de estado com as asserções atuais de viewport, hit-test, anel e Espaço. Apenas provas e documentação foram alteradas.
- Typecheck direcionado e Biome, sob `scripts/local/com-vez-js.sh`, OpenSpec estrito e `git diff --check` saíram 0. O `playwright test --list` confirmou um cenário no grep do novo focal. A execução em Chromium aguarda a janela autorizada.
- A execução do focal sobre `4d25cfa5` saiu 1 às 14:02:43 BRT. A data inválida recebeu o primeiro erro, antes da caixa. O trace mostrou a tentativa de substituir `31/02/2026` por `28/02/2026`, com o texto anterior e o ISO vazio após o `fill`. Houve zero PATCH.
- No despacho `ctx_65649d5260db`, a Anamnese passou a ignorar o `input` do editor visível antes de limpar o erro. O listener nativo no invólucro recebe esse evento antes do `onChange` delegado de `CampoData`. O input nativo de data continua sendo o sinal para limpar o erro e recalcular, pois `CampoData` dispara seu evento depois de escrever o ISO. A prova mantém a substituição pela interface, exige texto, ISO e ausência do erro de data antes de conferir a caixa, e verifica a limpeza dos dois valores. A confirmação em Chromium aguarda revisão e liberação.
- Sob `scripts/local/com-vez-js.sh`, `typecheck:web`, typecheck dos dois módulos de prova, Biome, OpenSpec estrito e `git diff --check` saíram 0.

## Continuação

- Após a revisão independente e a liberação do LittleDev, rodar uma vez o focal de precedência e transferência para a caixa no [mapa da prova 146](../../../scripts/e2e-conectado/anamnese-146.md). O bloco 1 fica para sua janela própria após o focal e ainda precisa provar as três escritas e GETs do catálogo, ficha e guia, histórico, revogação e as três marcas.
- Apresentar a proposta do Portal ao dono e confirmar a curadoria, o conteúdo mínimo de envio e a revisão antes de implementar. Manter o link no recorte narrativo enquanto se decide se haverá evolução posterior.
- Banco, Docker, navegador, deploy, push e dados reais estiveram fora desta rodada.

## Integração do Portal autenticado · 29/12

A decisão do item 146 foi incorporada ao conjunto de apresentação. O relato autenticado usa um roteiro curto da família e mantém o link público narrativo. As 39 perguntas do profissional continuam exclusivas da entrevista. A prova conectada validou versão, fonte, data, referência e repetição. Abertura e incorporação dependem das alçadas de cada ação.

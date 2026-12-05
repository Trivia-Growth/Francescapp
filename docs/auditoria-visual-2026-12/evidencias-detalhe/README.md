# Detalhe do caso da equipe · R5/R13

[Revalidação do candidato a593be2b · volta à aba, Carteira ON, medições e roteiro para Lucas](revalidacao.md)

Rodada local de 02/12/2026 com Node 22.23.5 e Chromium 159.0.8154.6. O candidato `a638ba829f7302eff03cb565d5461d04c194edf0` incorpora a Carteira aprovada e a apresentação de `8adcbe9a6c4484bb941a7e894dd00f7969673fb9`. A comparação usa a base `44858ed9e08cf52ee95aeb66010f0bf788bf8dd8`. O backend local `d6b41199430147e7367d3247e405a151a038d0c5` contém #179 e #180. As pranchas de apresentação pertencem à frente de UI.

## Prova de autorização e gravação

| Superfície | Resultado |
| --- | --- |
| SQL oficial · etapas e andamento | 1/1 em 17 s, saída 0, sem pulos ou falhas esperadas. Inclui grants, RLS, vínculo, audiência, substituição, rollback em falha de auditoria e digests de recorte. O runner também ensaiou as migrations sobre o esquema versionado restaurado em disco. [Trilha SQL](sql.txt) |
| HTTP conectado · leitura e audiência | Sem sessão, etapa e andamento retornaram 401. Um caso legado tinha etapa nula e versão 0. O plano com dois objetivos fictícios retornou 1 concluído de 2. Sem objetivos, o andamento veio nulo. Profissional vinculado pôde ler e recebeu 403 na gravação. A leitura de outro caso, a gravação fora do vínculo e a consulta familiar de andamento e histórico retornaram 403. A leitura familiar autorizada devolveu só `etapa`. |
| HTTP conectado · flag de Etapas | A flag do banco fechada devolveu 404 para leitura, andamento, histórico e escrita, com zero transições. Com a flag restaurada, o administrador gravou uma transição em outro caso. |
| Chromium + HTTP + SQL · gravação pelo CM titular | O navegador enviou **Salvar etapa** ao handler real, que retornou `diagnostico` na versão 1. O teste descartou essa resposta no transporte do navegador depois de receber o sucesso real. O SQL confirmou uma transição com seu evento permitido. **Conferir a mesma solicitação** reenviou corpo e chave idênticos, recebeu a mesma versão e preservou uma única transição e seu vínculo de auditoria. O histórico exibiu uma entrada com o motivo fictício. |
| HTTP + SQL · conflito e revogação | Nova intenção com a versão anterior retornou 409 `conflito_versao`. Com o vínculo do CM revogado e a sessão intacta, etapa, escrita, histórico e andamento passaram a 403. A transição v1 permaneceu única. |

O percurso de gravação acima rodou em `8adcbe9a` e terminou com código 0. No candidato pós-merge `a638ba82`, repeti o caminho alterado pela Carteira. O Chromium abriu a Ficha de um vínculo real, voltou para a mesma linha com foco, recebeu 403 após revogação com a sessão 200 e os cookies preservados, ocultou a Ficha e recusou o link do outro caso. A Ficha familiar abriu sem editor, histórico ou chamadas aos recursos internos de Etapas. As duas pilhas usaram o mesmo backend e encerraram os serviços locais. [Gravação e autorização](conectada.txt) · [Navegação no candidato](candidato.txt) · [Migrations do laboratório](migrations.txt)

A primeira preparação do laboratório retornou 404 no andamento porque a semente da pilha de Auth não tinha a configuração do Plano. O roteiro passou a garantir essa configuração no banco descartável. O laboratório usa Auth e Deno locais, handlers Netlify e PostgreSQL. O teste descartou o retorno de rede do navegador após a confirmação do handler, com dados e transações reais no banco local. Google e Agenda externa ficaram simulados. Não houve uso de produção.

## Consumo e estabilidade da Visão

O smoke do candidato passou em 390 e 1440 px. **Alterar etapa** e o objetivo do Plano ficaram disponíveis enquanto a sondagem administrativa estava retida. A Visão iniciou a prévia de Linha do tempo, mas fez zero GETs do Diário e zero do histórico de etapas até a abertura explícita. Fechar o histórico cancelou a primeira leitura, e reabrir o painel fez uma nova leitura. Ao seguir **Consultar Diário**, a prévia de Linha do tempo retida foi cancelada e o GET do Diário retornou 200. Voltar da Ficha pela Carteira devolveu foco à mesma linha. [Trilha da fixture](smoke-candidato.json) · [Smoke da demonstração clicável](manual.txt)

Mediana em ms (mín–máx), três contextos novos por célula. Administrador fictício, link direto para a Visão, e 300 ms por resposta de API, inclusive a sessão, com assets em tempo local. A etapa atual é a resposta que libera o editor, e a ação é o primeiro quadro em que **Alterar etapa** está habilitado. O retorno quente é Plano → Visão, com módulos já disponíveis no documento. A volta à Carteira foi exercitada separadamente no smoke e na jornada conectada.

| Build | Largura | Casca fria | Estrutura fria | Resposta de Etapa fria | Ação fria | Estrutura na volta | Resposta de Etapa na volta | Ação na volta | GETs frio / volta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `44858ed9` | 390 | 973 (949–1.014) | 1.003 (981–1.044) | 1.299 (1.277–1.340) | 1.322 (1.294–1.357) | 42 (41–43) | 334 (328–334) | 350 (343–352) | 17 / 9 |
| `44858ed9` | 1440 | 973 (971–975) | 1.003 (999–1.003) | 1.298 (1.295–1.300) | 1.321 (1.314–1.327) | 43 (34–51) | 335 (333–340) | 351 (338–351) | 17 / 9 |
| `a638ba82` | 390 | 966 (963–1.027) | 998 (991–1.054) | 1.293 (1.287–1.352) | 1.309 (1.304–1.369) | 41 (35–42) | 327 (326–327) | 342 (339–348) | 17 / 9 |
| `a638ba82` | 1440 | 975 (962–981) | 1.004 (991–1.008) | 1.300 (1.285–1.305) | 1.316 (1.302–1.327) | 36 (36–46) | 337 (335–337) | 343 (342–345) | 17 / 9 |

Cada entrada e volta fez um GET de etapa e um de andamento. No candidato, o editor abriu de 16 a 22 ms após receber a etapa na entrada e de 5 a 21 ms na volta. As 12 amostras usaram a Carteira compatível, modo padrão do build, e respostas locais fictícias. Elas registram o encadeamento e a latência do laboratório. CPU de aparelho, rede móvel e operação externa ficam fora dessa medição. [Base e requisições](medir-base.json) · [Candidato e requisições](medir-candidato.json)

### D8

JS gzip -9 em KiB. Inicial inclui scripts e preloads do HTML. O adicional na Visão mede scripts do percurso frio até as fontes iniciais estarem disponíveis. O adicional após a volta acumula a navegação Visão → Plano → Visão.

| Build | Inicial | Sobre 179,1 | Adicional na Visão | Adicional após Plano e volta |
| --- | ---: | ---: | ---: | ---: |
| `44858ed9` | 220,54 | +41,44 | 17,37 | 24,04 |
| `a638ba82` | 224,04 | +44,94 | 17,42 | 27,86 |

O candidato aumentou 3,50 KiB no inicial, 0,05 KiB nos módulos da Visão e 3,82 KiB após passar pelo Plano. O artefato intermediário `8adcbe9a` observado antes da atualização da Carteira tinha 220,94 KiB iniciais. A diferença inicial do candidato contra esse artefato foi 3,09 KiB. Os conjuntos completos mudaram entre os dois SHAs, e a trilha mede os bytes do percurso, sem atribuir o delta a um único componente. O saldo inicial continua acima do limiar de +40 KiB do D8. [Arquivos e bytes do candidato](medir-candidato.json) · [Build intermediário](d8-intermediario.json) · [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

## Roteiro para clicar no laboratório fictício

Com Node 22 e as dependências do lockfile instaladas, use as instruções de build abaixo. Rode cada perfil separadamente. Abra o endereço de loopback impresso pelo servidor e encerre com Ctrl+C antes de trocar de perfil. `case_manager` representa um CM titular vinculado e utiliza a sessão de apresentação profissional.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types "$roteiros/detalhe-francescato-manual.mjs" \
  "$TMPDIR/detalhe-final" administrador etapa-incerta
```

1. Em **Pessoas acompanhadas**, abra a primeira pessoa. Confira **Etapa atual**, **Andamento do plano**, Pendências, Plano e os vínculos para as fontes na Visão. **Ver plano completo** abre o Plano e a aba **Visão** retorna ao caso. **Voltar** devolve o foco à linha da Carteira quando ela foi usada para abrir a Ficha.
2. Como `administrador`, abra **Alterar etapa**, selecione **Diagnóstico** e use **Salvar etapa**. Em `etapa-incerta`, use **Conferir a mesma solicitação** e abra **Ver histórico de etapas**. A demonstração mantém a transição em memória e exibe uma única mudança. Para repetir como CM, use `case_manager etapa-incerta`.
3. Reinicie com `profissional normal`. A Visão tem a etapa e o andamento da pessoa vinculada, e a ação **Alterar etapa** fica ausente. Cole, na mesma aba, o endereço fictício sem vínculo impresso no terminal para conferir que a Ficha permanece protegida.
4. Reinicie com `familia normal`. Abra o vínculo visível e confira **Meu acompanhamento** e as seções familiares. A demonstração não oferece o editor nem o histórico interno de etapas. Na prova HTTP, a rota de leitura da etapa familiar tem uma projeção separada.
5. Reinicie com `administrador etapas-fechadas` para conferir a Visão com as regiões de etapa e andamento ocultas. Para reabrir o módulo fictício, digite `abrir-etapas` no terminal e recarregue. `expirar-sessao` simula um 401 ao revalidar a aba. `perder-resposta` arma a próxima gravação fictícia em memória e a mensagem de confirmação inconclusiva.

A demonstração de clique usa o mesmo Vite local e as fixtures da aplicação, com estágio gravado apenas em memória e recusas simuladas. O percurso de autorização abaixo usa Auth, handlers e banco de verdade no laboratório descartável.

## Reproduzir

Produza cada build no checkout privado do SHA correspondente. Use o diretório absoluto dos scripts de evidência em `roteiros`.

```sh
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/detalhe-prova.XXXXXXXX")
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/detalhe-final"
```

Nos ensaios com fixture, passe o diretório do build e o SHA correspondente. Repita `medir` para a base. Use `smoke` no integrado para o roteiro funcional de tráfego e cancelamento.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types "$roteiros/detalhe-francescato.mjs" \
  "$TMPDIR/detalhe-final" "$TMPDIR/medidas" a638ba829f7302eff03cb565d5461d04c194edf0 medir
```

No checkout privado de backend `d6b41199`, execute da raiz. Passe o build de `8adcbe9a` para repetir a gravação completa. Para a passagem de navegação no candidato, passe seu build e inclua `FFCM_PROVA_DETALHE_NAVEGACAO=1` no `env -i`. O launcher usa a guarda, a trava da pilha e a trava do Chromium, confere as portas em loopback e remove o laboratório ao sair.

```sh
umask 077
lab=$(mktemp -d "$HOME/.cache/ffcm-fatia1.XXXXXXXX")
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  SUPABASE_TELEMETRY_DISABLED=true scripts/local/guarda-local.sh \
  "$roteiros/detalhe-francescato-conectado.sh" "$build_final" "$lab"

FFCM_BANCO_SEM_PULO=1 FFCM_BANCO_PARALELO=2 scripts/local/guarda-local.sh \
  pnpm run verificar:banco scripts/testar-etapas-e-andamento-local.sh
```

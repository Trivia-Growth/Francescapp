
# Casos · roteiro do modo rico

A lista envia `POST /api/pacientes/casos` conforme o contrato `lista-casos.ts` de `40379ae`. A distribuição administrativa usa `GET /api/carteira/distribuicao-etapas` conforme `etapas-caso.ts` do #179 (`9c23a18`). A fixture valida consultas e resultados pelos schemas oficiais do checkout. Os dados e as negativas das fixtures servem para conferir a interface e o tráfego do navegador. A autorização real exige execução pela pilha conectada.

## Smoke preliminar da lista

O build `02466ef09db28d481143b7fc6af007fd3cd0e479` foi compilado localmente com a flag de Vite ligada e desligada. Em Chromium 159.0.8154.6, o ON passou seis cenários com `--so-lista` e bloqueou a sonda de Trusted Types. O OFF passou os 11 cenários da Carteira compatível com zero tentativas dos endpoints ricos. A demonstração HTTP fictícia abriu a pesquisa integral profissional e encontrou uma pessoa que ficava além da primeira página. O contrato da distribuição passou a validação isolada da fixture em `576fd7e`. A interface da distribuição ainda aguardava o build integrado. [Trilha ON](02466ef0/lista-on.json) · [Trilha OFF](02466ef0/lista-off.json) · [Demonstração HTTP](02466ef0/demonstracao.txt) · [Validação dos schemas](02466ef0/fixture-contratos.txt)

A conferência preliminar da saída D8 encontrou 220,60 KiB iniciais em gzip -9 (+41,50 KiB sobre 179,1 e +2,54 KiB sobre o #170) e 9,30 KiB adicionais na entrada profissional. Esses números pertencem ao build sem o painel, com uma observação por largura. [Saída D8 preliminar](02466ef0/d8-on-preliminar.json)

## Matriz da rodada congelada

| Cenário | Observar em Chromium |
| --- | --- |
| ON · Profissional, 390 e 1440 px | Uma consulta inicial em POST. Ao preencher **Nome ou código**, aguardar o intervalo de observação sem pedidos novos. Enviar **Buscar** ou Enter para enviar o termo no corpo, sem parâmetros na URL. Encontrar Angela Ficcional de Prova 20, que está além da primeira página. |
| Campos permitidos e ausências | Conferir a primeira linha com código, etapa, tipo e data da ação e do último registro e data de revisão. Na segunda, os campos nulos mostram ausência de registro. Na terceira, a fonte ausente tem rótulo de indisponibilidade. A conta profissional fica sem responsável e situação administrativos e sem painel de distribuição. |
| Filtro e cursor | Busca enviada permanece no corpo da página 2. Pendências e motivo compõem o filtro, reiniciam o cursor, mantêm a busca aplicada e consultam uma página por vez. A trilha conserva apenas os nomes dos filtros, a presença de termo e cursor e o status. |
| Consumo por rota | Antes de escolher a pessoa, zero GETs por caso e zero leituras de seções. Home, foco e hover do atalho de Casos, seletor de documentos, Ficha e conta familiar fazem zero POSTs da lista rica e zero GETs de distribuição. Casos profissional também faz zero GETs de distribuição. |
| 404 e 503 na lista | 404 do POST inicia o GET da Carteira compatível e restaura a busca restrita à página. 503 mantém o modo rico com recuperação local. Tentar novamente repete somente o POST da lista. |
| ON · Administração | Distribuição conta 26 casos da Carteira inteira enquanto a tabela tem 20 na página inicial. Reter o GET deixa a linha acionável. O 503 e a tentativa ficam no painel e a tentativa consulta somente o GET de distribuição. A página 2 tem seis linhas e o total permanece 26. |
| OFF | A lista usa a busca por nome da página, os filtros e o cursor da Carteira compatível. Zero chamadas a ambos os endpoints ricos. |
| CSP e D8 | A CSP fica ativa no build servido. Contar zero eventos inesperados em cada roteiro ON e verificar que a atribuição direta de HTML é bloqueada. Rodar a prova oficial de Trusted Types no build OFF para a varredura ampla. Medir o JS inicial e os chunks observados em ON/OFF com gzip -9 e comparar contra o #170 e 179,1 KiB. |

### Executar após integração

Use um checkout isolado do SHA congelado, Node 22, dependências do lockfile e Chromium do Playwright. Os contratos oficiais da lista e da distribuição devem estar presentes no checkout. Os caminhos de saída ficam em disco local.

```sh
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/casos-rico.XXXXXXXX")
VITE_FFCM_LISTA_CASOS_RICA=true scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/on"
VITE_FFCM_LISTA_CASOS_RICA=false scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/off"

scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-rico.mjs \
  "$TMPDIR/on" "$TMPDIR/roteiro-on"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-smoke.mjs \
  "$TMPDIR/off" "$TMPDIR/roteiro-off"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-matriz.mjs \
  "$TMPDIR/off" "$TMPDIR/matriz-off"

node scripts/prova-celular/casos-francescato-d8.mjs "$TMPDIR/on" "$TMPDIR/roteiro-on/rico.json"
node scripts/prova-celular/casos-francescato-d8.mjs "$TMPDIR/off" "$TMPDIR/matriz-off/medicoes.jsonl"
```

A medição D8 do ON registra os scripts observados na entrada profissional antes das ações. A amostra administrativa registra os scripts usados até o painel de distribuição funcionar. O roteiro ON sem o painel integrado pode ser rodado com `--so-lista`, que exclui o teste do painel e carrega só o schema da lista. A prova oficial ampla `trusted-types-producao.mjs` usa `web/dist`. Para executá-la, disponibilize o build OFF nesse caminho em checkout próprio e rode o script com a trava `playwright` e a guarda local.

### Clicar no servidor fictício

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-manual.mjs \
  "$TMPDIR/on" profissional normal --rico
```

1. Abra o endereço de loopback impresso. Digite **Angela Ficcional de Prova 20**. O resultado permanece em repouso até **Buscar**. Clique e abra a pessoa encontrada. Volte à Carteira. Busque **Ficcional** e avance para conferir a página 2. Aplique **Pendências abertas** e **Motivo de atenção** para retornar à primeira página do novo recorte.
2. Com o profissional, confira códigos e motivos. Compare o caso **Gela** com **Bruno Costa Ficcional** e **Cacá** para observar dados presentes, nulos e ausentes. As colunas administrativas ficam fora deste perfil.
3. Digite `lista-503` e envie nova busca. A falha aparece na lista e **Tentar novamente** a recupera. Digite `lista-404` e envie outra busca para passar à Carteira compatível. Reinicie o servidor para uma nova sessão ON.
4. Reinicie com `administrador normal --rico`. Vá a **Como funciona**, digite `distribuicao-503` e abra Casos. A próxima consulta de distribuição aguarda 2,5 s e falha no próprio painel. A lista continua acionável. **Tentar novamente** recupera o gráfico e o total de 26. O comando `distribuicao-lenta` exercita só o atraso.
5. Reinicie com `familia normal --rico` e confira **Meu acompanhamento**. Para repetir com OFF, passe o build OFF e omita `--rico`. A demonstração OFF segue o [roteiro compatível](README.md#roteiro-para-lucas-no-modo-compatível).

Para reproduzir só o smoke preliminar de `02466ef`, use `--rico --so-lista` na demonstração e pule o passo do painel.

## Prova conectada a preparar com o servidor congelado

Árvore de laboratório `576fd7e37de3fc7525a4b471d5cf26d74fa01346`, combinação local de `9c23a18` e `52849a4`. As migrations `20261202210000` e `20261202213000` seguem a ordem de #179 e #180. A aplicação de browser usa `VITE_FFCM_LISTA_CASOS_RICA=true`. O servidor usa `FFCM_LISTA_CASOS_RICA=true`, e as etapas dependem de `ffcm.etapas_caso.ativo`.

Reutilizar o [laboratório conectado de autorização](../evidencias-fatia-1/autorizacao-integrada/README.md) com loopback, chaves de fixture, trava do servidor e do Chromium e guarda local. Registrar versões dos três contratos exercitados e o estado de cada flag. Após seed sintético, conferir POST com paginação e busca fora da primeira página, sem o responsável administrativo na conta profissional, 403 familiar, recusa real do GET de distribuição para profissional, agregado administrativo integral independente da busca e revogação do caso na mesma sessão. Confirmar código, datas e nulidade contra o que o banco devolve. Agenda/Google seguem simulados quando o laboratório usa o adaptador local. Essa prova conectada e a rodada ON completa aguardam o SHA congelado com o painel.

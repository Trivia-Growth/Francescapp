# Aceite conectado da Anamnese orientada

Fonte da cobertura: parecer independente `revisao-146-d.md`, implementação `ca14292792847961d5af0c54fd8e04b62bf78f69`, base `d3ed5e982f941ffa949b842279273999b958f4c6`, e mudança [anamnese-respostas-orientadas](../../openspec/changes/anamnese-respostas-orientadas/design.md). O roteiro abaixo usa dados [TESTE] do lote `plano`. As provas preparadas aqui aguardam execução sobre o SHA final da fatia.

## Mapa de cobertura

| O que verificar | Fonte da prova | Resultado esperado |
| --- | --- | --- |
| Ficha e guia em 390 e 1440 px | `pre-anamnese.sh` com `FFCM_PROVA_ANAMNESE_ORIENTADA=1`; helpers `anamnese-orientada.mjs` e `../prova-celular/anamnese-orientada.ts` | Clique em Salvar abre a seção recolhida na ficha, conserva o rascunho e foca rádio, caixa, texto, fonte e editor visível de data em erro. O erro aparece na descrição acessível. Tab e Espaço selecionam as opções. Rótulo longo não estoura a tela, alvo de toque mede pelo menos 44 px e o contraste computado do exemplo atinge 4,5:1. No guia, a validação impede avançar enquanto incompleta. |
| Gravar e reabrir em ficha e guia, versões, mudança de roteiro e legado | Mesmo comando. `anamnese-primitivas.pw.ts` e `anamnese-historico.pw.ts` complementam com o cliente real e rede simulada. | A recarga lê as escolhas e o texto do servidor, mantendo outras seções. A história profissional anterior e a cópia do link continuam legíveis. Reordenar o roteiro preserva a definição gravada. Retirar linha etária com outra vigente libera a antiga pendência no guia sem apagá-la. Retirar também a última ativa o padrão histórico. O histórico real responde 200 para o CM, com cursor, versão, autor e conteúdo. |
| Link narrativo, comparação e incorporação | `pre-anamnese.mjs` reutiliza emissão, dois destinatários, revisão de campo, recarga, conflito de versão e revogação. | Aos 390 e 1440 px, a Rotina orientada aparece junto de Organização, Autonomia e Suporte necessário, com o original narrativo. A incorporação da Rotina nos dois modos cria uma cópia com origem própria e mantém a resposta profissional, o original, a versão e a autoria. O CM incorpora o relato da família e a Administradora sem vínculo incorpora o do paciente. Um link usado/revogado é recusado. |
| Profissional responsável e Administradora ativa sem vínculo | HTTP no mesmo lote e `administrador_sem_vinculo_producao.sql`. | Ambos leem, editam e consultam histórico. A Administradora também lê e revisa o link, com autoria da versão e auditoria administrativa. Nenhum vínculo é criado. |
| Negativas de caso, papel, revogação e acesso direto | HTTP no mesmo lote e SQL abaixo. | Para profissional sem vínculo, outro caso ou vínculo revogado, as operações recusam sem dados. Familiar, Administradora desativada e rebaixada sem vínculo recebem recusa sem conteúdo. O JWT fictício sem atestado recebe 403 nas RPCs diretas. SQL verifica alçadas, RLS e grants, inclusive a separação entre wrapper e operação privada. |
| Portal familiar ainda narrativo | `../testar-cadastro-relato-portal-http-local.sh`, `relato_portal_incorporacao_producao.sql` e provas focais do Portal. | Família autorizada salva, reabre e envia o texto com recibo. A equipe autorizada vê o original e pode incorporá-lo separadamente. Sem perguntas orientadas no Portal. |
| Etapas manuais de experiência | Mesmo caso fictício, em 390 e 1440 px. | Registrar anúncio com leitor de tela, foco visível e rolagem com teclado virtual real. Conferir recuperação pelo calendário, envio em Desconhecido e Não se aplica sem escolha e com fonte/data, e a identificação de registros se dois rótulos profissionais iguais vierem de seções distintas. Um teste de descrição acessível do Chromium não substitui o anúncio e o teclado nativo. |

## Comandos para a janela autorizada

Antes da pilha, execute só o focal de foco com a aplicação real e dublês HTTP. Ele cobre ficha e guia em 390 e 1440 px com envio inválido por clique e teclado. Exige foco e erro no rádio nativo, rótulo e glifo inteiros na viewport, hit-test livre e anel visível após Enter. Espaço seleciona a opção sem envio. A prova mede o estado deixado pelo produto após o envio inválido, sem rolar até a opção.

```sh
FFCM_TESTES_MAX=1 scripts/local/com-trava.sh testes pnpm exec playwright test \
  --config playwright.config.ts scripts/prova-celular/anamnese-primitivas.pw.ts \
  --grep 'foco do rádio nativo e alvo visual'
```

Se o alvo ficar fora da viewport ou encoberto, corrija primeiro a rolagem do alvo visual no produto e repita só o focal. Se a geometria passar e faltar o anel no teclado, corrija o indicador e repita o focal. Os quatro cenários do rádio passaram em `627536c4`.

Depois da falha da caixa na ficha a 390 px, a próxima janela curta é para um único focal com dublês. O primeiro envio deve priorizar a data inválida com a múltipla já em Informado. Depois da correção, confira o ISO e a fonte do rádio, a transferência do erro para a caixa nativa, geometria, hit-test, contorno por teclado e seleção por Espaço. O anexo registra os eventos de foco e de envio e o status apresentado, sem gravação da Anamnese.

```sh
FFCM_TESTES_MAX=1 scripts/local/com-trava.sh testes pnpm exec playwright test \
  --config playwright.config.ts scripts/prova-celular/anamnese-primitivas.pw.ts \
  --grep 'transfere o erro da data corrigida para a caixa nativa' \
  --workers=1 --retries=0 --trace=on
```

Use Node 22, Deno no PATH e uma vaga reservada. Defina `FFCM_PILHA_SLOT` com o slot autorizado e use o próprio worktree do SHA em revisão. O runner da pré-anamnese adquire a trava de testes, inicia lote local `plano`, ensaia migrations no slot, usa o proxy e a Edge reais e remove a pilha ao sair. As capturas abaixo são exclusivas de dados fictícios. Registre o SHA, os horários, as marcas e o resultado de cada comando.

```sh
export PATH="$HOME/.deno/bin:$PATH"
: "${FFCM_PILHA_SLOT:?exporte o slot autorizado}"
FFCM_PILHA_FORCAR=0 FFCM_INTEGRACOES_REAIS_LOCAL=0 \
  FFCM_TESTES_MAX=1 FFCM_PROVA_ANAMNESE_ORIENTADA=1 \
  FFCM_PRE_ANAMNESE_EVIDENCIAS="$PWD/test-results/anamnese-146" \
  scripts/e2e-conectado/pre-anamnese.sh
```

**Estimativa:** 15–25 min para subida, migrations, build e roteiro conectado, incluindo até 36 s por atualização do catálogo. As quatro execuções de ficha/guia e a comparação de link produzem capturas próprias. Exija as marcas `PRE_ANAMNESE_CONECTADA_OK`, `ANAMNESE_146_FICHA_GUIA_HISTORICO_OK` e `ANAMNESE_146_LINK_E_ALCADAS_OK`. A previsão não inclui espera por vaga.

O bloco confere a chave `ffcm.anamnese.roteiro` no banco descartável antes de escrever. Semeia a chave quando ausente e valida tipo `lista` e exposição `servidor` quando presente. A escrita deve retornar uma linha com o conteúdo exato da etapa, e uma nova conexão confirma o valor após o commit. As cinco linhas iniciais e as duas mudanças seguintes devem aparecer exatamente no GET do catálogo com HTTP 200 em até 36 s, na mesma sessão fictícia do CM. Em caso de falha HTTP, registre status, quantidade e se o conteúdo confere, sem incluir o corpo ou os cabeçalhos.

Complemento de navegador com dublês HTTP, sob a mesma fila de testes. Duração estimada de 3–6 min. Aqui a Anamnese real roda no navegador, com persistência simulada. O cenário de leitura administrativa simulada cobre a apresentação em modo somente leitura, enquanto a alçada real da Administradora ativa é comprovada no roteiro conectado.

```sh
FFCM_TESTES_MAX=1 scripts/local/com-trava.sh testes pnpm exec playwright test \
  --config playwright.config.ts \
  scripts/prova-celular/anamnese-primitivas.pw.ts \
  scripts/prova-celular/anamnese-historico.pw.ts
```

RLS e autorização sobre o esquema descartável de referência, sem banco remoto. Preferir o ensaio dirigido abaixo quando a janela for curta. As provas SQL sobre a cadeia legada podem ser usadas em complemento, considerando as falhas de cadeia já registradas no projeto.

```bash
mapfile -t migrations_pendentes < <(
  awk -v maxima="$(cat supabase/referencia/producao/versao-maxima.txt)" \
    -F/ 'substr($NF, 1, 14) > maxima' < <(printf '%s\n' supabase/migrations/*.sql)
)
scripts/local/base-producao.sh "${migrations_pendentes[@]}" \
  supabase/tests/administrador_sem_vinculo_producao.sql \
  supabase/tests/pre_anamnese_producao.sql \
  supabase/tests/relato_portal_incorporacao_producao.sql
scripts/local/guarda-local.sh scripts/testar-cadastro-relato-portal-producao-local.sh
```

**Estimativa:** 8–15 min para banco, com as duas execuções em sequência. Conferir `ADMINISTRADOR_SEM_VINCULO_EDICAO_E_AUDITORIA_OK`, `ADMINISTRADOR_SEM_VINCULO_ACOMPANHAMENTO_OK`, `PRE_ANAMNESE_PERFIS_E_TRANSACOES_OK`, `PRE_ANAMNESE_GRANTS_E_ATESTADO_OK` e `RELATO_PORTAL_CM_OK`. O runner do Portal exige internamente as marcas de catálogo, autorização, concorrência, retenção e rollback, conforme seu script. O gate da ativação continua sendo o do repositório e deve provar as suítes obrigatórias sem pulos.

Para o Portal narrativo, separe mais 6–10 min no slot descartável autorizado 2, 3 ou 4. O runner precisa do build local do SHA, deixado pelo primeiro comando. Complementar com o painel em dois tamanhos e o ensaio de incorporação SQL acima.

```sh
scripts/testar-cadastro-relato-portal-http-local.sh
scripts/local/com-vez-js.sh pnpm exec vitest run \
  web/cadastro-relato-portal-integracao.test.tsx web/relatos-portal-cm.test.tsx
```

Reserve 10–15 min para a lista manual da matriz. No roteiro funcional, retome o caso fictício após salvar e confira as mesmas escolhas no registro e nas versões anteriores. Para o leitor de tela, percorra erro por erro, incluindo a data impossível `31/02/2026`, a correção via calendário e a volta do foco ao controle. Registre a plataforma de tecnologia assistiva, os anúncios ouvidos e qualquer perda de contexto. No Portal, use somente a versão textual vigente, do rascunho reaberto à incorporação explícita. A janela total estimada é de 42–71 min, sem filas.

Se histórico do CM ou da Administradora devolver 503, registre o código, a fase, a migração `20261219900000` e o status do wrapper atestado. A expectativa é 200 no caminho autorizado. Da mesma forma, a antiga recusa da Administradora nos atos da pré-anamnese não serve como referência após `20261219960100`. O roteiro F2 maior em `cadastro-guiado.mjs` é fonte para a navegação e para a revogação, mas ainda contém uma expectativa D5 de leitura administrativa sem edição que precisa de revisão própria antes de servir como gate desta fatia.

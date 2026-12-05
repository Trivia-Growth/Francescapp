# Meu turno · prova complementar de 2.4

Base publicada `5c13ec41`, com a mesma árvore de `a8cf62db` do #181. O primeiro candidato do #183 é `67d0d8ac25a3e3965e217d440dfa967e06b78e96`. A rodada histórica `e89207d42b422925df2cce6458f92d0f58c1b348` estabeleceu o controle de CSP. O produto final `957319facbad15b7c0360a8ffc0cff43d6f323ac` inclui a atualização concorrente da passagem de `6f4ef154` e a correção do fundo do diálogo. A frente visual traz os comparativos R11/R13 e a medição do encaixe. [Evidências da interface](README.md)

## Banco e alcance da prova

A coordenação executou `testar-turno-atual-local.sh` e `testar-turno-grupo3-local.sh` com Node 22.23.5, PostgreSQL descartável e TMPDIR ext4. As duas suítes passaram em 9 s e o ensaio sobre o esquema versionado restaurado aplicou 17 arquivos. A tentativa anterior parou antes do SQL por volume somente leitura. A execução válida usou o contêiner isolado com temporário gravável. Os logs locais estão em `/home/lucas/.cache/tur.M0WJZ4/`. O comando abaixo compara a árvore de backend das suítes, incluindo as dependências SQL transitivas.

```sh
git diff --exit-code 5c13ec41 67d0d8ac -- \
  scripts/testar-turno-atual-local.sh scripts/testar-turno-grupo3-local.sh \
  supabase netlify/functions packages
git diff --exit-code 67d0d8ac e89207d -- \
  scripts/testar-turno-atual-local.sh scripts/testar-turno-grupo3-local.sh \
  supabase netlify/functions packages
git diff --exit-code e89207d 957319fa -- \
  scripts/testar-turno-atual-local.sh scripts/testar-turno-grupo3-local.sh \
  supabase netlify/functions packages
```

O laboratório usa Auth da Edge local, handlers HTTP, PostgREST e PostgreSQL com as operações de turno, sessão, vínculo, barreira e passagem. A fixture cifra os metadados fictícios de autoria com a chave do laboratório para exercitar também as leituras autenticadas. O relógio do banco corre normalmente e a interface usa America/Sao_Paulo. As integrações externas ficam simuladas pela pilha. O percurso usa texto e não concede localização. A perda de resposta acontece no Chromium depois da confirmação do serviço. A ocultação de aba e o atraso de 300 ms nas medições são induzidos pelo roteiro.

## Comparação de consumo

São três visitas autenticadas por largura e build, com a Carteira no modo compatível (`VITE_FFCM_LISTA_CASOS_RICA=false`) e o mesmo servidor local. Cada contexto faz login antes da medição. A visita começa no hash de Meu turno e a ação fica disponível quando a confirmação de abertura pode receber interação. Uma espera de 300 ms retém cada resposta de API nessa visita. O tamanho inicial soma o JavaScript referenciado pelo HTML. A rota soma os scripts adicionais pedidos no percurso da seção, em gzip nível 9. Esse recorte inclui a Ficha. A frente visual mede os quatro módulos de turno.

| Build | 390 px, mediana (mín–máx) | 1440 px, mediana (mín–máx) | GETs por visita | JS inicial | JS adicional na visita |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base `5c13ec41` da primeira rodada | 1.514 ms (1.467–1.912) | 1.474 ms (1.449–1.919) | 4–5 | 224,91 KiB | 49,88 KiB |
| Candidato `67d0d8ac` | 1.872 ms (1.866–1.899) | 1.921 ms (1.909–1.930) | 3 | 224,97 KiB | 51,66 KiB |
| Base `5c13ec41` da rodada `e89207d` | 1.871 ms (1.860–1.876) | 1.889 ms (1.877–1.971) | 4–5 | 224,91 KiB | 49,88 KiB |
| Candidato `e89207d` | 1.865 ms (1.389–1.870) | 1.880 ms (1.869–1.884) | 3 | 224,98 KiB | 52,73 KiB |
| Base `5c13ec41` da rodada final | 1.860 ms (1.851–1.869) | 1.890 ms (1.879–1.892) | 4 | 224,91 KiB | 49,88 KiB |
| Candidato `957319fa` | 1.863 ms (1.854–1.878) | 1.880 ms (1.871–1.886) | 3 | 221,03 KiB | 52,82 KiB |

Os candidatos consultaram barreira, turno atual e último turno. A base também consultou consentimento e, em uma visita histórica, catálogo. As duas medianas finais ficaram próximas das da base na rodada pareada. As três amostras por largura não isolam o custo de cada etapa. [Amostras iniciais](medidas-conectadas-67d0d8ac.json), [amostras de e89207d](medidas-conectadas-e89207d.json), [amostras finais](medidas-conectadas-957319fa.json)

O Chromium a 320 px alcançou a caixa por teclado, habilitou o botão com Espaço e transferiu o foco ao botão com Tab. A região e o documento ficaram sem rolagem horizontal. Os comparativos da composição em 390 e 1440 px permanecem na [evidência da interface](README.md).

## Replay da abertura

No build `67d0d8ac`, o Profissional entrou pela Carteira, abriu o Caso Fictício 1 e encontrou Meu turno no índice da Ficha. O primeiro POST de abertura devolveu 200 e versão 1. O navegador descartou a resposta depois do commit. A tela escondeu os horários e colocou o foco em **Recuperar operação pendente**. Atualizar e ocultar/reexibir a aba preservaram a operação pendente. A recuperação consultou o turno pelo UUID antes de reconhecer o recibo e exibiu o instante oficial da abertura. O banco confirmou uma linha de turno e uma requisição concluída de abertura antes e depois da recuperação. A contagem de POSTs de abertura permaneceu em um.

Os controles HTTP do laboratório confirmaram turno vazio para o profissional vinculado, 403 para caso sem vínculo, Família e Administração, e 401 sem sessão. O 503 inicial ocorreu porque a restauração oficial contém o esquema e a primeira fixture só atualizava linhas de configuração ausentes. O roteiro semeia essas linhas com valores fictícios. Para os subcaminhos de execução, o adaptador do laboratório interpreta o wildcard já declarado na função Netlify. A requisição continua no handler existente, com suas validações, autenticação, atestado e RPC.

No primeiro candidato, a rodada `conectada-12.log` também confirmou a ocorrência textual, a guarda de rascunho, o POST da síntese seguido de GET 200 com versão 1 e conteúdo igual e o encerramento pela interface. A rodada terminou com um evento `style-src-elem` e deixou a ciência e as negativas posteriores para a repetição.

## Controle histórico em `e89207d`

O diferencial iniciado em `36c38939` muda a apresentação da passagem na abertura do turno seguinte, o retorno da síntese e a composição móvel. A repetição usa `e89207d` e o mesmo backend. Após descartar a resposta de abertura, o roteiro reenviou a mesma requisição HTTP na sessão original, com o mesmo corpo, reserva e chave. O serviço devolveu 200 com o mesmo turno e o banco manteve uma única abertura concluída. Na interface, **Recuperar operação pendente** consultou o turno antes de reconhecer o recibo, sem novo POST de abertura.

O caminho de execução confirmou a reconciliação e o catálogo antes de abrir o registro. A ocorrência textual retornou 200 e o banco confirmou uma ocorrência. O diálogo de saída preservou o rascunho. A publicação retornou 200, com GET 200 da versão 1 e conteúdo estruturalmente igual. O botão de encerramento só ficou disponível após a síntese e a confirmação explícita. O turno mudou para a versão 2 na mesma linha, com horários do serviço exibidos na Ficha.

Ao abrir o turno seguinte, o destinatário recebeu um GET da passagem e o aviso de ciência pendente. Abrir **Passagem e encerramento** reutilizou essa leitura. A ciência ficou em zero no banco até **Registrar minha ciência**, que devolveu 200 e gravou uma única linha. O aviso saiu após a confirmação.

Com o interruptor local fechado, o serviço respondeu 503 e a abertura sumiu da tela. Ao religar, o mesmo serviço respondeu 200 e **Atualizar turno** recuperou o encerramento confirmado. A revogação de vínculo retirou a seção e devolveu 403 enquanto a sessão ainda respondia 200. Depois da revogação da sessão, a consulta do turno e a sessão responderam 401 e o Chromium voltou ao login. Administração e os dois modos de Família vinculada abriram a Ficha sem Meu turno e sem pedidos das rotas de turno ou execução da equipe.

### CSP e Trusted Types

O smoke da jornada de escrita encontrou um bloqueio `style-src-elem` inline ao selecionar **Voltar aos casos** com o rascunho de síntese aberto. A ação isolada reproduziu um evento na base (`index-D4p2lSYj.js:10`) e um no candidato (`index-XAlsfROL.js:10`). Em ambos, o Chromium observou uma tag `style` inserida no `head` com o marcador `data-scroll-locked`. O caminho parte de `web/componentes/ui/dialogo.tsx:159`. O `Radix.Overlay` monta `RemoveScroll` (`@radix-ui/react-dialog`, `dist/index.mjs:126`), `react-remove-scroll-bar@2.3.8` gera o estilo e `react-style-singleton@2.2.3` anexa a tag em `dist/es2015/singleton.js:25`. A guarda preservou o rascunho nas duas árvores. O bloqueio veio da dependência empacotada pela aplicação. A asserção de zero eventos deu código 1 após os demais controles passarem. O log da contraprova está em `/home/lucas/.cache/meu-turno.C4h9T7/conectada-e89207d-contraprova.log`.

## Prova final em `957319fa`

O Chromium percorreu a Carteira, abriu o turno e reconciliou a resposta perdida. O reenvio HTTP devolveu o mesmo turno com uma única abertura no banco. O registro de ocorrência textual, a proteção de rascunho, a publicação e releitura da síntese na versão 1 e o encerramento na versão 2 foram confirmados. O serviço registrou início às 21:38:21 e fim às 21:39:02 em America/Sao_Paulo.

O próximo profissional abriu o turno e recebeu a passagem em um GET. Após confirmação explícita da ciência, a prova reteve uma leitura seguinte real e acionou **Atualizar turno**. Ao liberar a leitura pendente, um segundo GET confirmou a ciência, que continuou registrada uma vez no banco. O foco permaneceu em **Voltar aos casos**.

A ação de guarda de rascunho preservou a edição no produto corrigido e a coleta CSP/Trusted Types da jornada ficou vazia. O laboratório confirmou novamente indisponibilidade e retorno (503 → 200), revogação de vínculo com sessão válida (403 e 200), sessão revogada (401 com retorno ao login) e ausência de leituras de turno e execução da equipe em Família.

A rodada terminou com código 0 no Chromium `159.0.8154.6`. A pilha descartável removeu os serviços, a rede local e a ligação para o build. O log completo está em `/home/lucas/.cache/meu-turno.C4h9T7/conectada-957319fa.log`.

## Reproduzir em loopback

Em checkout próprio com os roteiros, use Node 22.23.5 e as dependências do lockfile. Os diretórios de build e de laboratório ficam em ext4 sob home. Deixe `web/dist` ausente nesse checkout enquanto o laboratório roda. A pilha serve cada build, por vez, em `http://localhost:56827` e desfaz a ligação de `web/dist` ao encerrar.

```sh
umask 077
export PATH="$HOME/.local/opt/node-v22.23.5-linux-x64/bin:$PATH"
export TMPDIR=$(mktemp -d "$HOME/.cache/meu-turno.XXXXXXXX")
mkdir "$TMPDIR/base-src" "$TMPDIR/candidato-src"
git archive 5c13ec41 | tar -x -C "$TMPDIR/base-src"
git archive 957319facbad15b7c0360a8ffc0cff43d6f323ac | tar -x -C "$TMPDIR/candidato-src"
(cd "$TMPDIR/base-src" && pnpm install --offline --frozen-lockfile --ignore-scripts)
(cd "$TMPDIR/candidato-src" && pnpm install --offline --frozen-lockfile --ignore-scripts)

VITE_FFCM_LISTA_CASOS_RICA=false scripts/local/guarda-local.sh scripts/local/com-trava.sh \
  build-web bash -c 'cd "$1" && pnpm run build:web --outDir "$2"' \
  bash "$TMPDIR/candidato-src" "$TMPDIR/candidato"
VITE_FFCM_LISTA_CASOS_RICA=false scripts/local/guarda-local.sh scripts/local/com-trava.sh \
  build-web bash -c 'cd "$1" && pnpm run build:web --outDir "$2"' \
  bash "$TMPDIR/base-src" "$TMPDIR/base"

pilha=$(mktemp -d "$HOME/.cache/ffcm-fatia1.XXXXXXXX")
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  SUPABASE_TELEMETRY_DISABLED=true FFCM_PROVA_TURNO_PASSAGEM_AUTOMATICA=1 \
  FFCM_PROVA_TURNO_REVALIDAR_PASSAGEM=1 scripts/local/guarda-local.sh \
  bash scripts/prova-celular/meu-turno-conectado.sh "$TMPDIR/candidato" "$TMPDIR/base" "$pilha"
```

### Demonstração por perfil

Adicione `FFCM_PROVA_TURNO_MANUAL=1` ao `env -i` acima e use um novo diretório de pilha. O terminal informa a hora inicial do banco em America/Sao_Paulo e o caminho do arquivo privado de acessos fictícios. Use esse horário como referência. A abertura e o encerramento mostram os respectivos horários efetivos do servidor. Em cada perfil, use uma janela separada ou saia da conta anterior. A subida do modo manual e a remoção do arquivo de acessos após `sair` foram verificadas em loopback com código 0. [Abrir aplicação em loopback](http://localhost:56827/)

1. Entre como **Profissional remetente** pelo acesso interno. Em **Pessoas acompanhadas**, abra **Caso Fictício 1**, vá ao índice da Ficha e selecione **Meu turno**. O caso começa sem turno próprio. Marque a confirmação e abra o turno. Após confirmar, a tela mostra a abertura e mantém o fim em aberto.
2. Abra **Registrar atividade**. Para registrar ocorrência textual, preencha descrição e providência fictícias e escolha um minuto entre a abertura confirmada e a hora atual. Se a abertura ocorreu neste minuto, aguarde o próximo minuto inteiro.
3. Abra **Passagem e encerramento**. Preencha a atividade e a data local, experimente **Voltar aos casos** e fique na edição para conferir que o texto permanece. Publique a síntese, marque a confirmação de encerramento e encerre. O horário final passa a aparecer na Ficha.
4. Entre como **Profissional seguinte** e abra o turno no mesmo caso. Confira a indicação de passagem pendente, abra **Passagem e encerramento** e use **Registrar minha ciência**. Tente abrir **Caso Fictício 3** pela URL de outro caso no arquivo privado. O profissional não tem vínculo com ele.
5. Entre como **Administração** e confira que o turno próprio não aparece. Em **Família gerenciada**, abra o Caso Fictício 1 e confira a Ficha familiar sem o turno da equipe. Digite `sair` no terminal para apagar o arquivo de acessos e encerrar a pilha.

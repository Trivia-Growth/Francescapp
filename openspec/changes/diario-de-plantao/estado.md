# Estado — Diário da AT (F3)

Worktree isolada a partir de `origin/main` em `16afa6a8`. A sessão Claude anterior foi encerrada pela coordenação. A árvore estava limpa e a guarda local aceitou o ambiente. Documento da Edilaine e análise de lacunas conferidos.

A tarefa 10.1 foi verificada com `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` (1/1, saída 0). O ensaio aplicou a migração no esquema de produção restaurado em banco descartável sem rede. A prova SQL abriu plantões com e sem escala, recusou abertura por familiar e em outro caso, e publicou cinco respostas cifradas sem gerar eventos estruturados. A suíte reaproveita as provas de vínculo revogado, acesso direto e autoria do rascunho. A autorização usa vínculo vigente. A origem da abertura vem do banco e fica desconhecida nos turnos anteriores.

O PR #331 está em draft. A tarefa 10.2 foi verificada por `pnpm run verificar:rapido` (saída 0), Vitest (12 testes em ficha e consolidado) e Playwright (5 provas da ficha, com alvos de 44 px, foco e largura móvel). O atalho do profissional assistencial abre o diário no turno próprio. O rascunho fica cifrado no servidor e a nova narrativa aparece no consolidado em tela da equipe. A integração de respostas textuais à exportação PDF e à audiência familiar segue fora desta fatia.

## Correções da revisão de `76a40e4a`

A AT continua com **Registrar turno** e **Ver registro do turno**, junto do diário. O nome
vem da identidade própria projetada na consulta autorizada do plantão. Para contas sem nome
gerenciado disponível, a ficha usa “Você”. A edição permanece na tela após uma recusa. A recarga atualiza a ficha e o catálogo, inclusive os campos vazios
e nativos. Versão e revisão protegem a gravação e o consumo do rascunho. O turno pai é
consultado novamente antes de encerrar.

A prova SQL `FICHA_PLANTAO_RESPOSTAS_LOCAL_OK` confirmou a projeção do nome pela própria AT,
o conflito de revisão, a recusa de modelo que omite campo nativo vazio, o bloqueio de
recriação após publicação e a confirmação pelo recibo da mesma tentativa.
`FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` passou 1/1 e aplicou as duas migrações
no esquema de produção restaurado localmente. O Vitest passou 48 testes afetados em seis
arquivos. `pnpm run verificar:rapido` e `pnpm exec openspec validate diario-de-plantao --strict
--no-interactive` passaram.

## Prova conectada da F3

`DIARIO_AT_CONECTADO_OK` (saída 0) em Chromium com Auth, PostgREST, Edge Deno, Supavisor e
banco descartável. Em 390 px, a AT escolheu o caso vinculado em Hoje, abriu sem escala e
salvou o registro legado com compartilhamento familiar enquanto a ficha estava desligada.
Ao ligar a ficha na bancada, recuperou o nome, duas pendências e a edição local após 409
de rascunho obsoleto. Publicou com Encaminhamentos vazio e confirmou o próprio recibo
depois de uma perda de resposta simulada no transporte. O banco manteve uma publicação,
quatro respostas de catálogo cifradas e duas pendências. Um PUT tardio recebeu 409.
A passagem foi publicada, a consulta do turno antes de encerrar devolveu a versão atualizada
pela ficha e a consulta histórica mostrou os dois registros após recarregar o turno encerrado.

A conta administrativa vinculada recebeu 403 ao abrir o turno e ao gravar o rascunho. A AT
recebeu 403 ao abrir, publicar ou consultar a ficha pelo caso sem vínculo. A captura de
[390 px](capturas/diario-at-390.png) e a de [1440 px](capturas/diario-at-1440.png) mostram
o rascunho recuperado. As rotas auxiliares de financeiro, avisos e lembretes retornaram
503 ou 404 na fixture.

## Correções da revisão de `75dc52a5`

Rascunho e publicação usam o mesmo limite de 64 KiB de conteúdo serializado e 4.000
caracteres por texto. O limite de cifra ampliado vale somente para o rascunho da ficha.
A recarga compara os campos divergentes sem adotar a revisão remota até a escolha.
O salvamento fica suspenso durante a comparação. A publicação exige os campos ativos e
obrigatórios sob o mesmo lock do modelo. O servidor devolve a recusa da transação como
HTTP 422. Rascunhos incompletos continuam permitidos.

A autora pode consultar o próprio rascunho após encerrar o turno. O histórico usa o papel
gravado e conserva período e indicação de abertura retroativa nas novas versões.
O período histórico pode estar indisponível em versões anteriores à migração. O botão
de resolução continua disponível após o encerramento e respeita a autorização vigente.

A repetição de `DIARIO_AT_CONECTADO_OK` (saída 0) usou Chromium e a pilha descartável com
Auth, PostgREST, Edge Deno e Supavisor. A jornada em 390 px gravou quatro narrativas e duas
pendências acima dos antigos 20 kB e mostrou o aviso ao exceder 64 KiB. Uma publicação
direta sem campos obrigatórios recebeu 422 antes de criar versão. Duas abas do Chromium
gravaram conteúdo divergente. Depois do 409, a comparação mostrou os dois textos e
o rascunho remoto continuou íntegro até a escolha. A publicação
com Encaminhamentos vazio e a confirmação pelo recibo passaram. Depois de corrigir e
encerrar, a AT recuperou o rascunho ainda inédito, abriu a versão 1 com o papel desativado
e resolveu uma pendência. O perfil administrativo vinculado recebeu 403 na resolução e
a AT sem vínculo recebeu 403 na consulta histórica. Largura conferida e capturas atualizadas
em [390 px](capturas/diario-at-390.png) e [1440 px](capturas/diario-at-1440.png).

A suíte SQL verificou diretamente leitura autorizada de uma versão, recusa ao familiar,
recusa de publicação incompleta, rascunho parcial e os controles anteriores de perfil,
vínculo e revogação. Familiar e revogação foram exercitados no banco nesta matriz.
`FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` passou a suíte afetada (1/1) e aplicou as
três migrações da F3 no esquema de produção restaurado localmente. O Vitest passou
67 testes afetados em sete arquivos. A validação OpenSpec e `pnpm run verificar:rapido` passaram.

## Correções da revisão de `5a0ff4b5`

Quando uma aba publica o rascunho, a comparação na outra aba mostra o texto
publicado e o texto local da mesma pendência. Ao manter a edição, a ficha
preserva a pendência original e só envia como nova a que foi alterada. A versão
histórica mostra o estado emocional e o papel gravados mesmo após desativação
no catálogo. Cada nova versão guarda a janela declarada e a exibe ao lado da
abertura registrada pelo servidor. A janela de versões anteriores a esta migração
pode estar indisponível.

A confirmação de uma publicação incerta continua disponível depois de encerrar
o turno e reenvia a mesma chave e o mesmo conteúdo. Se a consulta do catálogo de
papéis falhar, a correção mantém a seleção da ficha ou do rascunho recuperado,
inclusive quando a AT já retirou o papel.

A prova `DIARIO_AT_CONECTADO_OK` passou com Chromium em 390 px, Auth, PostgREST,
Edge Deno e Supavisor em pilha descartável. Duas abas publicaram e corrigiram a
mesma ficha. A comparação apresentou os textos divergentes da pendência, e o banco
guardou uma única pendência nova além das duas originais. Após a interrupção
simulada da resposta, o Chromium recuperou o recibo antes de encerrar. A chamada
HTTP recuperou o mesmo recibo com o turno encerrado. O Vitest verificou que
o botão reenvia os mesmos dados mesmo após a tela receber o turno encerrado.
A correção gravou o papel original apesar do
503 simulado no catálogo. Na versão 1, a AT releu o estado emocional, o papel e os
horários da janela publicada e da abertura pelo servidor. Outro caso recebeu 403
ao consultar o rascunho encerrado e a versão histórica. A captura e a largura
também foram verificadas em 1440 px.

Passaram 69 testes afetados em sete arquivos, `pnpm run verificar:rapido` e
`pnpm exec openspec validate diario-de-plantao --strict --no-interactive`.
`FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` passou 1/1, com provas de perfil,
vínculo e revogação. O ensaio aplicou as três migrações no esquema de produção
restaurado em banco local descartável.

Os dois eixos aprovaram `0e33bf6e` sem bloqueadores. No ajuste final do papel
declarado, o Vitest da ficha passou 14 cenários, incluindo o rascunho com o papel
removido e o catálogo indisponível. A repetição de `DIARIO_AT_CONECTADO_OK`
passou e atualizou as duas capturas.

Para repetir na worktree, com Node e dependências do projeto:

```bash
FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler pnpm run pilha rodar sessao -- bash -euc '
scripts/local/pilha-edge-local.sh migrar
pnpm run -s build:web > "$TMPDIR/diario-build.log" 2>&1
pnpm run -s pilha servir api FFCM_AUTH_ATIVADO=true FFCM_PACIENTES_ATIVADO=true FFCM_DIARIO_ATIVADO=true FFCM_FICHA_PLANTAO_ATIVO=true FFCM_ESTADO_EMOCIONAL_ATIVO=true FFCM_PAPEL_DECLARADO_ATIVO=true FFCM_CAMPO_EXTRA_PLANO_ATIVO=true > "$TMPDIR/diario-servidor.log" 2>&1 &
servidor=$!
trap "kill $servidor 2>/dev/null || true" EXIT
for espera in $(seq 1 30); do
  if curl -fsS "http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA/" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$servidor" 2>/dev/null; then tail -25 "$TMPDIR/diario-servidor.log"; exit 1; fi
  sleep 1
done
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh node --experimental-transform-types scripts/e2e-conectado/diario-at.mjs openspec/changes/diario-de-plantao/capturas
'
```

A bancada usa a pessoa fictícia 2 do lote `sessao` como AT, a pessoa fictícia 1 como
Administradora e encerra o slot descartável ao sair.

## Integração após a validação do solicitante

Lucas validou o Diário no item #40, evento `e1800`, no commit `89588138`. Os dois
eixos independentes, o selo, a ativação e o workflow Qualidade do PR #331 passaram
nesse commit. A integração com `ebbd834e` incorporou o PR #330 e renumerou as
migrações do Diário para `20261216500100`, `20261216500200` e `20261216500300`,
entre a migração do #330 e a reservada pelo PR #329.
O SQL permanece idêntico e a suíte da ficha aponta para os novos nomes. O
PR #322 entrou pela `main` em `e4cae840`, incluindo o teste de data do Diário
com relógio fixo. As duas integrações foram automáticas. O resultado das novas
provas e da CI será registrado no PR para o merge pela
coordenação. Nenhuma operação em produção.

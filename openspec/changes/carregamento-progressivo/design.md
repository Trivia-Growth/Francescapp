## Contexto

Já feitos: sessão e dados em paralelo e cache de 30 s para o não clínico (#189), volta ao app com o guardado de 60 s (#199), prioridade do resumo de Seu dia (#207), agregadora `api` na Edge e uma autenticação por leitura. O que sobrou é a montagem: a sessão espera o pacote, a tela de entrada pisca, e regiões entram sem forma.

## Decisões

1. **Sessão antes do pacote.** `web/abertura.ts` é uma entrada própria do build (plugin `aberturaAntecipada` em `web/vite.config.ts`, porque o Vite junta todos os `<script type="module">` do HTML), sem importações (1,3 kB), com hash e `blocking="render"`. Decide pela aba — modo de acesso, fluxo e, fora do Google, id guardado: as mesmas condições em que `ClienteFFCM` perguntaria — e pede a mesma consulta (`/api/sessao` ou `/api/familiar/sessao`, `x-fluxo`, `credentials: same-origin`, `cache: no-store`, `redirect: error`, `referrerPolicy: no-referrer`). A promessa fica numa propriedade `Symbol.for('ffcm.sessao-antecipada')` não enumerável de `globalThis`.
2. **Adoção única e conferida.** `#enviar` usa a resposta antecipada só para `sessaoAtual`/`sessaoFamiliar`, se caminho, modo atual e fluxo forem os desta consulta e a promessa tiver até 15 s. A primeira tentativa consome o registro, adotando ou não; `limpar()` o descarta. Depois disso, tudo é a validação de sempre: envelope e esquema, id guardado (`#confirmarSessao`), 401/403 limpando a aba.
3. **Forma da casca, sem dado.** Com `data-abertura="sessao"`, a abertura esconde a tela de entrada e a folha `estilos/abertura.css` mostra blocos parados da barra, lateral e primeira dobra. Nenhum texto, nome ou perfil. A casca tira a marca na primeira decisão (`encerrarAbertura` em `restaurarSessao` e `mostrarAcesso`). O lugar da barra e da lateral fica reservado desde a forma, e o rodapé fica abaixo da dobra (`main` com `min-height: 100dvh`) enquanto a tela carrega.
4. **Espera com forma por região.** `EsperaComForma` (indicadores, linhas, lista) no lugar das frases "Carregando…" de Seu dia, Central e resumo; a frase fica num `<output>` só para leitor de tela. Blocos parados no tom `--soft`, espaço reservado desde o primeiro quadro e cor depois de 300 ms, como a espera de `aria-busy`. Nenhuma animação nova (VIS-013 do movimento). A lista de Casos reserva `min(60vh, 520px)` na espera.
5. **Central sem espera de avisos.** A liberação dos recortes por resumo e avisos é requisito só de Seu dia (`priorizar-seu-dia-login`). Na Central, casos em atenção e indicadores são a primeira dobra e saem com a sessão. Cada bloco já tinha erro e repetição próprios.
6. **Pré-carga só de código.** A regra F4 (01/12/2026) vale para os destinos da navegação: Agenda e áreas administrativas descem o módulo no gesto. Nenhuma leitura de dado antes de a tela abrir. Casos já tem `aoIntencaoCarteira`.
7. **Fora desta fatia.** Ficha/Visão (dez leituras de terceiro nível, quase todas abaixo da dobra) e Portal da família (CLS de 0,6 a 1,3, casca familiar com altura variável) seguem em PRs próprios. Nenhuma leitura nova com id presumido (`anteciparAbertura` não muda). Nenhuma mudança de política de cache.

## Ameaças (resumo de `security-threat-model` para esta mudança)

Ativos: a confirmação de sessão (identidade, perfil, capacidades) e o cookie `HttpOnly`, que não muda. Fronteira: navegador → `/api/sessao`; o servidor confere cookie e `x-fluxo` como antes.

| Caminho de abuso | Controle | Evidência |
|---|---|---|
| Resposta antecipada de outra conta (cookie trocado noutra aba) | `#confirmarSessao` compara com o id guardado e limpa a aba; mesma janela de corrida de uma consulta comum em voo | `carregamento-progressivo.test.ts`, "outra conta…" |
| Resposta antecipada reaproveitada depois de nova entrada | Adoção exige o fluxo atual; `limpar()` descarta | "…outro fluxo é descartada" |
| Sessão expirada | 401 passa pelo caminho comum: limpa a aba, volta à entrada, nenhuma leitura de dado | "sessão expirada na abertura…" |
| Retorno do Google forjado ou divergente | A abertura exige um único `fluxo` igual ao da aba e nada pede com `acesso=` | "retorno do Google com fluxo divergente…" |
| Registro global plantado | Chave `Symbol` (não sofre *DOM clobbering*); plantá-lo exige execução de script, que CSP `script-src 'self'` e Trusted Types já restringem, e cada leitura de dado continua autorizada no servidor | revisão |
| Forma revela sessão guardada | A forma não tem dado; a aba já expõe o mesmo modo no `sessionStorage` | revisão |

Hipótese a confirmar com o solicitante: nenhuma nova. A mudança antecipa o mesmo pedido em menos de 1 s e não cria credencial, armazenamento, rota ou leitura com id presumido.

## Medição

Bancada `scripts/prova-celular/carregamento-progressivo.mjs` (Chromium, 390×844, CPU 4×, mediana de 3). Primeira pintura útil = vista da rota com título e sem região ocupada nem frase de espera na primeira dobra. Números no `estado.md`.

## Fatia 2 · Ficha/Visão

- **Bloco sob demanda.** Cada bloco da Visão (`Bloco` em `web/visao-caso.tsx`) só lê quando a sua espera com forma chega a 300 px da vista (`IntersectionObserver`). Os blocos da primeira dobra disparam no primeiro quadro; os de baixo (plano, rede, documentos, tarefas, anamnese, prévia dos relatos, no celular) só quando a pessoa rola. Com dado guardado à vista (volta em até 60 s), a releitura segue imediata; sem `IntersectionObserver`, tudo lê na montagem, como antes. Cada bloco continua com consulta, cancelamento, erro e repetição próprios, e a recusa de acesso continua derrubando a Visão inteira.
- **Documentos lê na abertura** (`imediato`): a recusa dele tira a aba Documentos da Ficha (`aoRecusarFonte` → `negarSecaoDaFicha`), e esse efeito não pode depender de a pessoa rolar.
- **Efeito de segurança e privacidade:** menos leituras clínicas registradas para um caso aberto só de passagem; nenhuma leitura nova, e só a margem de 300 px lê à frente da vista. A recusa de qualquer bloco que leu continua tratada como antes; a revogação do vínculo segue detectada na abertura pelos blocos da primeira dobra (etapa, andamento, pendências, linha do tempo).
- **Limite aceito:** um salto longo de rolagem (tecla End, link) deixa os blocos do meio em espera até a pessoa voltar a eles; nada se perde.
- **Fora desta fatia:** o terceiro nível da Visão ainda espera a primeira página da carteira (`abrirFichaPelaRota` procura o caso nela). Trocar por uma leitura do próprio caso muda o contrato de abertura e fica para proposta própria.

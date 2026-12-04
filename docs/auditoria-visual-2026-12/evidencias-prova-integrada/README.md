# Redesign · prova integrada 4.3

Base de produto `4ce221f2` com o ajuste do rodapé de `5d7598e4`. Os recortes adicionais usam `a98ff80d`, que estende o recuo até a fronteira de 1023 px. A matriz usa o bundle de produção servido em loopback, Chromium, relógio fixo para imagens e API fictícia. A Carteira rica foi habilitada no build e respondeu pelo contrato novo. O recorte de compatibilidade foi conferido na primeira rodada. A prova conectada é registrada separadamente abaixo.

## Referências e matriz

As pranchas lado a lado preservam a primeira dobra nas larguras medidas. A matriz usa o recorte da primeira dobra para inspeção comparável. As referências mantêm aspecto e escala relativa. Os mosaicos representam diferentes dispositivos dentro de uma imagem, sem equivalência nominal de pixels CSS. R2 e R3 são a mesma imagem pelo SHA-256. [Gabarito e originais](../gabarito-visual.html)

| Superfície | 320 | 390 | 768 | 1024 | 1440 | Comparativos |
|---|---|---|---|---|---|---|
| Central | [320](matriz/central-320.webp) | [390](matriz/central-390.webp) | [768](matriz/central-768.webp) | [1024](matriz/central-1024.webp) | [1440](matriz/central-1440.webp) | [R9 × Home](comparativos/central-390.webp) · [R8 × Home](comparativos/central-1440.webp) |
| Carteira | [320](matriz/carteira-320.webp) | [390](matriz/carteira-390.webp) | [768](matriz/carteira-768.webp) | [1024](matriz/carteira-1024.webp) | [1440](matriz/carteira-1440.webp) | [R9 × Carteira](comparativos/carteira-390.webp) · [R4 × Carteira](comparativos/carteira-1440.webp) |
| Ficha | [320](matriz/ficha-320.webp) | [390](matriz/ficha-390.webp) | [768](matriz/ficha-768.webp) | [1024](matriz/ficha-1024.webp) | [1440](matriz/ficha-1440.webp) | [R13 × Ficha](comparativos/ficha-390.webp) · [R5 × Ficha](comparativos/ficha-1440.webp) |
| Meu acompanhamento | [320](matriz/familia-320.webp) | [390](matriz/familia-390.webp) | [768](matriz/familia-768.webp) | [1024](matriz/familia-1024.webp) | [1440](matriz/familia-1440.webp) | [R6 × Familiar](comparativos/familia-390.webp) · [R7 × Familiar](comparativos/familia-1440.webp) |
| Meu turno | [320](matriz/turno-320.webp) | [390](matriz/turno-390.webp) | [768](matriz/turno-768.webp) | [1024](matriz/turno-1024.webp) | [1440](matriz/turno-1440.webp) | [R13 × Turno](comparativos/turno-390.webp) · [R11 × Turno](comparativos/turno-1440.webp) |
| Configuração | [320](matriz/configuracao-320.webp) | [390](matriz/configuracao-390.webp) | [768](matriz/configuracao-768.webp) | [1024](matriz/configuracao-1024.webp) | [1440](matriz/configuracao-1440.webp) | [R11 × Configuração](comparativos/configuracao-390.webp) · [R4 × Configuração](comparativos/configuracao-1440.webp) |
| Equipe | [320](matriz/equipe-320.webp) | [390](matriz/equipe-390.webp) | [768](matriz/equipe-768.webp) | [1024](matriz/equipe-1024.webp) | [1440](matriz/equipe-1440.webp) | [R11 × Equipe](comparativos/equipe-390.webp) · [R4 × Equipe](comparativos/equipe-1440.webp) |

[Central institucional R2/R3 × build](comparativos/central-institucional-1440.webp) · [R10 × Turno](comparativos/turno-r10-390.webp) · [R12 × Meu acompanhamento](comparativos/familia-r12-1440.webp)

### Pendências para aceite visual

| Composição | O que se vê no build e origem | Correção proposta ao dono |
|---|---|---|
| Casca · R4/R8/R9/R13 | Lateral oliva, marca oficial em traço branco, busca antes da área de trabalho no desktop e busca por ícone no celular. Seleção dourada na lateral e preenchimento quente na barra compacta. O ornamento e a assinatura diferem da marca fictícia dos mosaicos. A lateral é mais densa porque expõe os destinos autorizados da implementação. | Rever densidade e ordem em conjunto com o material final de identidade. Conservar os destinos e a distinção da seleção. |
| Central · R8/R9 | A poltrona aprovada substitui a imagem jurídica. O banner é quente, com título em Cormorant e leitura em DM Sans. A saudação usa “Que bom ver você!”. Ações condicionadas ao papel, indicadores operacionais e três colunas no desktop. Em R8, os quatro atalhos antecedem duas colunas de trabalho, com agenda à esquerda e destaques embaixo. A posição de Agenda e a presença de ações diferem por audiência. | Aprovar a hierarquia por papel ou reposicionar agenda/casos e destaques. Ligar nome exibível a fonte autorizada antes de personalizar. |
| Central clínica · R2/R3 | O build só oferece Seu dia para a equipe. Ele usa dados operacionais de carteira, fila e agenda; o cenário paulista aparece na Carteira. A faixa institucional explicativa, a galeria de equipe e as etapas ilustradas de R2/R3 carecem de composição própria e fonte confirmada. | Decidir no backlog se o acolhimento institucional usa Como funciona ou pede direção própria, com conteúdo editorial e projeções confirmadas. |
| Carteira · R4/R9/R13 | Modo rico em 1440 usa tabela e coluna de apoio com fontes disponíveis. O profissional não recebe distribuição administrativa; o modo compatível usa registros compactos. A versão móvel rotula etapa, ação, último registro e revisão. O bloco de filtros ocupa uma faixa própria; a imagem paulista do desktop some no primeiro quadro estreito. Há maior densidade de informações que nos recortes móveis de R9. As iniciais são a alternativa para fotos da coleção. | Validar a prioridade das colunas e dos campos móveis com casos que tenham fontes completas. Conservar a precedência de zeros confirmados, ausência e indisponibilidade; ampliar avatares só após autorizar a fonte. |
| Ficha · R5/R9/R13 | Foto, nome e ações no cabeçalho. A Visão prioriza Pendências, etapa e andamento; Linha do tempo e Plano ficam abaixo. Em R5 a linha do tempo domina a primeira coluna e a rede, os próximos passos e documentos ocupam a segunda. O retrato e o relato dependem de publicação/vínculo; fotos e especialidades da rede seguem sem fonte aprovada. A 390, Alterar etapa fica parcialmente atrás da barra na primeira dobra e a rolagem dá acesso ao controle. | Rever a distribuição de colunas com eventos reais da fonte e revisar quanta altura o índice compacto consome. Validar se a decisão urgente deve preceder a linha do tempo no mobile e no desktop. |
| Familiar · R6/R7/R10/R12 | Acolhimento oliva, identidade, atalhos e último turno compartilhado aparecem com as fontes publicadas. A imagem usa ramo decorativo e retrato fictício, em lugar das mãos de R12. Compromissos e último turno se empilham em 390 e mensagens descem quando há conteúdo. Atualizações e Plano aparecem após os blocos principais. Mensagens depende de recado/retorno e Falar com a equipe abre o fluxo publicado do produto. | Ajustar a densidade das linhas para manter mais contexto da comunicação na dobra. Uma lista de profissionais com foto/especialidade ou conversa bidirecional exige decisão de publicação e audiência. |
| Profissional · R9/R10/R11/R13 | O caso confirmado e seu índice consomem o início. Meu turno aberto mantém horário, estado e ações separadas; o formulário de registro fica a um toque e o opt-in é deliberado. A 390, Passagem e encerramento cruza a barra no quadro inicial. R10 prioriza um comando único e R11/R13 mostram o editor como tela principal. | Aprovar a abertura diretamente no registro quando houver turno elegível ou reduzir a altura do contexto, mantendo o estado, a localização opcional e a confirmação de audiência. |
| Equipe e Configuração · módulos R4/R11 | Equipe mantém tabela, bordas finas entre entradas e lista rotulada no mobile. Configuração mantém grupos de ajustes com fonte e ação local. O índice vira seletor quando a largura útil diminui. O painel tem maior quantidade de rótulos operacionais que os módulos da referência, porque conta, concessão, versão e impacto precisam ficar distinguíveis. | Conferir densidade com a operação, alinhar paginação e síntese de estados onde a fonte for completa. Manter erro e confirmação junto ao ajuste e separar perfil, vínculo e audiência. |

A comparação usa a paleta marfim quente, oliva, seleção dourada e bordas claras da direção aprovada. As sombras dos cartões são suaves e a hierarquia editorial é consistente. Os PNGs originais contêm fotografia, ilustração e gradientes, portanto a avaliação de cor usa superfícies equivalentes. Não houve mudança de tokens nesta fatia. O rodapé móvel ganhou recuo alinhado à casca. [Antes e depois a 390 px](comparativos/rodape-390.webp)

### Fontes e estados

- **Institucional:** assinatura oficial e fotografia da poltrona local. A identidade da organização nos gabaritos e os retratos ilustrativos não são fontes do sistema.
- **Operacional:** carteira autorizada, indicadores, sinal, etapa, objetivo, pendência, agenda, registros e documentos. Ausência confirmada, dado indisponível e erro recuperável mantêm estados distintos. A Carteira rica mostra a fonte de cada campo e a prova inclui caso sem etapa e campos indisponíveis.
- **Publicados:** retrato da equipe e, para a família, foto, etiquetas, compromissos e último turno. Projeções internas de relatos e autores permanecem de audiência interna. Quando não há imagem, a identidade continua por iniciais. [Ficha sem foto](matriz/ficha-fallback-390.webp) · [Familiar sem foto](matriz/familia-fallback-390.webp)
- **Simulados:** nomes e conteúdo, data, equipe, fluxo de escrita na matriz e integração Google/agenda. O mock testa comportamento de tela. Consulte abaixo os caminhos repetidos com Auth, Edge e banco locais.

## Acessibilidade

### Método

A matriz registra largura do documento, fonte carregada, imagem decodificada, seleção e posição da ação. Em 390 e 1440 px, roda axe nas regras WCAG 2.0/2.1 A/AA e percorre até 18 Tabs com indicador computado e sondagem de oclusão. O teste usa CSS zoom de 200% como simulação do conteúdo ampliado, sem converter o emulador em zoom nativo do navegador. O cenário de nomes longos usa a mesma pessoa fictícia nos dois recortes. O Chromium usa modo de redução de movimento e informa quantas animações continuam rodando após a tela estabilizar.

### Evidência

[Medições por tela](medidas.json) · [Axe, foco, texto longo e zoom](acessibilidade.json) · [Ficha com nome longo](matriz/ficha-texto-longo-390.webp) · [Portal com nome longo](matriz/familia-texto-longo-390.webp)

As 35 combinações e as seis variantes de texto longo mantiveram a largura do documento no viewport. No modo de redução de movimento, não havia animação em execução após a estabilização da tela. Cormorant Garamond e DM Sans carregaram e todas as imagens inspecionadas decodificaram. Axe registrou zero violações em 14 recortes. A sonda encontrou quatro campos sem contorno próprio em desktop. O campo de busca usa a regra de contorno no invólucro com `:focus-within` em `casca.css`.

A barra fixa fica a y=773 de 844 px no recorte móvel de 390. Em foco por teclado, a cobertura foi avaliada em mais de um ponto vertical do alvo. O acionamento por Enter e Escape é coberto pelos roteiros de publicação familiar e de índice administrativo. Com insets simulados de 24 px no topo e 34 px na base pelo Chromium DevTools Protocol, a barra subiu a y=739 na Central e no Portal e o documento continuou com 390 px. Recorte físico e barra do sistema dependem de aparelho.

- **200%:** a simulação CSS em 1440 preserva a largura. Em 390, 200% equivale a tentar compor dentro de 195 px CSS, abaixo da largura mínima de 320 px. Registrou transbordamento equivalente a 640 px renderizados. Em aparelho, verificar zoom nativo, gesto e foco no recorte aumentado.
- **Contraste:** axe pode deixar inconclusivos texto sobre imagem e alvos compostos. Pelos tokens em área de cor sólida, marfim sobre oliva mede 13,81:1, dourado sobre oliva 5,26:1, texto secundário sobre marfim 5,57:1, contorno de campo 3,58:1 e foco 6,80:1. O contraste local na área fotográfica da Central, no ramo do Portal e nas abas recortadas pela rolagem continua para conferência manual nos diferentes estados.
- **Sem prova em aparelho e tecnologia assistiva:** Chromium headless confirma geometria e DOM. Rotação física, área segura não nula, VoiceOver/TalkBack, gestos e leitura por voz dependem de sessão com aparelho disponível.

## Percursos e limites de aceite

| Função | Primeira ação e percurso esperado | Negativa e recuperação |
|---|---|---|
| Administrador | Equipe → distinguir conta, convite e revogação → abrir convite; Configuração → alterar ajuste com versão vigente. | Link de administração negado para profissional sem capacidade. Uma atualização de catálogo pode ser repetida sem confundir versão e valor. |
| Case Manager | Seu dia → motivo em Pendências → Visão → etapa/andamento e prazo → voltar para conferência. | Vínculo com outro caso ausente ou revogado remove a Ficha; Diário e Plano preservam a audiência de cada fonte. |
| Profissional | Carteira → pessoa → Meu turno → abrir/retomar, registrar e decidir compartilhamento. | Retomar após falha localizada preserva rascunho. Registros privados e publicados são diferentes. |
| Familiar/cuidador | Meu acompanhamento → Relatar no Diário → revisar e enviar → voltar → Documento. | Retirar vínculo desmonta o caso e impede consulta pelo endereço. Documento sem audiência segue indisponível. |

SC-001, SC-002 e SC-010 continuam pendências de aceite do piloto. Os cliques e tempos automáticos não equivalem à compreensão de participantes, à avaliação de dez casos por Edilaine ou a dez exercícios com documentos de diferentes versões. As próximas sessões observadas devem guardar primeiro toque, tempo, conclusão, desvios, ajuda e compreensão por grupo, com o mesmo gabarito fictício. [Critérios e métodos](../../projeto/contexto-negocio.md#measurable-outcomes)

Google real, origem OAuth homologada, Drive institucional, agenda global compartilhada, credenciais reais e publicação estão fora desta prova local. A transcrição, a entrega de mensagens externas e o comportamento do aparelho permanecem sem evidência nesta fatia. [Limites e prova 4.2 de Agenda/Financeiro](../evidencias-agenda-financeiro/README.md)

## Latência local do percurso

Trinta aberturas frias no mesmo build. Um contexto por superfície, largura e atraso. Tempos em ms no relógio nativo do Chromium, sem o relógio fixo das imagens. O quadro mede a primeira moldura observada pelo Playwright e a ação mede um alvo visível e habilitado. A coleta inclui o agendamento da observação. A coluna de deslocamento nos dados brutos soma layout shifts sem entrada recente. A soma pode divergir do CLS de campo. [Rede por rota e medições brutas](latencia.json)

Cada célula traz moldura / ação. O atraso foi aplicado a cada resposta HTTP simulada.

| Rota | 390 · 0 ms | 390 · 300 ms | 390 · 1.200 ms | 1440 · 0 ms | 1440 · 300 ms | 1440 · 1.200 ms |
|---|---:|---:|---:|---:|---:|---:|
| Seu dia | 355 / 417 | 1.053 / 1.398 | 1.551 / 4.436 | 339 / 409 | 1.044 / 1.285 | 1.545 / 4.448 |
| Carteira rica | 373 / 500 | 1.034 / 1.044 | 1.542 / 2.883 | 360 / 471 | 1.052 / 1.063 | 1.560 / 2.922 |
| Meu acompanhamento | 379 / 397 | 1.057 / 1.070 | 3.070 / 3.082 | 433 / 462 | 1.056 / 1.070 | 3.087 / 3.100 |
| Meu turno | 376 / 474 | 1.044 / 1.893 | 3.112 / 5.506 | 390 / 492 | 1.050 / 1.923 | 3.096 / 5.500 |
| Equipe | 386 / 399 | 1.062 / 1.079 | 1.578 / 1.590 | 381 / 396 | 1.063 / 1.080 | 1.552 / 1.567 |

- Primeira pintura entre 104 e 136 ms. Resposta da sessão sem atraso entre 250 e 285 ms. A moldura cruzou 400 ms em 21/30 aberturas, incluindo a Família ampla sem atraso simulado. A leitura de sessão condiciona a moldura de trabalho. Em Turno e Familiar, confirmar também as dependências que vêm em série antes de separar tempo de rede e montagem.
- A primeira linha da Carteira rica inicia perto de y=314 na amostra móvel, dentro de 330 px. Da resposta da lista à observação da ação se passaram 118–172 ms, acima da meta de 100 ms nas seis amostras. O clique até observar a Ficha visível variou entre 81 e 113 ms, incluindo a espera do Playwright. O feedback instantâneo ao clique precisa de uma sonda própria de pintura.
- O deslocamento acumulado atingiu 1,144 em Seu dia a 390/1.200 ms e 0,878 no Familiar a 1440. Revisar as alturas reservadas para a confirmação de sessão e o conteúdo que chega em ondas, mantendo as regiões independentes.
- Pedidos por abertura, excluindo arquivos estáticos: 8 em Seu dia, 7 na Carteira rica, 6 no Familiar, 8 em Meu turno e 5 em Equipe. Agenda foi consumida em Seu dia e na Carteira; o roteiro 4.2 separa as rotas que fazem ou não fazem essa leitura.

## Reprodução local

Da raiz do worktree, use Node 22.23.5 e o Chromium instalado pelo Playwright. Use diretório novo para cada execução da matriz. Obtenha as imagens PNG pelo roteiro. Preserve a primeira dobra (390 × 844 ou 1440 × 900, e os demais tamanhos nas mesmas faixas de altura) ao exportar para WebP e mantenha o original proporcional nas pranchas.

```sh
mkdir -p tmp
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh sh -c '
  VITE_FFCM_LISTA_CASOS_RICA=true pnpm run build:web &&
  node --experimental-transform-types scripts/prova-celular/redesign-integrado.mjs web/dist tmp/prova-4.3 &&
  node --experimental-transform-types scripts/prova-celular/redesign-integrado.mjs web/dist tmp/complemento-4.3 complemento
'
FFCM_PROVAR_EQUIPE_REDESIGN=1 FFCM_PROVAR_FICHA_EQUIPE=1 FFCM_REPETIR_PROVA_TURNO=0 \
  scripts/local/com-trava.sh testes sh -c '
  scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh \
    scripts/prova-celular/acompanhamento-familia-conectado.sh HEAD
'
```

Para Agenda/Financeiro, o roteiro 4.2 deve receber um build no modo compatível (`VITE_FFCM_LISTA_CASOS_RICA` ausente). Ele mede o GET legado. Na matriz integrada, a Carteira rica usa POST de consulta de lista, com fixtures tipadas desse contrato.

## Revisão independente

Dois revisores Sol analisaram `4ce221f2...5d7598e4`. Em padrões, pediram distinguir visibilidade amostrada de pintura, considerar o foco no invólucro, confirmar a fronteira responsiva e evitar misturar saídas de rodadas. Em especificação, pediram prova do Plano, teste de paisagem e zoom, aprofundar os percursos, consideraram pendente a equivalência de Central clínica e confirmaram que o piloto exige sessões reais. Os complementos do PR confrontam esses pontos. A estrutura institucional de R2/R3 segue decisão de produto, com registro de fonte e escopo em aberto.

## Resultados conectados e complementos

- **Auth, Edge, PostgREST e PostgreSQL locais.** A rodada conectada abriu a Ficha para Administrador, Profissional e Case Manager em Chromium. Administrador e Case Manager vinculado tinham ação de etapa. Profissional lia sem a ação. A consulta direta a outro caso devolveu 403 para Case Manager. A mesma rodada confirmou Portal em Chromium nas modalidades gerenciada a 1440 px e dedicada a 390 px, com último turno publicado, compromissos, retrato e mensagens. As leituras internas de R5 confirmaram outro caso e Família recusados, autoria, ausência de marca de consulta e ambas as leituras negadas na mesma sessão após revogação. O roteiro confirmou também o recorte de alçada, retirada de publicação e vínculo/sessão revogados. A pilha foi parada.
- **Causa do primeiro bloqueio conectado.** `/api/sessao` já é encaminhada à Edge agregadora `api`. A bancada servia só `pacientes` e `auth` e o mapeamento local usava a expressão anterior do proxy. O ajuste sobe os três runtimes locais, usa o nome publicado na tabela de roteamento e aplica a migration de consulta de sessão já existente. O ajuste se limita à bancada local.
- **Teclado, identidade e recuperação.** Dos 58 cenários focais de Chromium, 55 passaram inicialmente e dois opcionais ficaram desabilitados. O caso de retry do feed esperava o botão enquanto podia reter a primeira resposta, em vez da segunda. A espera pelo erro inicial foi adiantada e o cenário passou isoladamente. As provas incluem rascunho, publicação e documento familiar, retorno com troca de conta, expiração e revogação, ação de registro do turno com 503 e reenvio da mesma intenção e índice administrativo em cinco larguras.
- **Plano e posicionamento.** Descrição do primeiro objetivo em y=709 e estado em y=745 na aba Plano, ambos totalmente antes da barra em y=773. O recorte de paisagem 844 × 390 manteve a largura nas sete superfícies. Com CSS zoom 200%, cada alvo medido ficou acionável após rolagem, embora a ação do Portal ainda cruze a área da barra no enquadramento. O rodapé mediu 16 px de recuo dos dois lados em 390, 768 e 1023. O breakpoint de desktop está em 1024. [Plano a 390](matriz/plano-390.webp) · [Medições de Plano, paisagem e rodapé](complementos.json)
- **Editor do turno no bundle.** A prova focal confirmou o seletor de atividade, descrição, teclado, caso e estado em contexto, opt-in inicialmente desligado e repetição do mesmo comando. Em 390 px o botão Salvar termina acima da barra fixa quando focado. [390 px](matriz/turno-editor-390.webp) · [1440 px](matriz/turno-editor-1440.webp) · [Medida do alvo](turno-editor.json)

A matriz e a latência usam Chromium 159.0.8154.6 com Playwright 1.65.1 e Node 22.23.5. O recorte inicial contém uma abertura por combinação. As faixas de latência e deslocamento desta rodada descrevem a VM e a fixture. Três repetições frias/quentes, bytes por categoria no build comparativo, espera específica e feedback pela próxima pintura continuam necessários para afirmar ganho de desempenho pelo método completo. A reprodução atual inclui os tempos e bytes disponíveis na Resource Timing API. [Método da mudança](../../../openspec/changes/redesign-experiencia-francescato/consumo-e-desempenho.md#prova-comparável)

O roteiro do Detalhe no bundle completou 390 e 1440 px. A Visão ficou acionável com sondagem retida. A volta recuperou o foco e o histórico abriu destinos nativos. [Rede e prova do Detalhe](rede-detalhe.json) O roteiro compatível de Agenda/Financeiro passou nas duas larguras e registrou 26 etapas de rede, incluindo consultas independentes, espera/falha auxiliar com recuperação, retirada de edição de Agenda sem retirar consulta e revogação financeira sem perder acesso à Ficha. [Rede Agenda/Financeiro](rede-agenda-financeiro.json)

`pnpm run verificar:ativacao` terminou com código 0 sob a guarda e a trava locais. Passaram 255 cenários Chromium e 2.760 Vitest distribuídos entre contratos, cadastro, funções, proxy e web. As 14 capturas Chromium opcionais estavam desativadas. Os 31 testes Vitest dependentes de banco que a ativação pula são contabilizados separadamente da prova conectada e do runner local de banco.

O runner de banco com `FFCM_BANCO_SEM_PULO=1` aprovou as 10 suítes focais (78 s), seguido pela restauração descartável do esquema versionado de produção e aplicação de 21 arquivos de migrations/provas. A seleção foi sessão por pedido, Etapas e Andamento, turno atual, acompanhamento familiar, Ficha R5, Configuração, autorização e privilégios da Agenda, grant financeiro e aprovação financeira por vínculo. Os casos positivos e negativos incluem leitura/edição conforme papel, outro caso e revogação. O primeiro ensaio com `TMPDIR` no worktree não conseguiu criar os clusters no mount somente leitura do contêiner. A repetição usou o `/tmp` do runner.

A rodada ampla de banco executou 157 suítes em 274 s. Passaram 154 na primeira execução, uma apresentou a falha conhecida da cadeia sem superusuário e duas disputaram o contêiner fixo do ensaio do esquema. As duas passaram em série com `FFCM_BANCO_SEM_PULO=1` e a restauração do esquema também passou. O runner deixou três suítes que exigem pilha/Deno fora da rodada ampla: duas de conexão Supavisor e uma de Regras de atendimento. A prova conectada desta fatia já exerceu o pooler e o roteamento, sem executar esses três roteiros específicos.

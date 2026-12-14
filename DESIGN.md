---
name: FFCMApp
description: Coordenação serena do cuidado com tipografia editorial, superfícies quentes e navegação em oliva.
colors:
  # Valores resolvidos de fundamentos.css, styles.css e tema.css.
  fundo: "#faf7f2"
  superficie: "#fdfbf7"
  superficie-secundaria: "#f5f0e7"
  superficie-tonal: "#eee7db"
  texto: "#25271f"
  texto-secundario: "#68665d"
  acao: "#252d1c"
  acao-hover: "#454d32"
  acao-pressionada: "#343d28"
  hoje: "#ebeddf"
  marca: "#829053"
  ouro-fosco: "#b49a61"
  dourado-selecao: "#7d6634"
  divisor: "#e7e1d7"
  contorno: "#928674"
  rotulo: "#4b4a42"
  foco: "#6e5525"
  erro: "#903a30"
  fundo-erro: "#f6ece9"
  perigo-hover: "#763027"
  perigo-pressionada: "#5c241d"
  aviso: "#5c431a"
  fundo-aviso: "#fdf6e7"
  fundo-desabilitado: "#f5f0e7"
  sobreposicao: "#25271f66"
  areia-superficie: "#f1e7d6"
  areia-texto: "#5a4e3b"
typography:
  pagina:
    fontFamily: '"Cormorant Garamond", Georgia, serif'
    fontSize: "1.75rem"
    fontSizeDesktop: "2rem"
    fontWeight: 500
    lineHeight: "2.125rem"
    lineHeightDesktop: "2.375rem"
    letterSpacing: "-0.01em"
  secao:
    fontFamily: '"Cormorant Garamond", Georgia, serif'
    fontSize: "1.375rem"
    fontWeight: 500
    lineHeight: "1.75rem"
  item:
    fontFamily: '"DM Sans", Arial, sans-serif'
    fontSize: "1rem"
    fontSizeDesktop: "0.9375rem"
    fontWeight: 500
    lineHeight: "1.5rem"
    lineHeightDesktop: "1.375rem"
  corpo:
    fontFamily: '"DM Sans", Arial, sans-serif'
    fontSize: "1rem"
    fontSizeDesktop: "0.9375rem"
    fontWeight: 400
    lineHeight: "1.5rem"
    lineHeightDesktop: "1.4375rem"
  controle:
    fontFamily: '"DM Sans", Arial, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  rotulo:
    fontFamily: '"DM Sans", Arial, sans-serif'
    fontSize: "0.875rem"
    fontSizeDesktop: "0.84375rem"
    fontWeight: 500
    lineHeight: "1.25rem"
    lineHeightDesktop: "1.1875rem"
  meta:
    fontFamily: '"DM Sans", Arial, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.1875rem"
  sobrescrito:
    fontFamily: '"DM Sans", Arial, sans-serif'
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: "1rem"
    letterSpacing: "0.1em"
rounded:
  pilula: "999px"
  botao: "8px"
  controle: "8px"
  superficie: "12px"
  dialogo: "16px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
  "8": "72px"
controls:
  alvo-toque: "44px"
navigation:
  lateral: "236px"
  trilho: "80px"
  barra-desktop: "68px"
  barra-movel: "64px"
icons:
  base: "16px"
  navegacao: "20px"
shadows:
  cartao: "0 1px 2px rgb(45 39 25 / 4%)"
  menu: "0 12px 28px rgb(45 39 25 / 16%)"
  dialogo: "0 12px 32px rgb(45 39 25 / 14%)"
motion:
  estado: "160ms"
  troca: "180ms"
  contexto: "240ms"
  entrada: "cubic-bezier(0.2, 0, 0, 1)"
  saida: "cubic-bezier(0.4, 0, 1, 1)"
components:
  botao-principal:
    backgroundColor: "{colors.acao}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.botao}"
    padding: "10px 16px"
    minHeight: "{controls.alvo-toque}"
  botao-principal-hover:
    backgroundColor: "{colors.acao-hover}"
  botao-secundario:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.acao}"
    borderColor: "{colors.contorno}"
    rounded: "{rounded.botao}"
    minHeight: "{controls.alvo-toque}"
  botao-discreto:
    backgroundColor: transparent
    textColor: "{colors.acao}"
    rounded: "{rounded.botao}"
    minHeight: "{controls.alvo-toque}"
  campo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    borderColor: "{colors.contorno}"
    rounded: "{rounded.controle}"
    minHeight: "{controls.alvo-toque}"
  area-de-texto:
    backgroundColor: "{colors.superficie}"
    borderColor: "{colors.contorno}"
    rounded: "{rounded.controle}"
    minHeight: "120px"
  superficie:
    backgroundColor: "{colors.superficie}"
    borderColor: "{colors.divisor}"
    rounded: "{rounded.superficie}"
  painel-home-casos:
    backgroundColor: "{colors.superficie}"
    borderColor: "{colors.divisor}"
    rounded: "{rounded.dialogo}"
    shadow: "{shadows.cartao}"
  lateral-destino-atual:
    backgroundColor: "{colors.dourado-selecao}"
    textColor: "{colors.superficie}"
  marca-estado:
    backgroundColor: "{colors.hoje}"
    textColor: "{colors.acao}"
    rounded: "{rounded.pilula}"
  aba-selecionada:
    backgroundColor: transparent
    textColor: "{colors.acao}"
    borderBottom: "3px solid {colors.marca}"
---

# Design System do FFCMApp

## Direção visual

A Francescato acompanha famílias durante o tratamento de saúde mental. A revisão aprovada em
02/12/2026 adota o luxo discreto como direção visual. Fundo quente e luminoso, serifa
editorial, navegação oliva e acentos em ouro fosco dão continuidade às referências dos
portais. Alinhamento, espaço e divisores discretos organizam o trabalho. A composição das
telas segue o gabarito aprovado e a tarefa correspondente. [Direção da fatia](openspec/changes/redesign-experiencia-francescato/design.md#gramática-visual-e-comportamento-responsivo) · [Gabarito visual](docs/auditoria-visual-2026-12/gabarito-visual.html)

Os valores acima descrevem os papéis do CSS da fatia. A entrada e a área autenticada carregam
`tema.css`, que importa `fundamentos.css` e `styles.css` na camada `legado`, aplica a casca
em `components` e gera as utilitárias do Tailwind. A folha de Home e Casos tem regras
próprias fora dessas camadas. Convite e consulta públicos carregam `tela.css` e os mesmos
fundamentos, com componentes próprios. [Tema do aplicativo](web/estilos/tema.css) · [Fundamentos](web/public/convite-familiar/fundamentos.css) · [Páginas públicas](web/public/convite-familiar/tela.css)

## Cor

Use `--wash` no fundo, `--white` no papel e `--soft` nas superfícies secundárias. Use
`--line` para divisores e `--field-line` para a borda de campos. Oliva profundo com texto
marfim identifica a navegação e as ações principais. O tom `--primary` serve também a links
e rótulos de ação. Reserve o oliva institucional claro `--brand-olive` a áreas, filetes e
marcações. Na lateral e na barra móvel da família, o destino selecionado usa dourado
escuro com rótulo e ícone marfim. O ouro fosco aparece em detalhes e ícones sobre oliva.

A confirmação reutiliza o oliva da ação e seu fundo suave. Use texto e um sinal além da cor
para comunicar estado. Erro usa o tijolo `#903a30`, unificado em 25/11/2026.
`alerta` e `perigo` reutilizam o mesmo papel. Aviso usa texto escuro sobre fundo quente.
Areia serve às marcações de contexto.

Declare as cores como tokens e verifique o contraste sobre o fundo de uso, incluindo
seleção, foco e interação. O contrato automatizado cobre pares declarados, medidas e
presença de regras de foco e movimento reduzido. A comparação no navegador e o registro de
validação da fatia são acompanhados no OpenSpec. [Contrato visual](web/contrato-visual.test.ts) · [Estado da fatia](openspec/changes/redesign-experiencia-francescato/estado.md)

O contorno decorativo do botão secundário usa `--color-sistema-contorno-secundario`
(`#cfc6b6`). É uma exceção de contraste de contorno inferior a 3:1 aprovada para esta
variante. O texto identifica a ação e tem contraste de pelo menos 4,5:1 no papel e nas
superfícies de interação. Hover muda fundo e sublinha o texto. O foco tem anel visível.

## Tipografia

Cormorant Garamond, com Georgia de reserva, é usada na saudação e em títulos editoriais.
DM Sans, com Arial de reserva, é usada em valores operacionais, nomes em listas, estados,
rótulos e comandos. As duas famílias são servidas localmente em WOFF2 latino, com pesos
variáveis de 400 a 700 e `font-display: swap`.

A escala tem oito degraus. Use página, seção, item, corpo, controle, rótulo, meta e
sobrescrito, em ordem decrescente. O sobrescrito usa 11/16 px para grupos em
maiúsculas espaçadas, 12/16 px para cabeçalhos de tabela e 12/18 px para selos.
Na base de 16 px, a partir de 1024 px o título editorial de página tem 32 px e o
corpo tem 15 px. Em tela estreita, são 28 e 16 px. Campos de digitação no toque
mantêm 16 px para evitar zoom automático no foco.

Use peso 400 para leitura e apoio e 500 para títulos, rótulos, ações e seleção.
A escala reserva 600 ao contador de avisos, título de erro bloqueante e total financeiro.
Durante a adoção pelos componentes, as utilitárias legadas de peso alto renderizam em 600.
Títulos com foco programático anunciam a página sem anel. Controles interativos
mantêm anel visível na navegação por teclado.

Componentes e telas adotam a escala conforme o recorte da mudança. [Decisão do refinamento](openspec/changes/refinamento-visual-delicadeza/design.md)

## Espaçamento e navegação

A escala de espaçamento parte de 4, 8, 12, 16, 24, 32 e 48 px, com 72 px disponível para
intervalos maiores. A casca usa recuo de trabalho de 24–32 px no desktop e 16 px no
celular. A barra superior tem altura mínima de 68 px no desktop e 64 px no celular.

No desktop, a lateral de 236 px recolhe a um trilho de 80 px. O trilho apresenta o rótulo
em foco ou ao passar o ponteiro. A preferência persiste em `localStorage`, e o controle
mantém o foco ao recolher e expandir. Abaixo de 1024 px, a barra inferior dá acesso aos
destinos principais da audiência. **Mais** abre a gaveta, com fechamento por Esc e retorno
de foco. A barra inferior usa rótulos de 12 px, em peso 400 nos destinos comuns e 500 no
destino atual, com fundo e sublinhado. [Casca](web/estilos/casca.css) · [Navegação](web/navegacao-casca.tsx)

A lateral usa itens de 40 px e o índice interno de Administração, de 34 px, somente em
telas a partir de 64 rem com ponteiro fino. Em tela estreita ou com ponteiro grosseiro,
os itens têm pelo menos 44 px. O destino atual combina fundo, filete de 2 px e peso 500.
As migalhas usam separador decorativo `›`. Os títulos de página são em Cormorant 500
sem filete. Equipe e Acessos usam cabeçalhos de tabela de 12/16 px em peso 500 e selos base
de 12 px em peso 500. Acesso revogado usa contorno neutro nas duas áreas. [Administração](web/estilos/administracao.css)

## Superfícies

A primitiva `Superficie` usa papel, borda de 1 px, raio de 12 px e 20 px de recuo no corpo.
A variante plana serve a conteúdo dentro de um painel com moldura. Em Home e Casos, os
painéis recebem raio de 16 px e sombra curta e quente. A saudação usa fundo oliva. A entrada
pública também usa papel, borda e sombra curta, com raio de 16 px. Menus e diálogos contam
com sombras próprias. [Primitiva](web/componentes/ui/superficie.tsx) · [Home e Casos](web/estilos/francescato-telas.css)

## Componentes

### Botão

Use uma ação principal por região. Em tela estreita ou com ponteiro grosseiro o botão
tem alvo mínimo de 44 px. A partir de 64 rem com ponteiro fino, a altura é de 38 px,
ou 32 px para a variante de linha. O botão tem raio de 8 px, recuo horizontal de 16 px
na medida padrão, intervalo de 8 px entre ícone e rótulo e texto de 14 px com peso 500. O principal
é oliva com texto marfim, o secundário usa papel e contorno e o discreto usa fundo
transparente com texto de ação. Uma ação destrutiva usa contorno e ícone de atenção.
Nas confirmações ela pode usar o fundo tijolo.
‘Salvando…’ conserva a largura e o foco. `aria-disabled` sinaliza e bloqueia o acionamento.

### Campo, área de texto e seleção

A moldura reúne rótulo persistente, marca visível de opção quando aplicável, dica e erro.
Obrigatoriedade continua disponível no nome ou estado acessível do campo.
Campo de linha única usa raio de 8 px e mínimo de 44 px em tela estreita ou com
ponteiro grosseiro, e 38 px em tela ampla com ponteiro fino. A área de texto compartilha
o raio, começa em 84 px e cresce com o conteúdo quando o navegador suporta o recurso.
O fallback sem `field-sizing` mede o conteúdo antes da pintura e mantém o mesmo mínimo de
84 px. A pessoa pode ajustar a altura verticalmente.
A dica e o erro são associados ao controle, e a borda de erro acompanha a mensagem.
Os campos de digitação mantêm 16 px em tela estreita ou com ponteiro grosseiro.

### Diálogo

O diálogo é centralizado com raio de 16 px e teto de altura em
`min(640px, calc(100dvh - 64px))`. Cabeçalho e rodapé permanecem acessíveis com rolagem
no corpo e um sinal visual de continuidade. Em computador, o título tem 22 px e peso 500 e
as ações do rodapé ficam lado a lado quando cabem. Abaixo de 768 px, o diálogo vira folha inferior
com rodapé invertido, botões largos e `env(safe-area-inset-bottom)`. O clique fora conserva
o diálogo. O fechamento respeita a guarda de rascunho.

### Lista de registros

Registros comparáveis ficam em linhas acionáveis, sob cabeçalho e com colunas alinhadas.
No recorte estreito, os rótulos acompanham os dados. Falha em um registro fica junto dele,
e os demais continuam legíveis.

### Abas

A seleção usa traço de 2 px em oliva institucional. As abas têm 44 px em tela estreita ou
ponteiro grosseiro, e 40 px em tela ampla com ponteiro fino. A escala de abas usa peso 400 em
repouso e 500 na seleção, conforme a adoção pelos componentes. Use setas, Home e End para
navegar. Só a aba ativa entra na tabulação. A troca de aba preserva a página montada.

### Caixa de marcar, chave e selos

A caixa e o rádio têm 18 px. A chave tem trilho de 34 × 20 px e botão de 16 px. A linha
do rótulo é acionável. O teclado usa Espaço para alternar a caixa e a chave e mantém o
anel visível. O estado desabilitado distingue o controle sem apagar a marca ou a posição.

O selo tem 12 px em peso 500, altura mínima de 22 px e ponto de 6 px com a cor do texto.
O estado fica escrito no selo. Os quatro tons são ativo, aguardando, atenção e neutro.

### Estados e movimento

A carga preserva a moldura e indica a região. O vazio fica dentro do painel, centralizado
e sem moldura, com uma frase e próximo passo. O erro usa faixa compacta com ícone, causa e
recuperação. Apresente zero quando a fonte confirmar
esse valor e identifique explicitamente a indisponibilidade.

Os tokens de movimento são 160 ms para controle, 180 ms para troca e 240 ms para contexto.
Respeite `prefers-reduced-motion` na folha do aplicativo e nas páginas públicas.

Regra de movimento reaberta pelo dono em 05/12/2026 (VIS-039). Cabem, e só eles: transição
nativa entre Home, Casos e Ficha; contagem de 500 ms de indicador inteiro na primeira exibição;
cartão de ação que sobe 2 px com sombra suave no hover e no foco; entrada em sequência de até
cinco blocos no Portal da família e na Central; ramo de oliveira decorativo no estado vazio;
confirmação “Salvo.” com filete oliva. Continuam fora: animar erro, retirar conteúdo protegido
com transição, contar valor monetário, laço além da espera, parallax, brilho, celebração e
revelação por rolagem. Com movimento reduzido nada se move. Custo somado até ~100 ms de CPU,
sem piorar o LCP de forma visível, medido antes e depois.

## Identidade e licenças

A assinatura oficial recebida em 25/11/2026 é integrada ao fundo oliva da casca e dos
convites. A arte vetorial, o símbolo isolado e o acabamento definitivo seguem com o
marketing da Edilaine. A tipografia atual é a escolha provisória do redesign. As licenças
SIL OFL das fontes seguem com os arquivos de cada distribuição. Use a identidade Francescato.
O Atendimento e o HED orientam o processo, e a proposta Trivia preserva o histórico comercial. [Identidade Francescato](docs/projeto/identidade-visual.md) · [Originais da marca](assets/brand/francescato/) · [Fontes e licenças do aplicativo](web/assets/fonts/) · [Fontes e licenças das páginas públicas](web/public/convite-familiar/assets/)

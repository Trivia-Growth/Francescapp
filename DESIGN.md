---
name: FFCMApp
description: Redesign de cuidado familiar Francescato fiel aos originais R1–R13, inclusive nas cores.
# Base implementada antes do redesign. O alvo visual está no corpo deste documento.
colors:
  # Valores de referência da base implementada, declarados em
  # `@theme static` de `web/estilos/tema.css` como `--color-sistema-*`.
  fundo: "#f4f5f3"
  superficie: "#ffffff"
  texto: "#273123"
  texto-secundario: "#58634f"
  acao: "#475436"
  acao-hover: "#38442a"
  hoje: "#edf2e6"
  marca: "#839352"
  divisor: "#dfe5d4"
  contorno: "#737e67"
  erro: "#903a30"
  fundo-erro: "#f6ece9"
  perigo-hover: "#763027"
  perigo-pressionada: "#5c241d"
  aviso: "#5c431a"
  fundo-aviso: "#fdf6e7"
  fundo-desabilitado: "#e9ede3"
  sobreposicao: "#27312366"
  areia-superficie: "#f4ece1"
  areia-texto: "#5a4e3b"
typography:
  pagina:
    fontFamily: '"Cormorant Garamond", Georgia, serif'
    fontSize: "2rem"
    fontSizeDesktop: "2.5rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  secao:
    fontFamily: Raleway, Arial, sans-serif
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: "1.75rem"
  item:
    fontFamily: Raleway, Arial, sans-serif
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: "1.5rem"
  corpo:
    fontFamily: Raleway, Arial, sans-serif
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  controle:
    fontFamily: Raleway, Arial, sans-serif
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  meta:
    fontFamily: Raleway, Arial, sans-serif
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
rounded:
  pilula: "999px"
  controle: "10px"
  superficie: "24px"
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
  alvo-toque: "46px"
navigation:
  lateral: "240px"
  trilho: "80px"
icons:
  base: "16px"
  navegacao: "20px"
shadows:
  cartao: "0 2px 8px rgb(39 49 35 / 6%)"
  dialogo: "0 18px 48px rgb(39 49 35 / 20%)"
motion:
  estado: "120ms"
  troca: "180ms"
  contexto: "240ms"
  entrada: "cubic-bezier(0.2, 0, 0, 1)"
  saida: "cubic-bezier(0.4, 0, 1, 1)"
components:
  botao-principal:
    backgroundColor: "{colors.acao}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.pilula}"
    padding: "10px 16px"
    height: "{controls.alvo-toque}"
  botao-principal-hover:
    backgroundColor: "{colors.acao-hover}"
  botao-secundario:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.acao}"
    borderColor: "{colors.contorno}"
    rounded: "{rounded.pilula}"
    height: "{controls.alvo-toque}"
  botao-discreto:
    backgroundColor: transparent
    textColor: "{colors.acao}"
    rounded: "{rounded.pilula}"
    height: "{controls.alvo-toque}"
  botao-perigo:
    backgroundColor: "{colors.erro}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.pilula}"
    height: "{controls.alvo-toque}"
  campo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    borderColor: "{colors.contorno}"
    rounded: "{rounded.pilula}"
    height: "{controls.alvo-toque}"
  area-de-texto:
    backgroundColor: "{colors.superficie}"
    borderColor: "{colors.contorno}"
    rounded: "{rounded.controle}"
    minHeight: "120px"
  superficie:
    backgroundColor: "{colors.superficie}"
    rounded: "{rounded.superficie}"
    shadow: "{shadows.cartao}"
  navegacao-ativa:
    backgroundColor: "{colors.hoje}"
    textColor: "{colors.acao}"
  marca-estado:
    backgroundColor: "{colors.hoje}"
    textColor: "{colors.acao}"
    rounded: "{rounded.pilula}"
  aba-selecionada:
    backgroundColor: transparent
    textColor: "{colors.acao}"
    borderBottom: "3px solid {colors.marca}"
---

# Design System — FFCMApp

## Overview

O redesign da Francescato deve tornar claro quem está em acompanhamento, o que pede atenção e qual ação cabe naquele contexto. A composição segue os originais R1–R13, com base marfim, lateral em oliva escuro e dourado tal como aparecem nas referências.

O gabarito dos originais R1–R13 vincula as escolhas visuais. Reproduzir as cores, a hierarquia, a densidade, o ritmo e as relações entre menus, cabeçalhos, botões, imagens e blocos de informação na referência correspondente. Aplicar essas composições aos dados, ações e permissões da aplicação. Consultar o estudo funcional para percursos e interações. [Gabarito visual](docs/auditoria-visual-2026-12/gabarito-visual.html) · [Estudo funcional](docs/auditoria-visual-2026-12/prancha-redesign.html) · [Design da mudança](openspec/changes/redesign-experiencia-francescato/design.md) · [Inventário de informações](openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md)

O logo atual conserva arte, fundo e proporções. Cormorant Garamond e Raleway são as fontes locais provisórias. Manual, vetores, símbolo isolado, ícones finais e tipografia oficial seguem com o marketing da Edilaine. [Materiais de marca](docs/projeto/identidade-visual.md)

### Base implementada e alvo

| Aspecto | Base da branch | Alvo do redesign |
| --- | --- | --- |
| Cor | Fundo esverdeado claro, superfícies brancas e oliva nas ações e seleções | Cores dos originais, com base marfim e oliva escuro e dourado conforme a referência |
| Navegação | Lateral branca com recolhimento no rodapé e gaveta abaixo de 1024 px | Lateral fixa em oliva escuro com controle no alto, trilho no tablet e barra inferior por audiência no celular |
| Composição | Componentes planos, divisores e painéis brancos com sombras neutras | Hierarquia, densidade, imagens e blocos das R1–R13. R8 orienta a separação por espaço, tom e sombra suave |
| Configuração, Ficha e Equipe | Formulário estreito e deslocado, informações repetidas no cabeçalho e ações de equipe soltas | Grade alinhada, cabeçalho único e ações agrupadas junto à conta ou à coleção |

O frontmatter registra os valores técnicos da base. Comparar a implementação com o gabarito e atualizar o frontmatter após a inspeção renderizada. [Tokens atuais](web/estilos/tema.css) · [Casca atual](web/estilos/casca.css)

## Colors

- **Marfim.** Base da área de trabalho, conforme a referência de cada vista.
- **Oliva escuro e dourado.** Usar as cores onde aparecem nos originais. Em R8, `#242b1a` é uma amostra do oliva da lateral e `#67582d` uma amostra do dourado. Conferir os pares de cor com cada superfície do gabarito. [Gabarito visual](docs/auditoria-visual-2026-12/gabarito-visual.html)
- **Texto e estados.** Usar papéis semânticos e conferir o contraste nas combinações de texto, ícones, foco e seleção em superfícies claras e escuras. Erro, aviso e sucesso permanecem legíveis por texto e ícone.

Declarar cores por papel em tokens compartilhados. Conferir texto, foco, contornos e estados interativos no contrato visual. [Contrato atual](web/contrato-visual.test.ts)

## Typography

Cormorant Garamond dá voz ao acolhimento e aos títulos principais. Raleway serve corpo, navegação, controles, identificação operacional e metadados. Usar contraste de escala e peso para ler a página em ordem. Em listas e tabelas, alinhar nomes, estados, números e ações de modo a facilitar comparação. Preservar campos de 16 px no celular.

## Layout

- **Desktop.** Lateral fixa em oliva escuro original, com marca no alto e controle de expansão e recolhimento junto dela. Área principal em um eixo comum para título, barra de ferramentas e conteúdo. A largura útil deve permitir leitura, comparação e edição sem deslocar a composição para uma coluna estreita.
- **Tablet.** Trilho lateral compacto. Os destinos mantêm nome acessível e mostram o rótulo no foco. Ajustar a grade à largura restante e empilhar blocos quando a leitura pedir.
- **Celular.** Barra inferior conforme a referência móvel, com os destinos primários da audiência efetivamente habilitados. Destinos secundários e contexto local continuam alcançáveis. Considerar área segura, teclado e rolagem até o último controle.
- **Em toda largura.** Uma navegação global dominante, título local claro e alvo de toque de 46 px. A ficha mantém o destino global da Carteira ativo. Se a pessoa abrir a ficha por link direto, a seção correspondente e a identidade do caso continuam localizáveis.

## Elevation & Depth

Seguir R8 para organizar regiões por espaço, tom e sombra suave. Preservar apenas divisões presentes no original correspondente. Filetes decorativos e molduras adicionais ficam fora de cabeçalhos, navegação lateral, listas, tabelas, abas e cards. Painéis usam a própria superfície e o espaçamento ao redor para demarcar o assunto. [Gabarito visual](docs/auditoria-visual-2026-12/gabarito-visual.html)

## Shapes

Unificar raios e espaçamento conforme as referências. Reservar contornos para a identificação dos campos e controles que precisem deles. Preservar foco visível. Em menus e abas, reproduzir o destaque da seleção e expor o estado por semântica. Agrupar ações relacionadas com o registro a que se aplicam e conservar a posição da ação principal na ordem visual e de foco.

## Components

### Acolhimento, Carteira, Família e Turno

Adotar das referências as cores e o enquadramento de imagens, a posição do título e das ações, a densidade e a hierarquia dos blocos. No acolhimento fotográfico, conferir a leitura sobre a composição. Carteira prioriza encontrar e abrir pessoas. Família apresenta leitura e ações permitidas com texto direto. Turno evidencia a situação e a próxima ação disponível. O inventário registra a origem de cada bloco inspirado e a condição de dado, acesso ou decisão para usá-lo. [Inventário de informações](openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md)

### Configuração

Alinhar introdução, seções, campos e ações ao eixo da área principal. Distribuir campos relacionados pela largura útil, com duas colunas quando houver espaço e uma quando necessário. Acompanhar cada grupo com sua ação de salvamento ou estado quando o fluxo existente assim exigir.

### Ficha

Um cabeçalho identifica a pessoa e dá contexto às seções. A seção ativa tem sua própria navegação e indica o trabalho atual. Ações ficam no painel a que pertencem. Uma ação de criação abre a operação indicada quando liberada. Uma ação de leitura anuncia a leitura. Evitar repetir nome, situação, títulos e atalhos em blocos consecutivos.

### Equipe

Uma área de trabalho reúne título, ferramentas e lista. Cada conta apresenta identidade, dados disponíveis e ações alinhadas, com ordenação visual comparável entre registros. No celular, o agrupamento de cada conta preserva a associação das ações. As ações existentes mantêm seus rótulos, pré-condições e retorno de foco.

### Estados, abas e diálogos

Carga preserva o espaço da região e indica onde o conteúdo vai aparecer. Vazio explica a situação e indica o próximo passo disponível. Erro oferece recuperação. Zero confirmado e informação indisponível têm apresentações distintas. Abas preservam navegação por teclado e contexto. Diálogos mantêm ações alcançáveis quando o corpo rola, foco previsível e adaptação ao espaço disponível. Movimento respeita `prefers-reduced-motion`.

## Do's and Don'ts

- Reusar fundamentos e componentes que atendam ao layout definido pelas R1–R13.
- Usar ilustração para acolhimento, cards para agrupar conteúdo acionável e elevação para indicar camadas.
- Separar áreas por espaço, tom e sombra suave. Usar painéis sem moldura e manter campos e foco identificáveis.
- Conferir foco, contraste, zoom, alvos de toque, estados e destinos por audiência.
- Retirar da composição o recolhimento lateral no rodapé, o formulário de Configuração estreito e deslocado, o cabeçalho repetido da Ficha e a apresentação de Equipe com linhas e botões soltos.
- Usar os dados, ações e permissões já definidos no produto. Recursos jurídicos, dados médicos e outras capacidades que aparecem nas referências ficam fora do recorte.

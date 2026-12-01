---
name: FFCMApp
description: Coordenação serena do cuidado — precisão editorial, superfície plana, oliva como área e nunca como palavra.
colors:
  # Tokens do Sistema (`docs/auditoria-visual-2026-11/SISTEMA-DE-DESIGN.md` §2), declarados em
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

# Design System: FFCMApp

## Overview

**Norte criativo: "Coordenação serena do cuidado"**

A Francescato acompanha famílias durante tratamento de saúde mental, com clientela de alto
padrão. A tela precisa ser **precisa e calma**, não densa e operacional: quem a usa está
lidando com o pior momento de uma família, e a interface não pode acrescentar ruído a isso.

Daí as três escolhas que governam todo o resto. Serifa editorial nos títulos, para o produto
ter voz e não parecer um painel administrativo. Superfície plana por padrão, porque cada
caixa a mais é uma decisão a mais pedida ao olho. E oliva como área, nunca como palavra —
decisão de contraste, explicada abaixo, não de gosto.

Este documento descreve **o que está implementado**, conferido por
`web/contrato-visual.test.ts`. O que ainda é provisório está marcado como pendência, no fim.

**Características:**

- Fundo `#F4F5F3` com superfícies brancas; oliva pontual em área, filete e marcação.
- Cormorant Garamond nos títulos; Raleway em corpo, controles e metadados.
- Hierarquia por tamanho, peso e espaço — nunca por caixa dentro de caixa.
- Uma navegação por vez: lateral completa ou trilho de ícones.
- Alvo de toque de 46px; campo de 16px no celular.

## Colors

**Estado real (01/12/2026, fim da reforma visual).** Os valores das telas vêm dos tokens do
Sistema (`docs/auditoria-visual-2026-11/SISTEMA-DE-DESIGN.md` §2), declarados em
`@theme static` de `web/estilos/tema.css` e usados por utilitárias (`bg-sistema-*`,
`text-sistema-*`, `rounded-pilula` etc.). O `:root` de `web/styles.css` ainda guarda os
tokens antigos (`--primary`, `--ink`, `--line`…), que `tema.css` reexpõe como apelidos;
`web/styles.css` não tem mais nenhum seletor de classe. **Nenhuma cor literal existe fora
das declarações de token** — `web/contrato-visual.test.ts` reprova se uma aparecer.

Isso não é zelo abstrato. Antes de 25/11/2026 havia 25 cores literais na folha e só 12
declaradas: o sistema de aviso inteiro estava escrito por extenso em dois lugares, e
existiam **dois vermelhos** para a mesma ideia de erro. A terceira cópia teria divergido.

### Marca

- **`primary` `#475436`** conduz ação e é a cor da marca em palavra.
- **`brand-olive` `#839352`** é o oliva institucional. Mede **3,35:1 sobre branco** — reprova
  no mínimo de 4,5:1 para texto. Serve como área, filete e marcação; **nunca como texto**.
  A regra não vale para o logotipo, que é isento de contraste mínimo.
- **`primary-suave`, `primary-filete`, `primary-texto-suave`** são a marca em fundo, linha e
  texto tonal.

### Estado

- **`error` `#903a30`** com `error-superficie`. **Um vermelho só**, decidido em 25/11/2026:
  havia um segundo, `#b42318`, escondido como valor de reserva de um token nunca declarado.
  O `#b42318` é 2 pontos mais claro, mas tem 76,5% de saturação contra 50% — o que pesa no
  olho é a saturação, não a clareza. Ficou o tijolo lavado, que ainda contrasta melhor:
  7,41:1 contra 6,57:1 sobre branco. `alerta` e `perigo` são apelidos, não cores novas.
- **`aviso` `#b4801f`** com filete, superfície e dois tons de texto.
- **`areia`** para etiqueta de contexto.

Não existe cor de sucesso. O produto nunca teve um verde distinto do verde da marca, e
inventar um contraria a instrução de preservar as cores. Sucesso se expressa por texto e
ícone — que VIS-014 exige de qualquer forma, porque cor nunca pode ser o único sinal.

**The Oliva é área Rule.** Oliva pinta superfície, filete e marcação. Palavra em tom de
marca usa `primary`, que mede 8,11:1. O teste de contrato trava os dois lados: mede o
contraste de 23 pares texto/fundo e reprova `color: var(--brand-olive)` em qualquer regra.

## Typography

**Títulos:** Cormorant Garamond, peso 500 a 600, com Georgia de reserva.
**Corpo, controles e metadados:** Raleway, com Arial de reserva.

A serifa é o que separa este produto de um painel genérico. O acento destacado do `ê` em
Cormorant Garamond é desenho do tipo, não defeito de arquivo — conferido em 25/11/2026,
`U+00EA` composto e a fonte carregando no peso 500.

Escala do Sistema, em `tema.css` (`text-pagina`, `text-secao`, `text-item`, `text-corpo`,
`text-controle`, `text-meta`):

| Papel | Tamanho / linha | Peso |
| --- | --- | --- |
| Título de tela | 2rem / 2,25rem; 2,5rem no desktop | 600, serifa |
| Título de seção | 1,25rem / 1,75rem | 700 |
| Item de lista | 1,125rem / 1,5rem | 700 |
| Corpo | 1rem / 1,5rem | 400 |
| Controle (rótulo, botão) | 1rem / 1,5rem | 600 |
| Metadado | 0,875rem / 1,25rem | 500 |

**The Dado operacional não é editorial Rule.** Nome, estado e número nunca usam a serifa:
são **procurados**, não lidos. A serifa pertence ao que se lê em prosa.

## Layout

Ritmo de 4px, oito degraus. Dentro de um controle 1–3; entre campos de um grupo 4; entre
grupos 5; entre blocos 6; entre seções 7; primeira dobra 8.

Controles têm **46px** de altura mínima, o alvo de toque; o botão compacto da barra desktop
tem altura visual de 36px com área acionável de 46px. Campo no celular usa 16px de fonte — abaixo disso o iOS
dá zoom ao focar, e a tela salta.

Lateral de **240px** no desktop (`--largura-casca` em `web/estilos/casca.css`), recolhida a
**80px** de trilho. Abaixo de 1024px a lateral cede lugar a gaveta com fundo escurecido,
fechável por `Esc`.

**The Navegação única Rule.** Lateral completa **ou** trilho, nunca as duas. A preferência
persiste em `localStorage`. Recolher e expandir mantêm o foco no controle.

## Elevation & Depth

Superfície estática é branco, filete de 1px e espaço. O degrau de fundo basta para separar.

Sombra é reservada ao que flutua de verdade, em três degraus: `control` em controle e campo,
`menu` em menu e popover, `modal` em diálogo.

**The Superfície plana Rule.** Painel repousa em filete e espaço. Sem gradiente, sem
glassmorphism, sem cartão decorativo, sem borda dupla entre regiões vizinhas. Uma superfície
por assunto.

## Components

Camada compartilhada em `web/componentes/ui/`. Mudar o botão num lugar muda em todos.

### Botão

Três pesos e só três: a ação do assunto, a alternativa, o comando discreto, mais `perigo`
para a ação destrutiva explícita. Pílula, altura de 46px pelo alvo de toque, "Salvando…"
enquanto envia. `aria-disabled` anuncia e **bloqueia a ação**, mantendo o foco.

### Campo, área de texto e seleção

Mesma moldura: rótulo, marca opcional, dica e erro num lugar só. O campo de uma linha é
pílula; a área de texto tem raio 10px, começa em 120px e cresce na vertical. O nome acessível inclui a
marca — "Nome completo obrigatório" — porque a marca mora dentro do rótulo.

### Diálogo

Centralizado. Teto de altura em `min(640px, calc(100dvh - 64px))`, cabeçalho e rodapé
fixos, corpo rolável com sinal de continuidade pintado por gradiente — pintura, não
animação, logo imune a `prefers-reduced-motion`. Abaixo de 768px vira folha colada embaixo,
com rodapé invertido, botões largos e `env(safe-area-inset-bottom)`.

Clique fora **não fecha**: o conteúdo costuma ser formulário, e fechar por engano perde
trabalho.

**The Ação sempre à vista Rule.** Diálogo mais alto que a janela rola no corpo e mantém as
ações alcançáveis. Rodapé que sai da tela é defeito, não densidade.

### Lista de registros

Registro comparável é **linha acionável** sob cabeçalho, com colunas alinhadas entre linhas.
Nunca coleção de cartões decorativos. Falha num registro degrada aquele registro; os demais
continuam legíveis.

### Abas

Ghost compactas, sem cartão em volta. Selecionada com traço de 3px em oliva e peso 700.
Setas, Home e End no teclado; só a ativa entra na tabulação. Trocar de aba **não remonta a
página**.

### Estados

Quatro, sempre explícitos. Carga preserva a moldura e indica a região — não troca a tela por
uma frase. Vazio fica dentro do painel, com frase e próximo passo. Erro traz causa e
recuperação. E **zero confirmado `0` é distinto de indisponível**: confundir os dois faz a
coordenadora agir sobre um dado que não existe.

### Movimento

Três durações: `estado` 120ms, `troca` 180ms, `contexto` 240ms. Duas curvas. Nada fora disto
anima. `prefers-reduced-motion` é governado por um bloco único no fim de `web/styles.css` —
não escrever outro.

## Do's and Don'ts

### Do

- **Do** declarar toda cor no `:root` e consumir pelo papel, não pelo valor.
- **Do** usar a serifa no que se lê em prosa e Raleway no que se procura.
- **Do** manter a hierarquia por tamanho, peso e espaço.
- **Do** mostrar lateral completa ou trilho, um por vez.
- **Do** manter o alvo de toque em 46px e o campo do celular em 16px.
- **Do** apresentar registro comparável como linha, com degradação por registro.
- **Do** distinguir zero confirmado de indisponível.

### Don't

- **Don't** usar `brand-olive` como cor de texto — 3,35:1 reprova.
- **Don't** escrever cor literal dentro de uma regra; o teste de contrato reprova.
- **Don't** aplicar a serifa a nome, estado ou número.
- **Don't** trocar a tela inteira por "Carregando…", nem remontar a página ao trocar de aba.
- **Don't** empilhar caixa dentro de caixa, nem duplicar filete entre regiões vizinhas.
- **Don't** inventar cor de estado que a marca não entregou.
- **Don't** aplicar a identidade Trivia da proposta comercial ou a identidade HED. O HED
  orienta processo, não marca.

## Pendências de identidade

Materiais em [docs/projeto/identidade-visual.md](docs/projeto/identidade-visual.md);
originais em [assets/brand/francescato](assets/brand/francescato/).

1. **Sem cor de sucesso.** Aguarda o marketing da Edilaine.
2. **Fontes provisórias.** Cormorant Garamond e Raleway vêm do mock, sob OFL. Não foram
   identificadas nas imagens da marca nem confirmadas como tipografia oficial.
3. **Marca oficial.** Recebida em 25/11/2026 como imagem; falta o vetor para gerar o
   conjunto completo, o símbolo isolado para o trilho de 80px e os ícones de 180/192/512px.

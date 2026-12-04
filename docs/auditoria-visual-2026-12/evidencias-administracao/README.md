# Administração · evidências do redesign 3.1–3.4

Capturas no Chromium com dados fictícios e movimento reduzido. A coluna “antes” vem da linha de base `3cc58d4b`. A coluna “depois” usa o build de produção do #203 em loopback, sincronizado com a main `1993e018`. A prova confirma a rota, o conteúdo carregado, Cormorant Garamond e DM Sans, e a largura sem transbordamento do documento. Os gabaritos destas áreas são os módulos de coleção **R4** (desktop) e **R9** (celular) e o formulário **R11** para Configuração, conforme `referencias-visuais.md`.

| Tela | 1440 px | 390 px |
|---|---|---|
| Equipe | [prancha](pranchas/equipe-comparativo-1440.jpg) | [prancha](pranchas/equipe-comparativo-390.jpg) |
| Acessos | [prancha](pranchas/acessos-comparativo-1440.jpg) | [prancha](pranchas/acessos-comparativo-390.jpg) |
| Configuração | [prancha](pranchas/configuracao-comparativo-1440.jpg) | [prancha](pranchas/configuracao-comparativo-390.jpg) |
| Auditoria | [prancha](pranchas/auditoria-comparativo-1440.jpg) | [prancha](pranchas/auditoria-comparativo-390.jpg) |
| Financeiro | [prancha](pranchas/financeiro-comparativo-1440.jpg) | [prancha](pranchas/financeiro-comparativo-390.jpg) |

Matriz de abertura direta de Equipe, Auditoria e Configuração a 320, 768 e 1024 px em [`matriz/`](matriz/) (seletor compacto abaixo de 920 px de largura útil). Capturas cheias em [`antes/`](antes/) e [`depois/`](depois/).

## Como reproduzir

```sh
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh sh -c '
  pnpm run build:web &&
  CAPTURAS_ADMINISTRACAO="$PWD/docs/auditoria-visual-2026-12/evidencias-administracao/depois" \
    pnpm exec playwright test administracao-capturas
'
python3 -I docs/auditoria-visual-2026-12/evidencias-administracao/comparar.py \
  docs/auditoria-visual-2026-12/evidencias-administracao/antes \
  docs/auditoria-visual-2026-12/evidencias-administracao/depois \
  docs/auditoria-visual-2026-12/evidencias-administracao/pranchas
```

`AREAS_ADMINISTRACAO` e `LARGURAS_ADMINISTRACAO` limitam áreas e larguras. Acessos recebe três contas fictícias na própria prova, porque o despachante não cobre `/api/acessos`.

## O que mudou visualmente

- **Índice agrupado (3.1).** A faixa de 14 abas cortadas virou um índice por tarefa ao lado do painel no desktop e um botão “grupo / área ▾” no celular e em larguras médias. O título da área é o título da página, com caminho “Administração / grupo” acima.
- **Equipe (3.2).** Cabeçalho com Convidar alguém, quatro indicadores, filtros por situação, tabela com Função, Conta e Concessão em colunas e tons distintos (ativo oliva, pendente âmbar, revogado rosado, desativada só contorno), avatar de iniciais, lista rotulada no celular.
- **Acessos (3.2).** Tabela de eixo único sem cortes por reticência e formulário de novo acesso em duas colunas.
- **Configuração (3.3).** Uma grade com título e impacto à esquerda e controle, autoria e Salvar à direita; sem o rótulo repetido e sem a coluna de 78ch.
- **Auditoria e Financeiro (3.4).** Mesma moldura e largura útil. Auditoria tem o nome técnico sob a operação legível. Financeiro dispõe consulta e registro lado a lado no desktop e mostra os três rótulos de aba inteiros no celular.

## Conferência

O desktop mantém o índice entre a navegação global e o painel. No celular o seletor mostra o grupo e a área com os nomes completos. Na Equipe, os indicadores, filtros e situações usam a hierarquia da coleção de R4, e a lista fica abaixo desses controles. O primeiro ajuste da Configuração mantém rótulo, campo e Salvar na primeira dobra de 390 × 844 px. O Financeiro abre com os filtros de consulta antes dos resultados, que dependem do envio. Os filtros empilhados da Auditoria empurram os primeiros registros para abaixo da primeira dobra. As pranchas de página inteira preservam a barra fixa na posição do viewport inicial.

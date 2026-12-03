# Administração · evidências do redesign 3.1–3.4

Capturas com as fixtures de `web/fixtures` (dados fictícios), Chromium do Playwright, movimento reduzido. Antes: `origin/main` `3cc58d4b`. Depois: branch `claude/redesign-administracao`. As referências seguem `referencias-visuais.md`: as imagens não têm telas dedicadas para estas rotas, então Equipe, Acessos, Auditoria e Financeiro comparam com a coleção de **R4** (desktop) e a lista de **R9** (celular), e Configuração com o formulário de **R11** (desktop e telefone).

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
CAPTURAS_ADMINISTRACAO=$PWD/docs/auditoria-visual-2026-12/evidencias-administracao/depois \
  npx playwright test administracao-capturas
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
- **Auditoria e Financeiro (3.4).** Mesma moldura e largura útil; Auditoria com o nome técnico sob a operação legível; Financeiro com consulta e registro lado a lado.

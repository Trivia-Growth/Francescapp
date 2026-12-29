# Saldo do refinamento visual 4B

Base auditada `b2fd39d8d029d73056695e8e52ed31d97de7ac3b` (main com o #383). O recorte formal é Configuração do sistema, Acessos e Histórico de ações. O plano detalhado inclui outras telas no mesmo parágrafo, registradas abaixo para preservar a distinção de escopo. [Proposta, linha 12](../../openspec/changes/refinamento-visual-delicadeza/proposal.md#L12) · [Tarefa 2.2](../../openspec/changes/refinamento-visual-delicadeza/tasks.md#L12) · [Plano detalhado, §4.16](/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/plano-refinamento-visual.md#L520)

Os estados abaixo descrevem a base. O tamanho estima o trabalho de implementação e prova focal que falta por item. **P** até meio dia, **M** meio a dois dias, **G** mais de dois dias. O risco estima o impacto de regressão do trabalho restante.

## O que entrou na main

| Item | Estado | Evidência | Tamanho | Risco |
| --- | --- | --- | --- | --- |
| 4A · Quem vê o financeiro, Quem aprova plano de crise e Aprovadores | Entregue | [#360](https://github.com/Trivia-Growth/Francescapp/pull/360), `858ea4cc`. Identificação por nome e chaves com confirmação, retorno e releitura em [permissao-administrativa.tsx:157](../../web/permissao-administrativa.tsx#L157), [financeiro-concessao-administracao.tsx:134](../../web/financeiro-concessao-administracao.tsx#L134) e [campo-extra-plano-administracao.tsx:407](../../web/campo-extra-plano-administracao.tsx#L407). | — | — |
| 4A · Campos adicionais do modelo, Dar acesso e encerramento de acesso familiar | Entregue | [#360](https://github.com/Trivia-Growth/Francescapp/pull/360). Lista, edição e aprovação em [campo-extra-plano-administracao.tsx:296](../../web/campo-extra-plano-administracao.tsx#L296). Assistente com passos e revisão final em [dar-acesso.tsx:204](../../web/dar-acesso.tsx#L204) e [dar-acesso.tsx:1248](../../web/dar-acesso.tsx#L1248). Confirmação familiar em [acesso-familia.tsx:127](../../web/acesso-familia.tsx#L127) e [preautorizacoes-familiares.tsx:130](../../web/preautorizacoes-familiares.tsx#L130). | — | — |
| Ficha · Mais, Configuração do caso e abas responsivas | Entregue | [#383](https://github.com/Trivia-Growth/Francescapp/pull/383). Mais acomoda as abas recolhidas e abre a configuração da ficha pela seção em uso ou pela primeira disponível. A configuração da ficha tem índice próprio. [ficha.tsx:148](../../web/ficha.tsx#L148) · [ficha.tsx:697](../../web/ficha.tsx#L697) · [ficha.tsx:778](../../web/ficha.tsx#L778) | — | — |
| Visão do caso · Próximos passos junto de Pendências | Entregue | [#383](https://github.com/Trivia-Growth/Francescapp/pull/383). Tarefas em aberto por prazo e atalho “Ver tarefas”. [visao-caso.tsx:819](../../web/visao-caso.tsx#L819) | — | — |

O checkbox da 4A segue aberto em `tasks.md` na base. O estado “entregue” acima se refere ao código integrado no #360. Os arquivos das três telas 4B não mudaram no #360 ou no #383. “Configuração do caso” no #383 pertence à ficha. “Configuração do sistema” pertence à Administração.

## Saldo do recorte 4B

| Item | Estado | Evidência na base | Tamanho | Risco |
| --- | --- | --- | --- | --- |
| Configuração · mostrar “Salvar” discreto só no ajuste alterado | Pendente | A lista já tem um formulário por ajuste e detecta alterações para proteger a edição. O botão ainda é principal e está sempre no formulário. [configuracao-sistema.tsx:494](../../web/configuracao-sistema.tsx#L494) · [configuracao-sistema.tsx:697](../../web/configuracao-sistema.tsx#L697) | M | Médio. Conferir edição devolvida ao valor original, foco, envio em curso, erro, conflito de versão e valores complexos. |
| Configuração · usar chave para ajustes booleanos | Pendente | Há um checkbox com texto de estado. O design base já oferece a chave; a forma de persistência tem consequências próprias para cada ajuste. [configuracao-sistema.tsx:599](../../web/configuracao-sistema.tsx#L599) · [design.md:27](../../openspec/changes/refinamento-visual-delicadeza/design.md#L27) | P para apresentação com gravação explícita | Médio. Validar rótulo, toque, teclado e envio. Qualquer mudança no momento de gravação exige tratar confirmação, erro e efeitos do ajuste. |
| Configuração · título editorial “Modelos de plano” | Parcial | Já usa o degrau `text-secao`; na base falta aplicar a família editorial e retirar o ícone. Ajuste selecionado nesta entrega. [biblioteca-modelos-plano.tsx:101](../../web/biblioteca-modelos-plano.tsx#L101) · [superficie.tsx:43](../../web/componentes/ui/superficie.tsx#L43) | P | Baixo. Cabeçalho local e rótulo acessível da região. |
| Configuração · autoria compacta à direita | Parcial | A autoria já está em 13 px e cor secundária. O alinhamento à direita e o tratamento de uma linha ainda faltam. [configuracao-sistema.tsx:689](../../web/configuracao-sistema.tsx#L689) · [administracao.css:541](../../web/estilos/administracao.css#L541) | P | Baixo. Conferir nomes longos, quebra em tela estreita e leitura do texto completo. |
| Acessos · rótulos, campos e botões pela escala | Parcial | Lista e tabela responsivas, nome acima do e-mail e ações discretas por linha já existem. Formulários usam primitivas em pontos como o motivo, mas ainda falta a conferência da escala e dos exemplos em toda a página, incluindo componentes de cadastro e diálogos. [acessos-administracao.tsx:437](../../web/acessos-administracao.tsx#L437) · [acessos-administracao.tsx:574](../../web/acessos-administracao.tsx#L574) · [acessos-administracao.tsx:632](../../web/acessos-administracao.tsx#L632) | M | Médio. As ações da conta precisam seguir distinguíveis e legíveis em lista estreita e durante confirmações. |
| Histórico de ações · cabeçalhos 12 px/500, células 14 px/400 | Parcial | A tabela base já tem cabeçalho 12 px/500. A folha da Auditoria o sobrescreve para 13 px/600. Resta conferir células e seus detalhes na tabela e na lista móvel. [tabela.tsx:34](../../web/componentes/ui/tabela.tsx#L34) · [administracao.css:588](../../web/estilos/administracao.css#L588) · [auditoria.tsx:443](../../web/auditoria.tsx#L443) | P | Baixo. Mudança local de tipografia com possível quebra de texto comprido. |
| Histórico de ações · filtros em uma linha em largura suficiente, 38 px com mouse | Parcial | Controles usam primitivas e Operação já mostra exemplo esmaecido. A grade limita a três colunas, embora possa renderizar cinco filtros. [auditoria.tsx:342](../../web/auditoria.tsx#L342) · [auditoria.tsx:376](../../web/auditoria.tsx#L376) · [campo.tsx:23](../../web/componentes/ui/campo.tsx#L23) | M | Médio. Preservar largura dos seletores e campos de data, 44 px de alvo no toque e ordem dos filtros. |

## Itens vizinhos do §4.16

| Item | Estado | Evidência | Tamanho | Risco |
| --- | --- | --- | --- | --- |
| Dar acesso · equivalência visual com os passos de Fechar o mês | Parcial | #360 entregou os passos numerados, o passo atual acessível e as primitivas de formulário. Resta comparar o desenho previsto com a referência, que usa cabeçalhos expansíveis. [dar-acesso.tsx:204](../../web/dar-acesso.tsx#L204) · [financeiro-fechar-mes.tsx:327](../../web/financeiro-fechar-mes.tsx#L327) | P | Médio. Preservar sequência e foco do assistente. |
| Convidar · escala e exemplos | Parcial | Nome e e-mail usam `Campo` com exemplos e o envio usa `Botao`. É um formulário de uma etapa na base. O texto do plano menciona os passos para o grupo de telas; aplicar passos ao convite exigiria confirmar se existe sequência a representar. [convidar-equipe.tsx:215](../../web/convidar-equipe.tsx#L215) · [convidar-equipe.tsx:230](../../web/convidar-equipe.tsx#L230) | P para polimento | Baixo no polimento. |
| Solicitações do titular · densidade visual | Parcial | A tela usa formulário e cartões de solicitações. O plano a agrupa com a Auditoria ao descrever tabela e faixa de filtros. A densidade pode seguir a mesma escala, enquanto uma eventual conversão para tabela precisa de recorte próprio. [solicitacoes-titular.tsx:144](../../web/solicitacoes-titular.tsx#L144) · [solicitacoes-titular.tsx:333](../../web/solicitacoes-titular.tsx#L333) | M | Médio. Garantir legibilidade de protocolos e ações de resposta. |
| Modelo da ficha de plantão, Papéis declarados e Estado emocional · linhas no padrão dos Campos adicionais | Pendente | As três telas iteram catálogos com itens separados. A referência é a lista compacta entregue no #360 para Campos adicionais. [modelo-ficha-plantao-administracao.tsx:127](../../web/modelo-ficha-plantao-administracao.tsx#L127) · [papel-declarado-administracao.tsx:92](../../web/papel-declarado-administracao.tsx#L92) · [estado-emocional-administracao.tsx:94](../../web/estado-emocional-administracao.tsx#L94) · [campo-extra-plano-administracao.tsx:296](../../web/campo-extra-plano-administracao.tsx#L296) | M | Médio. Três catálogos com estados e edição próprios. |

## Ajuste local

“Modelos de plano” usa o título editorial padrão e perde o ícone decorativo. A região conserva o nome acessível ligado ao `h3`. O ajuste adota a tipografia existente de 22 px/500, preserva o texto e mantém “Abrir biblioteca” na mesma posição estrutural. [biblioteca-modelos-plano.tsx:95](../../web/biblioteca-modelos-plano.tsx#L95) · [tema.css:136](../../web/estilos/tema.css#L136)

A prova focal estática compara o título antes e depois e confirma que a classe é a mesma de `Superficie`, que o ícone saiu e que a relação de nome acessível e a ação continuam no markup. A composição efetiva em 390 e 1440 px e a revisão estática independente seguem pendentes.

### Prova focal estática

Executada na raiz da worktree. Saída 0 com a mensagem “Título editorial de seção, nome da região e ação da biblioteca conferidos.”

```sh
python3 -c '
from pathlib import Path
import re
import subprocess

arquivo = "web/biblioteca-modelos-plano.tsx"
titulo = r"<h3 id=\{titulo\} className=\"m-0 font-serifada text-secao\">\s*Modelos de plano\s*</h3>"
base = subprocess.check_output(["git", "show", f"b2fd39d8:{arquivo}"], text=True)
ajuste = Path(arquivo).read_text()
assert not re.search(titulo, base)
assert re.search(titulo, ajuste)
assert "BookOpen" in base and "BookOpen" not in ajuste
assert "aria-labelledby={titulo}" in ajuste
assert "Abrir biblioteca" in ajuste
assert "m-0 font-serifada text-secao" in Path("web/componentes/ui/superficie.tsx").read_text()
print("Título editorial de seção, nome da região e ação da biblioteca conferidos.")
'
```

`pnpm run verificar:rapido` saiu com código 0. Biome conferiu 1.670 arquivos, o typecheck passou e os validadores estáticos de migrations e ambiente também passaram. O manifesto declara Node 22 e a execução usou Node 24.22.3, com aviso de engine. `git diff --check` e `git diff --cached --check` saíram com código 0.

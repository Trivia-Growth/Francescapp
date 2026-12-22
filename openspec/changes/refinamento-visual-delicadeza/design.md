## Context

A direção aprovada em 13/12/2026 preserva a paleta quente e as famílias tipográficas da Francescato. A hierarquia combina espaço, cor e peso. O projeto mantém 44 px de alvo no toque e 16 px nos campos de digitação em dispositivo de toque.

## Goals / Non-Goals

- Definir a escala em papéis do tema e comparar a aplicação em telas e estados do atlas.
- Preservar navegação, autorização e contratos. Aplicar a escala a componentes e folhas específicas em fatias próprias.

## Decisions

| Degrau | Computador | Celular |
| --- | --- | --- |
| Página | Cormorant 32/38, 500 | Cormorant 28/34, 500 |
| Seção (inclui barra) | Cormorant 22/28, 500 | Cormorant 22/28, 500 |
| Item | DM Sans 15/22, 500 | DM Sans 16/24, 500 |
| Corpo | DM Sans 15/23, 400 | DM Sans 16/24, 400 |
| Controle | DM Sans 14/20, 500 | DM Sans 14/20, 500 |
| Rótulo | DM Sans 13,5/19, 500 | DM Sans 14/20, 500 |
| Meta | DM Sans 13/19, 400 | DM Sans 13/19, 400 |
| Sobrescrito | Grupo 11/16, cabeçalho 12/16, selo 12/18, todos em 500 | Mesmas medidas |

Medidas em px na base de 16 px, implementadas em rem. Peso 400 para leitura e apoio, 500 para nomear. Peso 600 reservado a contador de avisos, título de erro bloqueante e totais financeiros. Pesos 700 e superiores saem da escala. As declarações específicas de tela passam pelas próximas fatias.

Raios de 8 px em controles, 12 px em superfícies e 16 px em diálogos. Sombra curta de 4% para cartão acionável e sombra de 14% para diálogo. O título segue recebendo foco programático para anunciar a página. Links e controles conservam indicação de foco no teclado.

A fatia 2 aplica as medidas do plano aos elementos reutilizáveis. Botões e campos em linha têm mínimo de 38 px em telas a partir de 64 rem com ponteiro fino. Em tela estreita ou com ponteiro grosseiro preservam alvo de 44 px e os campos de digitação mantêm 16 px. As abas usam 40 e 44 px nas mesmas condições, traço de 2 px e peso 500 na escolhida, 400 nas demais. Os quatro tons de selo usam texto de 12 px/500 e ponto de 6 px na cor efetiva do texto. A caixa de marcar de 18 px e a chave de 34 × 20 px preservam o alvo de 44 px no toque, distinguem o estado desabilitado e usam controles nativos. O estilo de exemplos e marcadores de opção respeita os valores fornecidos pelos formulários. As áreas de texto expansíveis crescem com o conteúdo e têm mínimo de 84 px. Em navegadores sem `field-sizing`, a primitiva mede o conteúdo antes da pintura. Configuração usa a mesma medição no campo de listas.

O diálogo preserva foco inicial, retorno de foco e as regras de fechamento. No computador a ação principal fica à direita ao lado da secundária. A folha móvel preserva botões largos. Estados de erro e vazio conservam o anúncio, o texto e a ação definidos pelo chamador.

Na fatia 3, o menu global usa 40 px e o índice amplo de Administração usa 34 px a partir de 64 rem com ponteiro fino. Os demais recortes mantêm no mínimo 44 px. A seleção combina fundo, filete e peso 500. O cabeçalho administrativo usa o papel editorial do título e limita a linha de apoio a 62 caracteres aproximados. A barra mantém a digitação em 16 px no toque. As migalhas recebem o separador tipográfico e conservam a semântica existente. Os selos de Equipe usam a escala de 12 px/500, com os quatro tons do componente.

### Confirmação e gravação na fatia 4A

O diálogo descreve a consequência e identifica a pessoa pelo nome cadastrado, ou pelo e-mail quando falta nome. Cancelar e Esc devolvem o foco. As chaves só antecipam a mudança depois de confirmar. A resposta do serviço confirma a versão e o valor. Em erro, o controle volta ao último valor confirmado. Durante a releitura, a região anuncia “Conferindo…”. Enquanto espera uma ação da pessoa para conferir de novo, mostra “Não foi possível confirmar.”. Depois da releitura, anuncia “Salvo” se o servidor já mostra o valor desejado ou “Não foi salvo. Tente de novo.” se mostra o anterior. Uma repetição conserva o identificador da operação e a versão esperada. Uma nova confirmação gera outra chave. A região de estado permanece acessível quando está vazia e recebe o texto do anúncio quando a situação muda.

A fronteira de confiança continua no servidor: leitura e gravação usam as mesmas sessões, contratos, verificações de autorização e de versão. A chave de idempotência de uma confirmação permanece em memória e fica vinculada àquela pessoa, versão e escolha. Dois cliques ou teclas durante um envio não iniciam outra gravação. A revisão e as provas têm casos de aceitação, recusa, sessão inválida, perda de resposta e conflito de versão. Dar acesso tem uma confirmação para o pedido atual, com o nome e os efeitos previstos. As barreiras para recuperar uma operação anterior continuam sendo decisões separadas. Encerrar acesso conserva a validação de motivo, anuncia o encerramento e devolve o foco ao título da lista quando o botão da linha desaparece.

## Risks / Trade-offs

- A cascata inclui folhas de tela não estratificadas. Medir os valores computados e registrar sobrescritas para as fatias específicas.
- Os fundamentos atendem às páginas públicas; verificar contraste e conforto ao toque. Registrar estados em carga ou indisponíveis decorrentes de dublês sem omitir a cena.

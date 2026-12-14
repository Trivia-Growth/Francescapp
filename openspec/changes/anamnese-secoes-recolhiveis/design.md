## Context

A ficha carrega uma versão e o roteiro autorizado. A Anamnese mantém valores não controlados e lê a árvore do formulário para calcular pendências e salvar. O passo do cadastro já filtra perguntas e preserva as respostas dos demais passos na gravação.

## Goals / Non-Goals

O ajuste é de apresentação da rota completa. Reusa a ordem e o filtro por faixa do roteiro e mantém permissões, gravação, histórico, pré-anamnese e os módulos próprios de Saúde e Plano.

## Decisions

- Usar `details` e `summary` nativos com os tokens visuais do Sistema. Cada seção pode abrir independentemente. O formulário mantém as entradas montadas, com as mesmas chaves e IDs, enquanto a seção está fechada.
- Derivar grupos do roteiro aplicável e das entradas. Exibir sugestões como opções de inclusão, sem incorporá-las ao rascunho. Listar também as seções registradas fora do roteiro, incluindo personalizadas. Em leitura D5, usar só as entradas autorizadas recebidas.
- Reutilizar a inclusão deliberada, com abertura do grupo e foco na nova pergunta. Ao rejeitar um envio por resposta inválida, revelar e focar o primeiro controle que precisa ser corrigido.
- Na perda de acesso, o descarte vigente continua abrangendo o formulário inteiro. O cadastro guiado mantém seu desenho por passo.

## Risks / Trade-offs

Remover controles do DOM ao recolher perderia valores e mudaria o payload. A aparência inicial é compacta, mas todos os controles do rascunho continuam montados para preservar essa leitura. Ações de salvar e confirmar continuam fora das seções.

## Context
O guia não recebe nascimento. A leitura clínica conhece o caso e já revalida vínculo, sessão e concessão.
## Decisions
- Derivar a faixa no servidor usando a cifra e o cálculo de idade existentes. Entregar só a faixa em metadado de leitura atual, somente com vínculo vigente.
- Aplicar perguntas etárias aos pares seção/campo do roteiro comum. A seleção não grava nem altera versões.
- O guia usa a mesma seleção na exibição e no progresso. Ausência de nascimento usa roteiro comum com aviso ao editor.
- Preservar as regras D5, o histórico e a pré-anamnese por link.

## Configuração

O roteiro atual continua aceitando `Seção :: Pergunta`. Linhas `infantil | Seção :: Pergunta`, `adolescente | Seção :: Pergunta` e `adulto | Seção :: Pergunta` substituem as sugestões padrão da faixa correspondente e se somam ao roteiro comum. A chave mantém versão e auditoria do catálogo. O fluxo continua a mostrar perguntas já salvas como registros, mesmo que saiam da sugestão vigente.

A RPC devolve somente o envelope cifrado do nascimento na leitura atual vinculada. O servidor converte o resultado em metadado de faixa com `Cache-Control: private, no-store`. Nascimento indisponível, inclusive falha de decifragem isolada, deixa o registro clínico acessível sob a mesma autorização. A leitura administrativa sem vínculo preserva sua resposta histórica de consulta atual com edição desabilitada, sem metadado de faixa.

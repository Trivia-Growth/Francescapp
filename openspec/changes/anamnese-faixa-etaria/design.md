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

## Revisão do roteiro e das pendências

O parser exige seção e pergunta não vazias antes de aceitar substituição. Um catálogo com linhas preenchidas mantém os padrões da faixa atual na ausência de uma substituição válida para ela, inclusive quando a configuração contém somente outra faixa ou uma linha inválida. Uma lista vazia continua sem sugestões do catálogo. Quando o mesmo par seção/pergunta também é comum, a sugestão comum prevalece.

A interface registra `sugestao_etaria: true` no conteúdo cifrado ao adicionar uma pergunta pela sugestão por idade. O guia exige as sugestões vigentes e os campos esperados sem esse marcador, inclusive campos avulsos e registros legados. Uma pergunta marcada que saiu do roteiro deixa de contar como pendência corrente e segue visível com o estado salvo. O texto da pergunta nunca classifica registros anteriores como etários por inferência.

Na gravação, a marca enviada é uma solicitação de origem. O servidor consulta a versão autorizada anterior e preserva seu marcador em campos existentes. Só confirma nova origem quando o par seção/pergunta é uma sugestão etária vigente no roteiro carregado pelo servidor para a faixa lida do nascimento cadastrado e o campo ainda não existia. O controle de versão da operação privada impede consolidar a edição sobre uma versão concorrente. O resumo do passo e a completude usam o roteiro efetivo com os mínimos do guia, inclusive quando um mínimo coincide com uma sugestão etária de outra versão.

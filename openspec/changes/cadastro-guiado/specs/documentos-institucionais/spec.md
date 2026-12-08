## ADDED Requirements

### Requirement: Termo interno no cadastro guiado (FR-029 e FR-038)

Na fase Inicial, o CM SHALL poder anexar o termo assinado pela integração institucional de documentos. O passo SHALL enviar o anexo na categoria Termo, com audiência da equipe.

#### Scenario: Progresso depende da disponibilidade do anexo

- **WHEN** o CM retorna ao passo após pular, após falha de envio ou após confirmação
- **THEN** o passo SHALL aparecer concluído apenas se houver Termo interno disponível e SHALL preservar o histórico e a autorização de documentos.

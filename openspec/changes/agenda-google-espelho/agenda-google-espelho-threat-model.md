# Modelo de ameaças do espelho institucional

## Escopo e premissas

O item 38 autoriza colocar o nome da pessoa acompanhada no título do Google Agenda. A coordenação exige isolamento por profissional, limpeza seletiva antes de restaurar o compartilhamento e prova local com dados fictícios. O Google Workspace e a conta agenda@ são fronteiras externas administradas pela instituição. A prova com essa conta depende de autorização posterior ao merge. O item 42 decide a fonte da importação.

```mermaid
flowchart LR
  A["Administradora"] -->|Sessao| B["Edge Agenda"]
  B -->|Consentimento| G["Google Calendar"]
  B -->|Conexao| V["Vault"]
  S["Compromissos e escala"] -->|Gatilhos| F["Fila privada"]
  F -->|Cron autenticado| B
  G -->|Leitura individual| P["Profissional"]
```

## Superfícies e controles

- Sessão administrativa e retorno OAuth. O fluxo individual já usa nonce, PKCE e state selado em `agenda-google-oauth.ts` e `agenda-google-state.ts`. O institucional valida a mesma sessão no servidor e no banco, consome state uma vez, verifica o e-mail institucional no ID token assinado e os escopos na resposta do Google e fixa o subject da conta. Probabilidade média e impacto alto de consentimento vinculado à conta errada. Evidência esperada inclui conta assinada incorreta, replay, sessão diferente e revogação durante a troca.
- Vazamento cruzado pelo compartilhamento. Conta da equipe e vínculo de caso são decisões independentes. `agenda_espelho_proximo` consulta as duas e só produz ação para a concessão elegível. `google.ts` confirma a ACL resultante antes de concluir o compartilhamento. Apenas a ACL de usuário leitor e a conta proprietária ficam no calendário. Probabilidade média e impacto alto, pois o título tem nome. Um profissional precisa ter conta Google no e-mail que foi confirmado no FFCMApp.
- Revogação concorrente ou falha parcial do Google. O despacho toma a linha do profissional até concluir uma operação. O gatilho de revogação usa a mesma linha. Depois do commit da revogação, a fila emite suspensão antes da limpeza, e lê vínculos vigentes para restaurar a ACL. Probabilidade média e impacto alto. O diário distingue uma intenção preparada de um envio iniciado. O despacho verifica de novo o prazo depois do commit de início, para registrar se a solicitação ficou sem transporte. A Edge confirma a observação da ACL do destinatário antes de compensá-la. A retirada tenta todas as regras revogáveis com precondição de versão. Um DELETE de ACL sem confirmação impede nova concessão mesmo se a regra sumir da lista. A retirada de ACL não recupera cópias feitas pelo destinatário.
- Roubo de credencial ou despacho de terceiros. A função da Edge tem caminho exclusivo, método POST e chave dedicada. A fila e os estados têm RLS, com EXECUTE para papéis distintos de consentimento e despacho. Funções do Vault aceitam referência fixa e não passam refresh à UI. O login do pool pode assumir papéis operacionais e é considerado uma credencial privilegiada. Uso indevido desse login tem probabilidade baixa e impacto alto. Provar grants negativos inclusive para service_role e para os papéis operacionais fora da necessidade.
- Evento, link ou log com conteúdo clínico. A fila guarda IDs e metadados operacionais. A Edge decifra o nome só para compor o título e constrói descrição com tipo, horário, modalidade e link de origem configurada. Nada da descrição livre do caso é projetado. Probabilidade baixa e impacto alto com esse limite. A Edge devolve somente contagens ou status e nunca repassa corpo do erro Google.
- Resposta externa perdida e repetição. O ID do evento é determinístico por origem. As marcas do calendário e da tentativa do evento permitem recuperar uma escrita com resposta perdida. Uma tentativa inicial de criação pode ser isolada se a geração nunca recebeu dados nem compartilhamento. Sua marca fica rastreável. Para agenda materializada, a fila mantém a pendência até haver evidência suficiente. O cancelamento usa precondições de versão para retirar conteúdo da lixeira e excluir o evento. Se a resposta for 404, a fila só confirma limpeza após validar o proprietário e comprovar a ausência do evento ativo pela coleção autorizada e paginada. Uma página inacessível mantém a suspensão. Probabilidade média e impacto médio, com retentativa e provas simuladas de resposta perdida.

## Pendências

A coordenação revisa de forma independente o diff de autorização, Vault, corrida de revogação e superfícies Google. A validação local não exercita a política de compartilhamento efetiva do Workspace, a forma como o convite chega ao destinatário nem os limites da organização. A prova posterior deve usar um profissional fictício elegível e outro sem acesso, verificar suspensão durante falha de limpeza e remover os dados fictícios ao final conforme a autorização.

## Context

O cadastro e a Anamnese usam a agregadora Supabase Edge, o proxy assinado de mesma origem e o cofre de cifra do projeto. Este fluxo acrescenta uma capacidade de escrita temporária, sem sessão familiar ou privilégio sobre registros clínicos.

## Decisions

- Entregar o token de 256 bits ao CM apenas na emissão. Transportá-lo no fragmento do link e no corpo JSON de POST, com `no-store` e `no-referrer`. O formulário remove o fragmento na abertura e mantém dados somente em memória. Sete dias contados no banco. O PostgreSQL guarda somente o digest SHA-256. Enviar e revogar são operações concorrentes sobre a mesma linha; o consumo e a gravação cifrada são atômicos.
- Manter o banco como autoridade. RPC profissional verifica atestado, sessão ativa, perfil profissional, CM atual e vínculo. RPC pública verifica atestado do servidor; não recebe um id de caso. A assinatura comprova a passagem pela validação e limitação do servidor. A operação pública retorna somente disponibilidade/recebimento. As tabelas ficam em esquema privado com RLS forçada e grants mínimos.
- Aplicar limites de corpo e taxa na borda e um teto compartilhado no banco para buscas de token. A borda fica sob a assinatura de proxy existente. Os limites da Netlify por rota e IP estão disponíveis por configuração de código em todos os planos; a regra de produção exige verificação antes do uso real. [Documentação oficial](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/)
- Reutilizar cifra autenticada com AAD exclusivo. A data de cada resposta vem do recebimento, a versão do relato é imutável e o informante fica cifrado. Incorporar um campo é uma ação explícita que grava uma versão normal da Anamnese preservando a origem familiar. A operação do CM envolve a RPC de Anamnese na mesma transação para que revogação ou conflito de versão impeça a revisão. O conteúdo apresentado antes da incorporação continua restrito ao CM atual.
- Compor a seção pré-anamnese junto à Anamnese e à navegação do cadastro guiado, com estado vazio, link, revisão e mensagens acessíveis. O formulário público tem uma pergunta por passo, dica e exemplo.
- Abrir a superfície com `FFCM_PRE_ANAMNESE_ATIVADA=true` na bancada. A rota fica fechada por padrão. A ativação para dados reais depende das decisões do item 41 e de operação autorizada.

## Segunda fatia do MVP — anexos

Proposta para aprovação. Receber arquivos em depósito privado temporário com nomes internos aleatórios e sem ACL pública. Limitar inicialmente a PDF, JPEG e PNG, até 5 arquivos de 5 MiB por submissão. Conferir assinatura de formato e tamanho no servidor e manter em quarentena até verificação de conteúdo e revisão do CM. Impedir execução inline e segregar o acesso à quarentena da leitura normal. Depois da aprovação, usar a trilha de Documentos de caso e o Drive institucional privado. Propor descarte do provisório após transferência confirmada e coleta periódica de uploads órfãos ou rejeitados. Antes de implementar, aprovar ferramenta de verificação, política de descarte e retenção, limites e capacidade no plano, bem como revisão e procedimento para arquivos indisponíveis. O código textual não recebe arquivos.

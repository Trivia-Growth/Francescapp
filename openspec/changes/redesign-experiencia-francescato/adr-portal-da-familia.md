# ADR · Portal da família, backlog C prioridade 4

Defaults reversíveis confirmados pela coordenação em 02/12/2026, sujeitos à revisão do solicitante. A flag `ffcm.portal_familia.ativo` nasce desligada. O banco e a rota usam a mesma flag.

- **DEFAULT — audiência.** A rota só recebe sessão familiar ativa, para um caso selecionado com vínculo vigente. Equipe, profissional e administração mantêm seus fluxos atuais. A carteira familiar já disponível resolve zero, um ou vários vínculos antes de consultar o portal.
- **DEFAULT — feed.** Mistura somente metadados da última versão de orientação pública, documento de equipe e família ainda listado e registro publicado ou retificado do Diário com audiência familiar. Quando o registro responde a alguém, só o autor do registro respondido pode vê-lo no feed. O portal respeita a disponibilidade configurada de cada fonte. Os destinos atuais permanecem a fonte para ler o conteúdo. Compromissos citados em orientações, objetivos ou documentos já publicados continuam nesses destinos. Agenda e eventos inferidos ficam fora da projeção.
- **DEFAULT — ordem e leitura.** Páginas de 20 em ordem decrescente por data de publicação da versão, origem e ID. A primeira página gera o corte que segue no cursor das próximas páginas. GET não grava leitura do Diário. Um gesto explícito marca o caso como visto até o corte mostrado. Cada novo item tem data posterior à última marca do próprio familiar nesse caso. Sem marca, todo item visível é novo. O corte não pode estar no futuro. O maior corte prevalece em repetição ou concorrência.
- **DEFAULT — relatório.** Resumo ao consultar o bloco visível, a partir da página autorizada de objetivos públicos no Plano. Mostra descrição, estado e próxima revisão informada, quando houver. Indica a paginação da fonte e mantém links para o Plano e as seções publicadas. A projeção não gera PDF ou exportação de dados.
- **DEFAULT — equipe.** A projeção é vazia até haver publicação em fonte autorizada. Evolução a confirmar: o case manager publica nome e função com opt-in por membro. Fotos, agenda compartilhada e contato direto ficam no backlog.

## Fronteiras de confiança

- O navegador envia o caso selecionado, SID e cursor. A rota verifica a origem na ação de marcar visto e o banco valida JWT, sessão, perfil e vínculo. Revogação vale no próximo acesso com a mesma sessão, inclusive via RPC direta.
- A função lê apenas colunas necessárias à projeção. O banco aplica RLS para cada caso e avalia a audiência após escolher a última versão. A resposta tem política `private, no-store`. O feed não chama as operações usadas para ler conteúdo clínico e não registra consultas no Diário.
- A marca leva a identidade do JWT e a chave de vínculo vigente, nunca uma identidade do corpo ou da URL. Somente o próprio vínculo pode consultar ou avançar essa marca. Revogar o vínculo bloqueia seu uso. Uma nova concessão usa nova marca.
- Uma leitura agregada e uma ação de marca são auditadas como operações de portal, sem copiar texto, cursor ou informações pessoais para o evento. Negativas de perfil/vínculo são auditadas sem declarar leitura das fontes.

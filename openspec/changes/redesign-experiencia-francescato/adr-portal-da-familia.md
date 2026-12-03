# ADR · Portal da família, backlog C prioridade 4

Defaults reversíveis confirmados pela coordenação em 02/12/2026, sujeitos à revisão do solicitante. A flag `ffcm.portal_familia.ativo` nasce desligada. O banco e a rota usam a mesma flag.

- **DEFAULT — audiência.** A rota só recebe sessão familiar ativa, para um caso selecionado com vínculo vigente. Equipe, profissional e administração mantêm seus fluxos atuais. A carteira familiar já disponível resolve zero, um ou vários vínculos antes de consultar o portal.
- **DEFAULT — feed.** Mistura somente metadados da última versão de orientação pública, documento disponível com audiência de equipe e família e registro publicado ou retificado do Diário com audiência familiar. Quando o registro responde a alguém, só o autor do registro respondido pode vê-lo no feed. O portal respeita a disponibilidade configurada de cada fonte. Os destinos atuais permanecem a fonte para ler o conteúdo. Compromissos citados em orientações, objetivos ou documentos já publicados continuam nesses destinos. Agenda e eventos inferidos ficam fora da projeção.
- **DEFAULT — ordem e leitura.** Páginas de 20 em ordem decrescente por data de publicação da versão, origem e ID. A primeira página gera o corte que segue no cursor das próximas páginas. A RPC assina o cursor com o vínculo vigente e recusa alterações ou reaproveitamento em outro vínculo. Usa uma referência ativa de atestado no Vault, com domínio próprio. Se essa referência mudar, a pessoa reinicia a paginação. GET não grava leitura do Diário. Um gesto explícito marca o caso como visto até o corte mostrado. Cada novo item tem data posterior à última marca do próprio familiar nesse caso. Sem marca, todo item visível é novo. O corte não pode estar no futuro. O maior corte prevalece em repetição ou concorrência.
- **DEFAULT — relatório.** Resumo ao consultar o bloco visível, a partir da página autorizada de objetivos públicos no Plano. Mostra descrição, estado e próxima revisão informada, quando houver. Indica a paginação da fonte e mantém links para o Plano e as seções publicadas. A projeção não gera PDF ou exportação de dados.
- **DEFAULT — equipe.** A projeção é vazia até haver publicação em fonte autorizada. Evolução a confirmar: o case manager publica nome e função com opt-in por membro. Fotos, agenda compartilhada e contato direto ficam no backlog.

## Fronteiras de confiança

- O navegador envia o caso selecionado, SID e cursor. A rota verifica a origem na ação de marcar visto e o banco valida JWT, sessão, perfil e vínculo. Revogação vale no próximo acesso com a mesma sessão, inclusive via RPC direta.
- A função lê apenas colunas necessárias à projeção. O banco aplica RLS para cada caso e avalia a audiência após escolher a última versão. A resposta tem política `private, no-store`. O feed não chama as operações usadas para ler conteúdo clínico e não registra consultas no Diário.
- A marca leva a identidade do JWT e a chave de vínculo vigente, nunca uma identidade do corpo ou da URL. Somente o próprio vínculo pode consultar ou avançar essa marca. Revogar o vínculo bloqueia seu uso. Uma nova concessão usa nova marca.
- O acesso ao feed, as recusas de autorização e cada gravação efetiva da marca geram um evento mínimo conforme FR-039. A auditoria da gravação é atômica e omite conteúdo, corte e cursor. A marca continua privada na aplicação e uma repetição sem avanço dispensa novo evento de gravação. A recusa para ator sem cadastro usa `sistema.auth_nativo` como operador restrito. A validação da sessão familiar legada também gera o evento próprio da sessão, com identificador de requisição separado, inclusive em repetição sem avanço.


## Complemento aprovado em 02/12 para R6 e R7

A fotografia e as etiquetas, os próximos compromissos e os recados da equipe são publicações deliberadas para os familiares atualmente vinculados ao caso. O administrador mantém as publicações de todos os tipos. A coordenação efetiva do caso, com vínculo vigente, mantém a identidade. O profissional vinculado mantém seus compromissos e recados. A visibilidade inicia fechada. Publicar, atualizar e retirar gera auditoria sem incluir texto clínico. Registros sem publicação permanecem acessíveis pelo portal.

O nascimento já existe cifrado em `cadastro.paciente`. A projeção só o usa para calcular a idade civil de São Paulo quando a etiqueta foi publicada. Condição, modalidade e fotografia são dados próprios do recorte familiar. A agenda individual do Google e seu vínculo ao caso continuam com sua audiência, e os eventos familiares são gravados de forma explícita. Uma tabela privada guarda o conteúdo cifrado e os metadados mínimos de audiência, autoria e horário. A foto fica no envelope como miniatura WebP VP8, até 512 × 512 e 18 mil caracteres em base64. A interface usa uma URL de objeto local que é descartada ao desmontar a região.

A leitura e a manutenção usam a Edge Function `pacientes`, respectivamente em `GET /api/familiar/pacientes/:paciente_id/acompanhamento` e `PUT /api/pacientes/:paciente_id/publicacoes-familia`. A RPC valida a sessão e o vínculo, usa RLS e só aceita leitura e gravação com atestado de servidor. O Edge abre a cifra depois da autorização. O atalho de Agenda abre os próximos compromissos publicados (até 60, em ordem de início). Mensagens mostra até 35 recados publicados e a data do último retorno no Diário destinado ao próprio familiar, com acesso ao histórico do Diário. Receber um retorno e fazer a leitura são atos distintos. O Diário conserva autoria, audiências, conteúdo e o fluxo de relato de FR-008/010/013. Falar com a equipe abre o relato com o pedido de retorno marcado e aguarda a iniciativa de publicar. Chat separado e notificações de mensagens ficam fora desta fatia.

O último turno usa a rota Edge própria de #183, `GET /api/pacientes/:paciente_id/ultimo-turno-compartilhado`. A prévia usa o texto familiar da publicação vigente, com autor e instante. A recusa dessa fonte recolhe o turno em separado. A falta da rota em um servidor anterior usa estado compatível, e a falta do novo acompanhamento mantém os atalhos anteriores.


### Fronteiras do novo recorte

| Ativo e ameaça | Controle verificável |
|---|---|
| Vínculo e sessão usados em outro caso ou após revogação | A Edge associa a identidade confirmada ao pedido. A RPC confronta sessão, JWT, admissão e vínculo atual sob o bloqueio de autorização, com RLS por caso. |
| Conteúdo e nascimento acessados pelo transporte PostgREST ou outro perfil | Grants da tabela excluem os papéis da aplicação. Leitura e alteração da RPC exigem atestado da Edge com operação, caso, sessão e prazo. A data de nascimento fica no servidor e só entra no cálculo quando publicada. |
| Recados, compromissos e retornos com audiência incorreta | Visibilidade explícita na escrita, leitura do estado publicado atual e filtro do próprio relato no Diário. A trilha registra ator, ação e resultado sem copiar o conteúdo. |
| Retrato em perfil vindo de origem externa ou usado fora da audiência | A entrada aceita somente miniatura WebP VP8 com assinatura e dimensões limitadas. A Edge lê a cifra autorizada e o navegador monta e revoga a URL de objeto local. |

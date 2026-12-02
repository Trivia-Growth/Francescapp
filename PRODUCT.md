# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Supabase, Netlify e OpenRouter, com Google Drive e Google Calendar. O padrão de código é o Atendimento; referência e adaptações em [docs/projeto/referencia-atendimento.md](docs/projeto/referencia-atendimento.md). A migração do processo para OpenSpec não define versões, ambientes ou novos fornecedores.

## Users

Edilaine como case manager, equipe multidisciplinar da Francescato e familiares/cuidadores autorizados. Participação direta do paciente e profissionais externos seguem as fases e pendências registradas nas specs.

## Product Purpose

**Nome do aplicativo: FFCMApp**, confirmado em 15/10/2026. Francescato é a organização; Francescapp é o nome anterior, ainda presente em caminhos e materiais históricos.

Centralizar o acompanhamento por paciente: diário, anamneses, sínteses, documentos classificados, plano, pendências e agenda. Requisitos em [openspec/specs](openspec/specs); decisões e pendências em [docs/projeto/fundacao.md](docs/projeto/fundacao.md).

## Operating Context

Uma única função de conta por usuário: Administrador, Case Manager, Familiar ou Profissional (DF-023, 18/11/2026). Administrador cadastra nome, e-mail de login, função e método de entrada pela área Acessos. Case Manager mantém perfil-base clínico Profissional e só exerce alçada nos casos em que for responsável e possuir vínculo/habilitação aplicáveis; conta não concede carteira automaticamente. Edilaine terá administração de negócio inicial. A conta técnica individual excepcional já existente permanece separada da nova admissão interna. Sem credenciais ou identificação pessoal nas specs.

Entrada pelo Google Workspace institucional ou conta interna com senha no Supabase Auth, conforme método aprovado pelo Administrador. Convites familiares existentes permanecem; nova conta interna exige confirmação do e-mail antes de entrar com senha. Sem vínculo, Familiar recebe carteira vazia. Cada profissional mantém sua agenda na própria conta Google; a global está em e-mail compartilhado, com permissões separadas de consulta e edição. Login interno não concede OAuth de agenda. A primeira agenda terá consulta/criação/alteração/cancelamento confirmados na origem. Anexos ficam no Google Drive compartilhado institucional; identificador, raiz e organização ainda serão definidos. Família acessa somente o app.

Cadastro mínimo (16/10/2026): nome obrigatório; preferência, nascimento e contatos opcionais; familiares/responsáveis separados, sem CPF obrigatório. Para casos novos, a partir da entrega 2 da ficha do paciente (decisão de 08/11/2026), o cadastro exige nome, preferência, nascimento, ao menos um contato, situação e case manager, sem valor padrão; o mínimo vale até lá e para casos existentes ("a completar"). Áudio original deve ser apagado após confirmação da revisão, preservando o texto; falha de exclusão aparece como pendência, não sucesso.

Histórico contínuo por paciente, preservado em pausas e retomadas, sem ampliar audiências ou restaurar acesso revogado. O mesmo ambiente remoto será usado nos testes e na futura produção, somente com dados fictícios antes da liberação. A transição exige limpeza seletiva dos itens de teste identificados e conferência, preservando configurações, acessos administrativos válidos e conteúdo institucional preexistente. Isso não autoriza exclusão ou provisionamento agora.

## Brand Commitments

Identidade Francescato. As referências R1–R13 definem o layout e as cores do redesign, com base marfim, lateral oliva escura e dourado conforme os originais. R8 orienta a separação por espaço, tom e sombra suave. O gabarito vincula as escolhas visuais. O estudo funcional demonstra navegação e jornadas. [Gabarito visual](docs/auditoria-visual-2026-12/gabarito-visual.html) · [Estudo funcional](docs/auditoria-visual-2026-12/prancha-redesign.html) · [DESIGN.md](DESIGN.md)

O logo atual permanece em uso. O marketing da Edilaine é responsável pelos materiais finais de marca, incluindo vetor e fontes oficiais. Os originais, cores extraídas e limites de uso estão no [registro de identidade visual](docs/projeto/identidade-visual.md). A marca Trívia pertence à proposta comercial.

## Evidence on Hand

Projeto aprovado, proposta e mockup históricos, requisitos e cinco esclarecimentos de 10/10/2026 preservados na migração de 14/10/2026. Os blocos de informação inspirados nas R1–R13 têm origem e condições de uso rastreadas no inventário. Para dados, ações e permissões de cada audiência, usar os requisitos e decisões do OpenSpec. [Inventário de informações](openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md)

## Accessibility & Inclusion

Português brasileiro, uso prioritário no celular, leitura confortável, campos curtos, foco visível, teclado, contraste, zoom e estados além da cor. Áudio é opcional, transcrição é rascunho revisado e deve haver alternativa por texto.

## Audiência e dados

A edição do Cadastro usa `administrar_cadastro` com perfil Administrador. A nova foto de identificação fica nessa mesma seção e na mesma audiência. O retrato já publicado para a família é uma publicação de outro propósito e permanece independente, inclusive onde já é mostrado na Ficha. A área Equipe usa perfil Administrador com `administrar_concessoes`. A gestão da própria foto parte só da sessão interna confirmada. A Administração abre a foto de uma conta interna pelo controle da pessoa escolhida. A lista mantém as iniciais e não consulta imagens por linha. A foto desta fatia não consta de exportações, busca, portal ou armazenamento clínico.

## Validação e persistência

O navegador usa recorte e recodificação já existentes em miniatura WebP. A Edge limita os bytes antes de ler JSON, aceita um único quadro VP8 de dimensões limitadas, confere estrutura e recusa EXIF, XMP, outros blocos e bytes extras. O cofre existente cifra a miniatura, com escopo, alvo e revisão no contexto autenticado da cifra. O PostgreSQL mantém um único conteúdo vigente, com revisão opaca para comparar e trocar atomicamente. Remover substitui o conteúdo cifrado por nulo e preserva só a revisão necessária para rejeitar uma mutação atrasada. O retry da mesma operação não recria nem duplica foto. Não há promessa de remoção retroativa de backups.

## Fronteiras e ameaças

- Leitura cruzada: cada leitura reconfirma identidade e alçada no servidor e no banco. O alvo faz parte do atestado de operação e da cifra. A RPC e suas tabelas usam papéis/grants estreitos. Acesso direto sem atestado, sessão revogada, conta de outra pessoa e família são negativas obrigatórias.
- Escrita atrasada: o banco confere a revisão esperada antes de substituir ou remover. Um conflito pede releitura. Em linha com FR-039, a auditoria recebe consultas autorizadas e alterações confirmadas com operação, ator e alvo. Ela não recebe bytes ou endereço de mídia.
- Arquivo disfarçado: toda entrada atravessa o limite HTTP e o validador WebP mesmo quando a requisição não usa o formulário. O navegador só monta a resposta aprovada como blob WebP local e libera a URL ao mudar de conta, alvo ou tela.
- Exposição após sair: respostas privadas e não armazenáveis, nenhuma URL assinada, cache persistente ou catálogo de fotos. Sessão pendente desmonta a foto. Revogação no servidor impede nova leitura, pois não há URL de mídia reutilizável.

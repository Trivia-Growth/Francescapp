## Context

FR-002 e FR-124 separam relações, permissões e publicação. O círculo não alimenta a versão da Rede.

## Goals / Non-Goals

Registrar e listar, sem editar, publicar, convidar nem alterar contatos ou avisos.

## Decisions

- Portal e equipe usam caminhos distintos. A Edge valida origem, sessão, perfil e corpo fechado. A RPC atestada revalida sessão, caso e vínculo sob trava, com RLS forçada, sem grant de tabela para clientes.
- A autoria vem da sessão e é identificada pela conta na equipe. Nome e tipo seguem juntos no cofre com domínio próprio por caso e registro. O Portal não recebe identificadores de terceiros.
- Sem habilitação externa nesta fase. A entrada da Edge nasce desligada.

## Risks / Trade-offs

Troca de conta, caso ou envelope pode expor relações. Conferir autor e caso antes de abrir o envelope e repetir a verificação na persistência. Revogação exige nova autorização em cada operação. A prova integrada de RLS e a revisão independente ficam para a próxima etapa.

## Correção da revisão independente

- A sessão familiar dedicada pode tomar o primeiro vínculo em `FOR SHARE`. Na escrita, depois de atestar e sondar conta e vínculo sem os travar, antecipar o `KEY SHARE` da FK do paciente **antes** dessa sessão. O auxiliar privado usa a RLS de `ffcmapp_cadastro_familia_owner` e devolve somente booleano ao papel do círculo. Não concede acesso à tabela de pacientes ao círculo. O `FOR UPDATE` da revogação conflita com essa trava. Após a espera, a sessão retém a conta e a RPC confere novamente papel, conta ativa e o mesmo vínculo no caso sob `FOR SHARE`, antes de inserir.
- A carteira usa páginas de 25. O leitor de `web/api.ts` recusa acima de 1 MiB. Com nomes de até 200 unidades UTF-16, mesmo considerando seis bytes por unidade escapada, 25 nomes, tipos e UUIDs cabem em 40 KiB. A RPC busca até 26 em ordem decrescente de instante e UUID, retorna no máximo 25 e sinaliza continuação. A Edge limita antes de decifrar. O último UUID é o cursor, resolvido no banco somente sob o mesmo filtro de caso e autoria da leitura. Cada GET reautoriza a conta. O POST retorna a primeira página. Na incerteza, “Consultar novamente” só faz GET.

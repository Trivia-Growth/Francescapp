# Estado da importação da Agenda pessoal

## Retomada pelo item 62

### 28/12/2026 — aceite do cancelamento e prazo da trava Docker

O supervisor grava o instante do HUP antes de drenar. A baixa e a retomada exigem que o pedido observado tenha sido conciliado por um `exec_die` posterior ao HUP, do mesmo contêiner e execID. Resposta normal, evento anterior, evento alheio ou ausência de evento conservam a devolução incompleta. Com evidência suficiente, `cancelamento-conciliado.json` registra o pedido, contêiner, execID e instantes de HUP e `exec_die`. A posse ainda depende do inventário e da baixa final. A espera da trava de mutações tem limite de 10 s e sai com 75 sem iniciar outro cliente, mantendo pedidos e posse já registrados.

Os dois focais da corrida falharam em `e7daa910` e passaram com a correção. Passaram 17 focais inertes de bootstrap e conciliação. A preparação autorizada depois da demo e com capacidade medida ainda aguarda janela. O plano do convidado discrimina os recibos de bootstrap funcional no host, bootstrap real no convidado, egress e cancelamento. A janela de reentrega A/B permanece pendente. Nenhum disco, mídia ou convidado foi criado.

### 28/12/2026 — bootstrap independente da reentrega

O comando `agenda-reentrega.sh bootstrap <recibo-privado> <sha256-da-atestacao>` usa um manifesto de perfil `bootstrap-local` e o socket rootless da bancada. O launcher mantém o slot 3, a posse contínua, o filtro por ID e a devolução por rótulos e IDs. As publicações ficam em 127.0.0.1 nas portas 55461, 55462 e 55465. O clone começa com volume vazio e termina as sondas de API, PostgreSQL e Supavisor antes da restauração do esquema Francescapp, fixture ou troca A/B. O observador guarda apenas eventos estruturados do bootstrap, incluindo a conclusão dos três jobs efêmeros. O recibo registra a prova funcional, egress como `nao-exercitado` e a devolução separadamente.

O convidado KVM sem NIC conserva o socket rootless dedicado e a guarda de rede. `bootstrap-isolado` e `bootstrap-cancelamento` exigem o manifesto de perfil `bootstrap-isolado` com identidade do convidado. Na rodada de cancelamento, o runner observa a mutação em andamento pelo pedido, PID/início e cgroup e pelo evento do mesmo exec no daemon, antes de sinalizar o supervisor. A saída 129 e a devolução completa são controles distintos. Reads Docker e remoções dos próprios IDs têm prazo, preservando pedido e posse quando o cliente de baixa perde a resposta.

Passaram 13 testes inertes focais de bootstrap e conciliação, Biome, sintaxe e OpenSpec estrito. A bateria mais ampla ficou para depois da demo. O slot 3 funcional vai à fila após a revisão estática. Lucas autorizou o convidado para depois da demo, condicionado à devolução da bancada e à capacidade medida. Faltam disco base, mídia e atestação offline, bem como as provas operacionais de bootstrap, cancelamento e egress. Nenhum disco, mídia ou convidado foi criado nesta etapa.

### 28/12/2026 — conciliação Docker e plano da prova de bootstrap

O filtro serializa mutações por recibo. Cada pedido registra operação, alvo, projeto, workdir e instante antes de invocar o daemon. Criações recebem rótulo único. Contêineres de serviços e jobs registram o ID produzido em `cidfile`. A baixa e a retomada conciliam um pedido interrompido só após drenar o cgroup, conferir o mesmo daemon e cruzar o evento terminal com inventário e identidade. A recusa síncrona comprovada fica separada da resposta perdida. Sem correlação suficiente, o pedido e a posse permanecem e a devolução fica incompleta. O diário registra IDs, ações e códigos, sem argv ou conteúdo do comando.

Passaram 55 focais locais, Biome, sintaxe dos wrappers, OpenSpec estrito e diff-check. Os focais incluem perda de resposta, eventos alheios ou incompletos, recusa terminal, job efêmero e a conciliação pela função de baixa com o daemon dublado. A retenção de eventos é limitada. Pedidos legados sem identidade e operações sem evento terminal comprovável exigem baixa externa específica, autorizada pela coordenação. O ensaio com o CLI real ainda para antes de iniciar PostgreSQL. O bootstrap completo e a corrida com Docker real exigem autorização e o convidado dedicado sem NIC. O plano de preparo está em `reports/francescapp-revisoes-117-118/plano-agenda-convidado-sem-nic.md` no diretório de relatórios da coordenação. A demo tem precedência. Nenhum convidado foi provisionado ou iniciado.

### 28/12/2026 — fronteira isolada e aborto da reentrega

O recorte segue com o TAR de `b616c64c`, no mesmo clone e sem abertura da oferta. A alternativa do parecer usa um convidado dedicado sem NIC no hipervisor, sem encaminhamento do host e com daemon rootless próprio. Materializar previamente o checkout, as ferramentas, o TAR, o cache e as imagens por mídia offline. O operador atesta a configuração do hipervisor e o `machine-id` antes de selar o manifesto com `"vm": {"machineId": "<32 hex>", "isolamento": "hipervisor-sem-nic"}`. No convidado, o runner confere inicialmente só loopback, recusa uplinks e rotas IPv4/IPv6, e fixa o socket em `/run/user/<uid>/agenda-isolada/docker.sock`, em diretório privado. A identidade registrada inclui boot, inode, PID e início do daemon. O isolamento do hipervisor exige evidência do operador. A VM atual tem interfaces ativas e não oferece um convidado preparado com esse socket e os insumos offline. Antes de reservar a janela, conferir o lançamento sem NIC nem canal de encaminhamento, negativos IPv4, IPv6 e DNS, ausência de pull e positivos locais de API, PostgreSQL e Supavisor no convidado.

O supervisor grava a reserva do slot antes de lançar o escopo e passa a trava física no descritor 9. A atualização do `.dono` conserva escopo, recibo e worktree e omite PID para o limpador legado. Usar somente o checkout revisado no convidado. A retomada pode drenar o escopo anunciado no recibo antes de existir clone. Com clone registrado, exige a posse correspondente. O prazo do escopo é de 900 s. A baixa trata HUP, INT e TERM e exige cgroup vazio antes do inventário final. O filtro persiste cada mutação antes de invocar Docker e registra sua conclusão, IDs criados e imagem quando aplicável. Pedido sem confirmação conserva o recibo e a posse, sem marca de devolução. Se o daemon ou o boot mudou, a recuperação automatizada recusa.

O catálogo offline do CLI 3.4.0 exige as cinco imagens vistas antes da subida e as de Realtime e Storage, usadas pelos jobs do banco fresco mesmo com esses serviços excluídos. A sonda usa o CLI real, barra a criação e a conexão de sockets e usa Docker dublado até a primeira chamada `create → cp → start` do PostgreSQL. Verifica `--health-start-interval 1s`, já aceito pelo filtro, e reprocessa o argv com ID imutável e `--pull=never`. Os jobs após a conexão com o banco têm fixtures derivadas da fonte fixada. Seus eventos no daemon e a corrida com pedido em trânsito no daemon real ainda exigem a bancada isolada. [Catálogo do CLI 3.4.0](https://github.com/supabase/cli/blob/v3.4.0/apps/cli/src/shared/services/Dockerfile) · [Jobs do banco fresco](https://github.com/supabase/cli/blob/v3.4.0/apps/cli/src/command-internal/db-bootstrap/db-setup.ts#L491-L570)

O lançador foi exercitado com cgroup real e processos inertes na negociação, antes do atestado, após publicar um start dublado e durante A e B. A interrupção drenou a unidade e liberou a trava física. O pedido dublado sem resposta impediu a comprovação da baixa. A publicação da unidade registra `InvocationID`. Ficam diferidos os tempos iniciais dos demais processos, campos separados para causas de sonda e baixa e a medição da janela estimada em 10–12 min.

Passaram 48 testes focais de reentrega e slots pelo semáforo local, TypeScript focal em modo estrito, Biome, sintaxe Bash/dash/Python, OpenSpec estrito e `git diff --check`. Revisão estática e prova operacional no convidado seguem pendentes.

### 28/12/2026 — admissão, identidade e devolução da janela

Registro anterior à alternativa de VM dedicada.

Usar o caminho absoluto de `scripts/paridade-edge/agenda-reentrega.sh executar <recibo-privado> <sha256-da-atestacao>` no checkout revisado. O launcher estático rejeita `LD_*`, `DOCKER_*` e `SUPABASE_*` herdados, limpa o ambiente antes do Bash e fixa HOME, travas, executáveis e socket Unix rootless. O Supabase CLI recebe `--workdir`, projeto e rede do clone por chamada. O fluxo chama diretamente `pilha.sh`, sem pnpm no runtime. A instalação Node offline permanece preparo externo pelo lockfile. A atestação confere a instalação e o loader permite só fontes do Git e dependências inventariadas.

O recibo `0700` recebe `atestacao.json` `0600`, com `sha` e `arvore` do adaptador, `tar`, `lockNode`, `dependenciasNode`, `cacheDeno`, `binarios` (`busybox`, `node`, `docker`, `supabase`, `deno`, `strace`) e `imagens` por referência, com `id` `sha256:` e `plataforma`. `cache-deno-origem` é a árvore offline aprovada, copiada e conferida separadamente para A e B. O TAR continua sendo o de `b616c64c`. As imagens dos serviços e dos jobs efêmeros entram no plano antes da janela. A criação usa ID imutável e `--pull=never`, carimba a posse nos jobs e recusa `pull` explícito. [Resolução de imagens do Supabase CLI 3.4.0](https://github.com/supabase/cli/blob/v3.4.0/apps/cli/src/command-internal/docker-image-resolve.ts)

O executor e o peer real do socket precisam estar no mesmo namespace de rede dedicado, diferente do host, inicialmente só com loopback e sem rota de saída. A guarda verifica a identidade e a rede nas transições. A unidade systemd do usuário cobre subida, status e A/B, com baixa supervisionada fora do cgroup. A posse, o diretório e os IDs permanecem após baixa recusada. A retomada autorizada é `agenda-reentrega.sh retomar-baixa <mesmo-recibo> <mesmo-digest>`, pela mesma trava e sem nova subida. O encerramento confere contêineres, redes e volumes registrados, inventário e portas antes de liberar o slot.

Contraprovas inertes em `6ec2f6da` confirmaram execução de `BASH_ENV`, perda da posse, admissão de socket/cache/imagens sem atestação e escopo vivo após abortar antes do atestado. Passaram 42 testes focais com cgroup real, processos inertes e Docker dublado, além de TypeScript focal, Biome, sintaxe dos scripts, OpenSpec estrito e diff-check. A política de rede foi exercitada com dados fictícios. A VM atual recusou a criação de um namespace de rede pelo usuário comum. A janela exige preparar e validar um namespace e daemon isolados antes da execução real. Revisão estática e ensaio conectado pendentes. Ficam diferidos `InvocationID`, tempo inicial dos PIDs, códigos separados de sonda e baixa, inventário da plataforma do host, hashes dos utilitários-base e tempos por etapa.

### 28/12/2026 — isolamento da subida além da sessão Linux

A subida usa um escopo transitório e exclusivo no cgroup v2 do usuário. O adaptador atesta o cgroup antes de executar o Supabase CLI, interrompe o escopo a partir da baixa e exige ausência de processos mesmo se eles criaram outra sessão. A guarda de admissão exige o gerenciador de usuário do systemd. O adaptador confirma o projeto vazio antes de subir, só seleciona recursos com o rótulo exato de projeto e confere também o workdir dos contêineres. Registra IDs antes da remoção e confere que desapareceram. Para esta execução, o runner delega a baixa ao adaptador e propaga a falha se a posse for recusada. [Rótulos do Supabase CLI 3.4.0](https://github.com/supabase/cli/blob/ac6b3b6b68d76e1a70d5f9b0073fea7524b80374/apps/cli/src/command-internal/docker-ids.ts)

A contraprova inerte falhou em `62e1eb41`, que aprovava a devolução com um descendente vivo em outro SID. Passaram os 36 testes de Agenda e slots com processos inertes e dublês, a checagem de tipos focal, Biome, a sintaxe dos scripts, OpenSpec estrito e diff-check. A janela conectada e a revisão estática seguem pendentes. O ensaio continua limitado ao artefato `b616c64c` e a duração de 10–12 minutos segue como estimativa.

### 28/12/2026 — baixa da sessão de subida interrompida

O adaptador publica a sessão própria da subida antes de chamar o script da pilha. A baixa cancela um início ainda pendente, sinaliza apenas os grupos da sessão registrada e espera o fim dos processos. O recibo final exige essa sessão encerrada, além da remoção do diretório, dos processos da sonda, dos sockets e da igualdade dos inventários.

A contraprova com um descendente fictício sem socket reproduziu a aprovação indevida em `a66f6cc9`. O adaptador corrigido recusa enquanto o descendente estiver vivo e aceita após a baixa. Passaram 14 unitários, TypeScript focal, Biome, sintaxe dos wrappers, OpenSpec estrito e diff-check. Nenhuma pilha ou Docker foi executada. Revisão estática e janela conectada de 10–12 minutos estimados seguem pendentes.

### 28/12/2026 — contraprovas de reentrega após revisão do adaptador

As sondas locais exigem código público do callback, state válido com cookie ausente ou de outra finalidade e controle positivo de conexões a Auth e Supavisor no mesmo trace. A fixture de consentimento institucional recebe apenas configuração OAuth fictícia com ambas as ofertas fechadas. A Administradora deve obter o diagnóstico institucional e a recusa do handler, e a RPC deve devolver `42501 CONSENTIMENTO_ESPELHO_RECUSADO` sob o executor após o controle positivo de autorização. O snapshot inclui fingerprints por registro da inscrição baixada, do refresh e das contas e compromissos privados. Após a retirada e desconexão, só as mudanças autorizadas do titular são aceitas. O recibo de devolução exige registro do clone antes da subida, remoção do diretório e fim dos PIDs e do grupo registrados.

Passaram 13 unitários, a checagem de tipos focal, Biome, sintaxe dos wrappers, OpenSpec estrito e diff-check. Em cópias temporárias, remover as guardas de envelope do consentimento, do trace positivo, da preservação do refresh alheio e do registro obrigatório de baixa fez as quatro contraprovas falharem. A revisão estática independente e a execução conectada seguem pendentes. A janela continua estimada em 10–12 minutos. O atestado do cache Deno efetivo e das imagens usadas segue como observação do parecer fora deste ajuste. O artefato continua fixado em `b616c64c`.

### 28/12/2026 — adaptador de reentrega local preparado para revisão

O adaptador em `scripts/paridade-edge/agenda-reentrega.sh` fixa o artefato em `b616c64cffa241000b71075279ca44674a5eb080` e confere o TAR contra o manifesto e a árvore do candidato. A prova usa um clone, migrations aplicadas e anotadas uma vez, dois processos filhos Deno, callback a frio, intervalo com conexão recusada no mesmo endereço, comparação de snapshots e sondas no cliente D8 sentinela e num novo. Após as comparações, exige retirada e desconexão próprias e comprova a devolução. O retorno legítimo legado fica coberto pelo focal do candidato, pois a flag legada fica fechada neste ensaio.

O lançador reserva o slot 3 e chama `pilha rodar plano` uma vez. O digest pertence ao candidato fixado acima, e o SHA do adaptador acompanha o recibo. A janela estimada continua em 10–12 minutos. Os seis unitários iniciais passaram, assim como Biome, a checagem de tipos focal, a sintaxe dos wrappers, o Deno em cache congelado e a validação OpenSpec estrita. A linha de comando vigente está na entrada de admissão acima. Reentrega no provedor hospedado, Auth remoto e entrega assíncrona `pg_net` ficam fora do ensaio.

### 28/12/2026 — classificação do callback antes das dependências

Sobre `68a8000c`, um callback com marcador pessoal ou sem finalidade inequívoca é recusado sem construir dependências. A seleção de outra finalidade exige método, state único e cookie correspondente bem formado. A autenticação criptográfica do cookie continua no handler da finalidade selecionada. O controle de compatibilidade usa assinatura legada, cookies simultâneos e um único state válido. As regressões também cobrem marcador sem cookie, cookie malformado, mistura e alvo incompatível.

Biome, OpenSpec estrito e diff-check passaram. Focais, typecheck e M2 aguardam a bancada dos casos da Edilaine (162). Depois das focais e do typecheck, repetir apenas os dois modos M2 em clones descartáveis seriais, conforme a revisão da composição e o roteiro abaixo. Os insumos de SQL permanecem iguais.

### 28/12/2026 — composição local hospedada preparada

Sobre `f6cc87b6`, ingressos assinados da Edge dedicada são conferidos pela URL original. O caminho hospedado usa alvo, identidade efetiva e TLS do conector por pedido antes de consultar Auth. A releitura da inscrição ocorre antes e depois de consumir o state pessoal, e o subject do ID token só é exigido após a troca com PKCE. A seleção de abertura e a regra de concorrência de Auth/domínio continuam pendentes do dono. A composição publicada permanece sem seleção, com oferta fechada. Nenhum DDL ou grant mudou.

As focais de importação, política hospedada e conector Supavisor e as regressões de borda aguardam a liberação após a carga dos casos da Edilaine (162, fase 2), assim como o typecheck. Reaproveitar o SQL de `2fb6519d` se a ordem e os insumos continuarem iguais. O M2 conectado de `f6cc87b6` teve saídas zero, quatro e sete marcas, com devolução de ambos os clones. Recibo `/tmp/agenda62-m2marca-f6cc87b6.XXFDNPJZ/recibo.md`. Se a revisão confirmar impacto no caminho conectado, repetir só M2 sob o roteiro abaixo, um clone por modo afetado e em série. A troca da borda dedicada é compartilhada pelos dois modos. Esperar quatro marcas e negativa exata sem marca, sete marcas com o espelho e as duas devoluções completas. O callback hospedado tem provas com dublês e permanece fechado para uso conectado.

### 28/12/2026 — SQL aprovado, M2 com marca preparado

Recibo SQL de `2fb6519d` em `/tmp/agenda62-fonte-2fb6519d.fL9CLbcb/recibo.md`. Rodada serial única de 11h41min06 a 11h48min15 BRT, exit 0, focais 2/2 e base restaurada com 101 migrations e 51 provas. Marcas 17/7 nos focais e 16/7 na base, com inventários conferidos. OIDs, donos e ACLs da estável e da fonte iguais antes/depois do DDL no mesmo clone focal. Clones baixados, `ffcm-pg` preservado e travas devolvidas.

O M2 com marca consulta `evidencias` no primeiro cliente do Supavisor, antes da baixa. Exige inscrição ativa, trio preparado e as cinco garantias. `m2` sem marca continua exigindo `SEM_EXCLUSAO`. Após a baixa, ambos os clientes verificam a recusa de `evidencias` e das demais ações protegidas e preservam a manutenção. Nenhuma janela conectada foi executada para este delta.

Modo seco em Node 22.23.5 com sockets e HTTP bloqueados: `M2_SECO_OK` confirmou a negativa exata no modo sem marca, somente `evidencias` com marca e nove contraprovas (três campos do trio, cinco garantias e inscrição inativa). Importação inerte, sintaxe Node/shell, Biome focal, OpenSpec estrito e diff-check passaram. Sem uso das vagas de JS/testes.

Próxima janela, após revisão e autorização local: usar Node 22.23.5 e Deno 2.9.8 offline com egress limitado ao loopback. Confirmar capacidade, trava, dono, contêineres e portas 55461–55480 livres. Executar no checkout limpo:

```sh
FFCM_PILHA_FORCAR=0 FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 FFCM_INTEGRACOES_REAIS_LOCAL=0 \
  scripts/local/guarda-local.sh pnpm run pilha rodar plano -- \
  scripts/paridade-edge/agenda-importacao-integrada.sh m2-espelho
```

Exigir exit 0 e sete marcas: `AGENDA_M2_OFERTA_FECHADA_OK`, `AGENDA_M2_FONTE_COM_MARCA_OK`, `AGENDA_M2_REVOGACAO_AUDITADA_OK`, `AGENDA_M2_POOLS_E_RPCS_OK`, `AGENDA_M2_MANUTENCAO_PRIVADA_SEM_REFRESH_OK`, `AGENDA_PILOTO_EXCLUSAO_APOS_LIMPEZA_OK` e `AGENDA_PILOTO_DESPACHO_POOLS_OK`. Antes da fase institucional, exigir 503 nas ações de oferta, manutenção positiva e zero chamadas ao dublê. Na fase institucional, exigir exclusão de T preservada, criação e compartilhamento de C+ e retirada seletiva da ACL na baixa, C0 sem materialização e C− fora da fila. Registrar saída e devolução do slot. Para a contraprova conectada sem marca, executar o mesmo comando com `m2` em outra pilha descartável, em série, e exigir as quatro marcas M2 anteriores e a recusa `42501 AGENDA_IMPORTACAO_SEM_EXCLUSAO` antes da baixa.

A ponte entrega à Edge local somente o envelope cuja fila pg_net foi revertida. Entrega assíncrona real do pg_net, pools remotos, Auth e oferta hospedada continuam fora da evidência.

### 28/12/2026 — contraprovas da fonte preparadas após revisão

Sobre `dbdc7201`, a matriz agora observa o bloqueador nas duas ordens do vínculo fictício pelo gatilho e na reserva do diário após a fonte. Confere commit e releitura do vínculo, recusa por resíduo ou `SEM_DESPACHO` conforme o caso e limpeza limitada à fixture. O inventário pós-DDL exige ACL exata, filiações efetivas e grants de tabela/coluna de todo o recorte privado do espelho. O dono do espelho lê a fila conhecida sob RLS antes da negativa sob executor. A comparação imediatamente antes/depois do novo DDL precisa do mesmo clone, conforme 1.12.5. A checagem da referência continua antes das migrations.

Validação estática em Node 22.23.5: diff-check, sintaxe dos dois wrappers, OpenSpec estrito, ordem de 359 migrations e igualdade das 16 marcas da prova SQL. O seletor do delta isolado aponta a importação. Reconferir o delta e usar a chamada explícita das duas suítes abaixo somente na janela autorizada. Aceite pendente: saída zero, 2/2 focais, inventário e restauração registrados nos três clones, 101 migrations e 51 provas na base, 17 marcas no seletor de importação e 16 na base (corte anterior apenas no focal) e sete do espelho em ambos. `FONTE_TRAVAS` e `RLS_ISOLADA` só são emitidas após os novos controles. Sem banco ou M2 nesta rodada.

### 28/12/2026 — fonte de exclusão preparada para revisão local

Base `93477593` sobre `d3ed5e98`. A migration `20261228110000_agenda_fonte_exclusao_piloto.sql` liga apenas a fonte privada ao trio da fila. READ COMMITTED, fila → diário e releitura de resíduos. A RPC estável preserva o contrato e a manutenção. A prova positiva usa apenas fixture no clone. Uma inscrição válida com o trio isolado muda o comportamento da RPC mesmo com a oferta da Edge desligada. O alvo persistente fica sem inscrição hospedada ativa até decisão de corte.

Recibos anteriores conferidos. SQL 2/2 em `83fd0a14` e M2/espelho 6/6 em `93477593`. Validação do delta em Node 22.23.5: passaram a sintaxe shell, diff-check, OpenSpec estrito, verificador de ambiente, ordem de 359 migrations, cinco focais inertes do verificador de migrations e 12 focais inertes da ponte cron e da política hospedada. O seletor estático apontou importação e espelho. A execução de SQL e pilha deste delta continua pendente.

Próximo passo é revisão independente do diff em relação a `93477593`, seguida de janela local autorizada em série. Executar `FFCM_BANCO_PARALELO=1 scripts/local/guarda-local.sh pnpm run verificar:banco scripts/testar-agenda-espelho-producao-local.sh scripts/testar-agenda-importacao-producao-local.sh` e conferir a base automática. Exigir `AGENDA_IMPORTACAO_BASE_SEM_INSCRICAO_OK`, `AGENDA_IMPORTACAO_FONTE_TRIO_OK` e `AGENDA_IMPORTACAO_FONTE_TRAVAS_OK` além das marcas anteriores. O runner de importação terá 17 marcas no focal e 16 na base, e o espelho mantém sete. O ajuste do M2 conectado proposto no desenho depende de revisão própria. Auth, oferta, composição hospedada e inscrição persistente continuam fora da etapa. Gate local do pedido familiar segue em sua frente.

### 28/12/2026 — runner da exclusão após M2 e do despacho preparado localmente

Sobre `83fd0a14`, modo `m2-espelho` com fixture dedicada (T, pessoa 0) e releitura do trio e do `xmin` em conexões independentes. Inscrição e isolamento no mesmo commit, baixa auditada em outro, limpeza privada do titular e da conta fictícia de C0 (pessoa 4), troca da concessão e retomada com fila de T intacta. C+ (pessoa 2) usa o vínculo fictício existente, calendário e ACL verificáveis no dublê. C0 deve descansar, C− (pessoa 5) fica inelegível. A ponte lê o pedido do cron, reverte a fila pg_net antes do envio e encaminha à Edge local. O dublê exige intenção iniciada de C+ já visível e fila ainda travada durante a mutação. O segundo disparo retira apenas a ACL de C+, depois de revogar seu acesso fictício. O modo M2 segue disponível.

Revisão de `912cd1c9`: a contraprova exige ausência de EXECUTE na assinatura exata de `agenda_importacao_isolar_teste(uuid,uuid,uuid)` para o login do Supavisor local e para o executor do espelho. A invocação usa o trio original e exige SQLSTATE 42501 com a mensagem de privilégio da função ou do esquema, conforme o USAGE observado. As negativas de SET ROLE permanecem. A invocação externa fixa `FFCM_PILHA_FORCAR=0` antes da reserva, além do preflight e da recusa no filho.

Recibo SQL de `83fd0a14` conferido em `/tmp/agenda62-banco-83fd0a14.mfjh5PJ1/recibo.md`. A execução de 09h36min46 a 09h40min29 BRT saiu 0, 2/2, com 100 migrations e 51 provas. Conferidas 14 marcas da importação no seletor (13 na base, sem corte de OID), sete do espelho em ambos e as marcas de diário primeiro, exclusão primeiro, despacho concorrente e exclusão durável. Aplicável aos mesmos insumos SQL, que seguem idênticos.

Validação do delta e da declaração separada de ambiente em Node 22.23.5, entre 10h23 e 10h25 BRT. Saída 0 em `verificar:ambiente`, `verificar:rapido` (lint, tipos e 358 migrations), OpenSpec estrito, lint e tipos focais, sintaxe shell e diff-check. Passaram 12/12 focais inertes da ponte do cron e da política de importação hospedada. As duas variáveis foram declaradas vazias no exemplo e as negativas pelo Supavisor seguem para a execução conectada.

Checagens locais entre 10h11 e 10h15 BRT em Node 22.23.5. Passaram os dois focais inertes da ponte cron, tipos e Biome focais, sintaxe shell, OpenSpec estrito e diff-check. As guardas recusaram a execução sem pilha (75) e alvo fora de loopback (77). `pnpm run verificar:rapido` saiu 1, com lint, typecheck e 358 migrations aprovados. O verificador de ambiente apontou `FFCM_AGENDA_IMPORTACAO_HOSPEDADA` e `FFCM_INTEGRACOES_SIMULADAS` ausentes do catálogo e do exemplo, já referenciadas no commit-base. Configuração fora deste recorte. O seletor estático indicou as duas suítes da Agenda.

Próximo passo é reconferir o delta do parecer e abrir janela de 8–12 minutos pelo coordenador, após duas amostras de capacidade e conferência de slot 3 livre, trava, contêineres e zero sockets em 55461–55480. Usar Node 22.23.5, Deno 2.9.8 com adaptador `DENO` offline (`--cached-only --frozen` no `run`) e egress bloqueado onde disponível. Se o slot ou fixture recusarem, registrar a saída e interromper. O runner exige lote Plano descartável do worktree, rótulo do contêiner na migração e API/banco/Supavisor/Edge/dublê do slot (55461/55462/55465/55466/55468).

```sh
FFCM_PILHA_FORCAR=0 FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 FFCM_INTEGRACOES_REAIS_LOCAL=0 \
  scripts/local/guarda-local.sh pnpm run pilha rodar plano -- \
  scripts/paridade-edge/agenda-importacao-integrada.sh m2-espelho
```

Exigir saída zero com as quatro marcas M2 (`AGENDA_M2_OFERTA_FECHADA_OK`, `AGENDA_M2_REVOGACAO_AUDITADA_OK`, `AGENDA_M2_POOLS_E_RPCS_OK`, `AGENDA_M2_MANUTENCAO_PRIVADA_SEM_REFRESH_OK`) e `AGENDA_PILOTO_EXCLUSAO_APOS_LIMPEZA_OK` e `AGENDA_PILOTO_DESPACHO_POOLS_OK`. Registrar SHA, horários, projeto/slot, migrations, isolamento e papéis, contagens e estados por pseudônimo, além da baixa do projeto próprio, sockets, trava e temporários. A execução conectada permanece pendente, inclusive confirmação da fixture e instrumentação de diário/fila. A ponte deixa pendente a entrega assíncrona pg_net. Google real, fonte transacional hospedada, filiações/renovação física dos pools remotos, snapshots antigos e mudanças de Auth/domínio posteriores à leitura seguem fora da evidência. Ofertas privadas fechadas e 1.12.2/1.13 abertas.

### 27/12/2026 — 1.12.2 em reconferência após revisao-agenda-exclusao

Sobre 1f5b7672, só prova SQL, exigências do runner de importação e OpenSpec. A preparação da fila tem commit independente. A espera atribuída ao despacho depende agora de proximo sob executor. A matriz exige as duas ordens do diário, releitura externa após isolamento e baixa em commits distintos e outra concessão vigente antes da marca de durabilidade. Produto, migration 20261223210000, Drive e M2 preservados.

Somente conferência estática de shell, seleção, marcas, OpenSpec estrito e diff. SQL ainda sem execução. Após revisão reservar 5 a 8 minutos para `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` em série, 2/2 e exit 0, base automática com 100 migrations e 51 provas. Exigir 14 marcas da importação no seletor, 13 na base sem CORTE_OID, sete do espelho nos dois. Às marcas DESPACHO_CONCORRENTE e EXCLUSAO_DURAVEL somam-se AGENDA_IMPORTACAO_DIARIO_PRIMEIRO_OK e AGENDA_IMPORTACAO_EXCLUSAO_PRIMEIRO_OK. M2 com a limpeza privada e despacho pelos pools ficam para janela posterior. Oferta hospedada fechada.

### 27/12/2026 — 1.12.2 preparada para revisão

Decisão e3477 de Lucas limitada à conta fictícia durante teste e limpeza. Reserva local 20261223210000 após 20261223203000 e as versões 117/118 conferidas. Preservados 2f4fe485 (M2, corte) e e06d3dd1 (Drive). Sem nova prova conectada. Oferta hospedada fechada.

Node 22.23.5, Deno 2.9.8 offline, 18/18 focais do despacho e política hospedada sob guarda. O seletor indica espelho e importação. SQL preparado, sem execução. Após revisão reservar 5 a 8 minutos para FFCM_BANCO_PARALELO=1 pnpm run verificar:banco, 2/2 e base automática, exigindo também AGENDA_IMPORTACAO_EXCLUSAO_DURAVEL_OK e AGENDA_IMPORTACAO_DESPACHO_CONCORRENTE_OK. A segunda prova exige espera observável pelo despacho em dblink. Revalidar M2 e despacho com dublê em janela posterior. Nenhuma liberação hospedada ou retirada da exclusão nesta etapa.

### 23/12/2026 — 1.13, plano válido e M2 preparados

Em `63beab2d`, verificar:banco serial passou 1/1, dez marcas no seletor, nove na base, 99 migrations e 51 provas, exit 0. O plano anterior usava sessão ausente, portanto essa evidência não confirma a nova contraprova positiva. O produto e as migrations permanecem idênticos. Ao expandir as duas novas inclusões de sessão e retirar o comentário de cabeçalho, agenda_importacao_producao.sql coincide byte a byte com a versão ensaiada.

Preparadas a sessão válida no mesmo PREPARE e a recuperação M2 em modo separado do runner. Node 22.23.5, Deno 2.9.8, Biome e TypeScript estrito focais, sh -n, OpenSpec estrito e diff-check. Seletor exclusivo da importação. Não foram executados SQL, pilha, Edge ou navegador nesta preparação.

Próximos passos após revisão — janelas A e B do desenho 1.13, separadas e sob autorização. A oferta permanece fechada. Não há evidência de renovação de pools reais, mudanças posteriores ao snapshot nem exclusão durável do espelho.

### 23/12/2026 — 1.12.4, histórico da preparação

Em `91853fb5` o seletor passou 1/1, base automática com 99 migrations, 51 provas e seis marcas, exit 0. Essa evidência antecede a correção na migration local ainda inédita `20261223203000`. Versões anteriores preservadas. A revisão independente apontou a colisão entre implantação e evento. O contrato agora exige `revisaoDeploy` separada, sem fallback. A oferta hospedada segue fechada e sem fonte de exclusão.

Com Node 22.23.5 e Deno 2.9.8, sob com-vez-js.sh, passaram Biome focal, Vitest dos três arquivos da importação (83/83), tsc estrito focal, deno check --cached-only --frozen da Edge agenda-google e contrato hospedado e verificar:migrations (357 versões). OpenSpec estrito válido. Os focais comprovam a projeção das revisões com dados fictícios. Não executamos SQL, Edge/PG ou navegador nesta revisão.

Próximo passo após leitura independente e nova janela — `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco`, seletor exclusivo da Agenda. Exigir dez marcas no seletor, nove na base automática (corte do OID apenas no seletor), persistência de v1 e v2 via loopback, negativa hospedada e os três conflitos observáveis do desenho 1.12.4. Seguem pendentes mudanças de Auth/domínio após o snapshot, filiações reais dos pools, exclusão durável e recuperação por avanço. Não ampliar grants nem abrir o alvo.

### 23/12/2026 — 1.12.3, histórico da preparação

Base `cdc88f9b`. Reservada `20261223203000_agenda_importacao_administrada.sql` após conferir as branches locais dos itens 117 e 118. Migrations anteriores intactas. Contrato e limites no desenho 1.12.3. O caminho hospedado permanece desligado e sem composição. A fonte privada de exclusão devolve NULL. Não há mudança no espelho, Vault ou login D8.

Node 22.23.5 e Deno 2.9.8. Sob com-vez-js.sh passaram Vitest focal de agenda-google-importacao, restricao e hospedada (82/82), TypeScript estrito focal e Deno check --cached-only --frozen de agenda-google e do módulo hospedado. Ordem estática de 357 migrations e seleção exclusiva de testar-agenda-importacao-producao-local.sh. Os focais exercitam TypeScript com dublês. Nenhum SQL aplicado ou executado.

Próximo passo 1.12.4 — revisão independente e, sob nova janela, banco seletivo em série e referência restaurada, exigindo as cinco marcas prévias e AGENDA_IMPORTACAO_FONTE_ADMINISTRADA_FECHADA_OK. Depois, nova prova Edge/PG. Evidências de 11a288ca e 2d786f6d continuam históricas. A exclusão durável de 1.12.2 permanece pendente. Não abrir a oferta nem atribuir a trilha à execução real.

### 23/12/2026 — 1.12.1, política hospedada isolada

Merge local `566c61c0` de `d3ed5e98` sobre `79d8dbd5`, sem conflitos. O #380 mudou somente comentário em .env.example, web/index.html, web/main.ts, web/public/convite-familiar/tela.js e web/entrada-familiar-visivel.test.ts. Nenhuma mudança de SQL, lock, Edge ou roteiro da Agenda nesse merge. O build e a evidência Chromium anteriores são históricos.

`autorizarImportacaoHospedada` está fora da composição publicada. Somente a fixture injeta alvo, destino e leitura administrativa. Sem esses dados ou sem o opt-in próprio, a decisão é negativa. A rota continua local. Extraída a conferência comum de titular e acrescentada à primitiva compartilhada de assinatura a opção de exigir só prefixo. Chamadores existentes mantêm a compatibilidade. Nenhuma migration, alteração do espelho, flag instalada ou acesso externo. A reserva `20261223193000` do item 118 permanece livre desta frente.

Sob com-vez-js.sh, Vitest focal de agenda-google-importacao, restricao, hospedada e assinatura-proxy passou 88/88. Depois do reforço da URL bruta e primeiro acesso, apenas hospedada foi reexecutado, 9/9. TypeScript estrito focal e Deno check --cached-only --frozen da função e do módulo passaram. A trilha de inscrição e revogação existe apenas em memória no teste. As negativas de versões usam entradas simuladas. Nenhum novo ensaio de banco, Edge conectado, build ou navegador.

Bloqueador 1.12.2 — não há fonte de exclusão durável no espelho. Aprovar antes a política para o titular fictício e verificar a compatibilidade do destino bruto recebido pela Edge. A seguir, revisar integração da fonte de identidade, concessão, auditoria e isolamento no banco e no servidor, com provas conectadas e revisão independente. A decisão isolada não autoriza publicação.

### 23/12/2026 — bancada aprovada no recorte exercitado, alvo hospedado fechado

Produto de `11a288ca` sobre `19e58c55` preservado em `2d786f6d` (somente quatro arquivos de prova). Node 22.23.5 e Deno 2.9.8. Recibos locais conferidos, sem repetição nesta preparação.

- `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` em `11a288ca` saiu 0, 1/1, referência restaurada com 98 migrations e 51 provas. Cinco marcas, inclusive M1 nas duas ordens, espera e 42501. Conferidos privilégios da RPC e tabelas, recusa após revogação e lista preservada. O teste reverte a revogação antes de desconectar. Falta isolar a verificação de RLS forçada da ausência de grants em 1.11.2.
- `agenda-importacao-integrada.sh edge` em `11a288ca` saiu 0 com seis marcas, inclusive sessão expirada e revogada durante aceite, login sem SET recusado e manutenção com oferta desligada. `chromium` em `2d786f6d` saiu 0 com dez marcas, build de 167 arquivos, manifesto `42a4e772`. Subject divergente pediu nova autorização, o titular importou e a segunda sessão ficou sem oferta. HTTP 403 com zero Calendar no aceite alheio e contagens SQL 1/0. Google simulado em ambos.
- 1.11.3 continua aberta para perda de sessão no callback conectado, recuperação completa após revogação efetiva da inscrição e nova revisão independente. Sem comprovação de auditoria administrativa, 390/1440 ou integração externa.

Próximo passo em 1.12 é revisar o corte proposto no desenho, sobretudo o intervalo da RPC original, isolamento do espelho, fonte do subject e trilha mínima. Lucas indicou o ambiente atual. O destino hospedado continua bloqueado no código e no banco. Sem inventário remoto atualizado, autorização de janela, publicação ou alteração de configuração nesta etapa.

### 23/12/2026 — ligação restrita em bancada (1.10)

Sobre `163a1d5d`, a rota usa inscrição administrada e revogável, state e comprovante vinculados e entrada transacional restrita. A migration local `20261223130000` fica acima da reserva `20261223121700` do item 117. Não há inscrição padrão, gestão no Portal ou liberação de produção. A instalação da nova RPC substitui o acesso do executor à anterior. A fixture fornece o subject conhecido do dublê, sem prova de identidade Google real.

Na worktree com Node 22.23.5 e Deno 2.9.8, `scripts/local/com-vez-js.sh pnpm exec vitest run netlify/functions/_shared/agenda-google-importacao{,-restricao}.test.ts supabase/functions/_shared/agenda-google-importacao-{oauth,leitura}.test.ts` passou 79/79. Inclui retorno com assinatura fictícia e subject correto, trocado e ausente, sessão expirada, concessão divergente ou revogada, origem errada, troca de inscrição após prévia, perda de autorização no refresh antes do Calendar, aceite simulado e manutenção privada. Passaram tipos focais da importação com opções de netlify/tsconfig.json, Deno check da Edge agenda-google com --cached-only --frozen, Biome focal e verificação de ordem de 356 migrations. Nenhum serviço iniciado.

Próximo passo 1.11. A migration e os roteiros preparados ainda não foram executados. Rever SQL, privilégios e fluxo da rota antes do PostgreSQL descartável, Edge/PG e Chromium. A evidência do #335 não comprova este delta. Sem push, publicação, credencial real ou alteração remota.

### 23/12/2026 — núcleo de restrição em bancada (1.9)

O #335 entrou por squash em `cfd92482`. A base desta prova é `19e58c55`. A orientação atual é usar o ambiente existente sem provisionar outro. O bloqueio de produção permanece. A tarefa 1.9 cobre só a política simulada, sem integração à rota. A seção de 22/12 abaixo é histórica.

Em Node 22.23.5, `scripts/local/com-vez-js.sh pnpm exec vitest run netlify/functions/_shared/agenda-google-importacao-restricao.test.ts netlify/functions/_shared/agenda-google-importacao.test.ts` passou 55/55. São 13 testes novos de vínculo, alvo, disponibilidade, geração e revogação e 42 da rota existente, incluindo desconexão e leitura local. Biome dos dois arquivos, TypeScript focal sob o semáforo com opções de netlify/tsconfig.json e OpenSpec estrito passaram. Apenas simulação, sem banco conectado, build, Google ou publicação.

Próximo passo 1.10. Faltam a fonte administrada da inscrição única, a prova atual da concessão e do subject da conta na geração, o vínculo com state e comprovante e a imposição atômica na conexão e no aceite. Revisar a integração e os controles negativos com banca independente antes de habilitar qualquer alvo. A prova não autoriza migration, novo acesso, cliente OAuth, configuração, mudança de bloqueio ou deploy.

### Composição local de 22/12/2026

A tarefa 1.4 segue aberta. PR público em `879be244`, candidato preservado em `backup/pr335-74348891` e merge local de `6160a7c4` sobre `74348891`. Os únicos conflitos foram os imports de `web/api.ts` (união) e o cabeçalho do snapshot de autenticação (245 padrões, 510 pares, 165 chegam ao Auth). Configuração, proxy, Edge e contratos combinaram automaticamente. O merge preservou os arquivos do espelho e da importação do candidato, incluindo o consentimento separado, o isolamento por profissional e a suspensão do espelho.

Maior versão encontrada nas refs locais e de acompanhamento e nas reservas documentadas no checkout `20261221100000`. A importação passa de `20261219205000` para `20261222100000`, com seletor atualizado e mesmo blob Git `907b907c6b5817446e5b79f2dc44544828009c96`. Reconfirmar reservas com a Home antes da publicação.

OpenSpec estrito e `git diff --cached --check` passaram. O primeiro typecheck acusou ausência de imagescript. Após `pnpm install --offline --frozen-lockfile --ignore-scripts` restaurar apenas a dependência fixada, `pnpm run verificar:rapido` passou em ambiente, 354 migrations, lint e tipos. Com `scripts/local/com-vez-js.sh pnpm exec vitest run`, passaram 60/60 em cinco arquivos de paridade de autenticação, importação no servidor, leitura, OAuth e UI com dublês. Node 24.22.3 emitiu aviso de engine fora da faixa do projeto.

Piloto e2935 sem provisionamento. A CLI Supabase listou um projeto e nenhuma organização. Falta confirmar organização Free, alçada e vaga no limite compartilhado entre organizações administradas. A consulta de contas Netlify retornou Unauthorized. Falta acesso a metadados de plano, consumo e permissão de criar site HTTPS exclusivo sem cobrança. Sem acesso Google Cloud identificado para confirmar cliente OAuth separado, retorno HTTPS do alvo, usuários de teste e agendas primárias fictícias exclusivas. Não reutilizar produção nem preview. Preparar D8/Vault e pooler próprios só após confirmação e liberação.

Próxima janela com Node 22, revisão independente do delta, ensaio da migration sobre a referência, autorização/RLS positiva e negativa, Edge e Chromium HTTPS simulados, selo e ativação conforme o fluxo da Home. As provas históricas abaixo não certificam esta composição. Nenhum push ou alteração remota nesta rodada.

### Histórico anterior à composição

O PR [#335](https://github.com/Trivia-Growth/Francescapp/pull/335) permanece ativo no HEAD público `879be244`, com selo, ativação, banco amplo, provas Edge e Qualidade 49190236965 sobre `10cc7147`. Os pareceres prévios e a Qualidade do candidato `be126c4a` mantêm sua atribuição. A prova do espelho em `879be244` confirmou a consulta com o interruptor desligado e a falha fechada sem a concessão SET-only do D8 na pilha fictícia.

O candidato local incorpora `8511a4c2` (Anamnese #347) por merge sem conflitos. A Home reservou `20261219205000` para a Agenda após a máxima aplicada `20261219200000` e antes dos lotes Fotos, Convite, Plano e Aviso de vínculo. A migration renomeada conserva os bytes de `20261219300000`, e o seletor de banco aponta para o novo nome.

Sobre `b4ed4266`, a tarefa 1.5 acrescenta disponibilidade decidida no servidor para a sessão profissional. O piloto requer origem HTTPS e ref isoladas explícitas. O loopback só admite Google simulado. Quando indisponível, a consulta devolve estado genérico e preserva itens e desconexão da sessão quando o D8 do ambiente está utilizável. A interface esconde as ações Google e descarta prévias, preservando os compromissos privados retornados pelo servidor. A migration e o SQL continuam iguais.

OpenSpec estrito e `pnpm run verificar:rapido` passaram. Três arquivos de testes focais passaram (25/25) com proxy assinado e dublês. A prova conectada precisa ser repetida com a nova origem piloto do roteiro. A 1.4 aguarda a revisão independente do delta, o ensaio sobre a referência, provas conectadas de autorização e o selo/Qualidade renovados. A publicação segue sujeita à janela da Home. A homologação real depende de autorização para um alvo isolado, D8/Vault e OAuth separados e contas e eventos fictícios.

A correção sobre `386ab553` para releitura vincula o piloto hospedado ao host, ao ref e ao transporte D8 efetivo e mantém o modo local separado. O `listar` revalida titular, sessão, geração e itens cifrados após ler a configuração ou decifrar. OpenSpec estrito e `pnpm run verificar:rapido` passaram. Quatro arquivos focais passaram (80/80) com dublês de banco, Auth e Google, com repetição do arquivo afetado (27/27) após corrigir tipos nas fixtures. A mudança conserva a migration e o conector compartilhado. O ensaio conectado deverá comprovar as consultas transacionais no banco e o roteiro de consentimento simulado documentado para o Chromium.

A correção sobre `556327f3` liga a fixture de loopback ao slot efetivo do runner antes de consultar Auth, D8 ou Google. O runner da prova Edge declara a URL interna da própria pilha e verifica a disponibilidade no retorno da lista. OpenSpec estrito e `pnpm run verificar:rapido` passaram. Os três arquivos focais passaram (90/90), incluindo os quatro pares locais válidos e a recusa sem I/O em caso de divergência. A prova conectada com PostgreSQL e SET-only e o roteiro Chromium ficam para janelas separadas.

Após a releitura de `959fa7c9`, o runner corrigiu a expectativa do POST pessoal da Administradora para 403, com zero chamadas ao dublê. As duas provas estão preparadas nos modos `edge` e `chromium`. O modo Edge instrumenta a conexão apenas no processo de teste para sincronizar as leituras em PostgreSQL. O modo Chromium preserva o fluxo normal de validação OAuth e usa destino simulado. Sintaxe shell/Node, lint focal, importação inerte dos módulos, typecheck focal e OpenSpec estrito passaram. Esta rodada deixa execução conectada, banco, build e navegador para repasses separados.

A prova Edge em `4f964d45` passou com seis marcadores, incluindo SET-only e revalidação da lista. A primeira prova Chromium no mesmo SHA parou antes da conexão. A rota Auth exige `FFCM_AUTH_ATIVADO=true` para consultar a sessão e o runner não passava essa flag à agregadora. A correção habilita Auth apenas na fixture Chromium e registra os status iniciais e a disponibilidade como número e booleano, sem conteúdo autenticado. A repetição conectada ainda precisa confirmar o percurso completo.

Em `b7dab03f`, Chromium obteve 200 na sessão e 404 no `listar`, antes do consentimento. O modo Chromium passa a servir `api` e `agenda-google` em loopback pela inicialização de paridade, usando o proxy HTTPS do repo e mantendo o caminho e a assinatura de cada destino. Um preflight confere os destinos declarados e os dois status HTTP antes da navegação. O modo Edge e a tabela de roteamento permanecem iguais.

Em `91395e45`, o preflight, a sessão e a lista retornaram 200. Os negativos de destino, state e cookie passaram, e a prova expirou na etapa PKCE após o callback 303. A contraprova inerte confirmou que a URL emitida contém o estado `autorizar-novamente` antes de a UI limpar a query. A fixture passa a verificar esse redirecionamento e a mensagem da Agenda, com evidência separada de `invalid_grant` por PKCE e ausência de token e vínculo. O consentimento positivo e a troca de titular ficam para nova execução conectada.

Em `f431b7ae`, sessão e lista iniciais, destino, state, cookie, PKCE sem token nem vínculo e consentimento com aceite passaram no Chromium HTTPS com Google simulado. A troca chegou a respostas 200 para sessão e importação, porém o log não comprova o titular da segunda sessão, os campos do `listar` ou o descarte no DOM. A contraprova inerte reproduziu a interferência da fixture: a recarga limpa o ID guardado pelo cliente em `pagehide`, e a inicialização antiga usava sua ausência para reassumir o primeiro fluxo. A inicialização agora respeita o fluxo existente. A prova exige que a sessão confirme a segunda conta profissional, que o `listar` dessa sessão indique disponibilidade positiva, sem conexão e com zero itens, e que a Agenda descarte a prévia e os títulos anteriores. Os logs da troca usam apenas estados, contagens e comparações booleanas. A prova conectada da troca segue pendente de repasse de bancada. As fontes do build continuam equivalentes e o manifesto de 155 arquivos de `4f964d45` foi conferido.

Em `6c54be59`, a focal Chromium HTTPS confirmou a segunda conta, a lista privada disponível e vazia e a ausência da prévia e dos títulos anteriores no DOM. O `verificar:pr` desse SHA concluiu Playwright, Deno, banco afetado e ensaio de 118 arquivos. O único bloqueio do selo foi o snapshot de paridade de autenticação. A guarda de método e cabeçalho `Origin` de `/api/agenda/google/importacao` mantém HTTP 403 e `private, no-store` e usa o envelope público `sem_permissao` já aceito pelo cliente. O snapshot atualiza somente as 49 recusas observadas. Passaram o snapshot e os cinco controles focais de envelope e recusa antes de compor as dependências ou chamar a rede. O selo integral precisa de nova janela. O piloto real aguarda e2521.

## Evidências registradas durante o desenvolvimento do #335

Base `fface68b7017`, worktree exclusiva `/home/lucas/worktrees/importacao-agenda-pessoal` na VM e PR [#335](https://github.com/Trivia-Growth/Francescapp/pull/335) em draft. Item 42 e1737/e1798/e1806 fecha titular exclusivo, calendário pessoal primário e ausência de caso. Escopo OAuth de leitura dos eventos de calendários próprios, com consulta fixa ao primário e cadastro futuro de cliente OAuth próprio.

- 1.1 concluída. OpenSpec estrito passou e o desenho inicial está publicado.
- 1.2 e 1.3 concluídas no candidato corrigido. Compromisso privado com título cifrado, prévia de cinco minutos e seleção explícita, revalidação da revisão e da geração, cancelamento e remoção local confirmados. A remoção limpa título e horários e conserva a referência técnica mínima para deduplicação. Leitura e OAuth simulados passaram 6/6. UI de seleção/desconexão e regressões do OAuth existente passaram 21/21 em três arquivos.
- Na VM, `pnpm run verificar:banco` passou no SHA `38b8c3be`, com 1/1 suíte afetada e 115 arquivos no ensaio sobre o esquema restaurado. Marcadores `AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK` e `AGENDA_IMPORTACAO_CONCORRENCIA_OK`. A migration aplicou refs e grants pelos respectivos papéis donos.
- A repetição Edge–Auth–Vault–Google simulado de `f07ec7f6` passou no slot 3, com 401 depois de revogar a sessão e zero mutações de calendário. Slot liberado. Essa evidência antecede as correções dos pareceres e serve como referência.
- Os dois pareceres sobre `f07ec7f6` pediram validação da sessão Auth no aceite, descarte de dados privados e saída padrão da Agenda ao perder sessão, e retorno OAuth normalizado para cancelamento e reautorização. Correções da rodada implementadas. Dois arquivos de testes focais passaram 14/14 e os ensaios revisados exercitam expiração/ausência de sessão no banco, recusa de Administradora e expiração, desconexão e revogação durante consulta do aceite na Edge.
- Banco corrigido em `4ccd498f`: `pnpm run verificar:banco` passou 1/1 e o ensaio de 115 arquivos do esquema restaurado terminou com código zero. Marcas `AGENDA_IMPORTACAO_AUTH_NO_ACEITE_OK`, `AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK` e `AGENDA_IMPORTACAO_CONCORRENCIA_OK`.
- Edge em `0d120846`: `FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/paridade-edge/agenda-importacao-integrada.sh` passou com as marcas de recusa da Administradora, sessão Auth expirada durante aceite, desconexão e revogação durante aceite e Google simulado sem mutação. Comprovou 401 na expiração e revogação após a consulta pendente e preservou o que já era do titular. Slot liberado e contêineres próprios removidos. Pico do host 9,95 GiB, com mínimo disponível de 7,65 GiB. A diferença para o SHA do banco é somente a oferta de reautorização na UI e seu teste focal, que passou 3/3.
- 1.4 aguarda a reverificação independente dos dois eixos sobre o candidato publicado. O PR segue draft. A autorização atual cobre provas locais, push e atualização do draft. A homologação externa continua pendente de autorização.

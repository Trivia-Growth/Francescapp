## Decisões

- **Janela de 60 s por isolate.** Autorizada pela coordenação em 05/12/2026: TTL de 60 s, nada de sessão ou usuário, invalidação ao falhar a verificação e revisão independente obrigatória.
- **Chave do cache = destino do banco + referências do ambiente.**
  - O destino é `user@host:porta/banco`, sem senha (revisão do #258, achado 3). Conexões equivalentes compartilham a entrada: na Edge, cada domínio da agregadora cria a sua conexão, mas todas apontam para o mesmo destino. Destinos diferentes com os mesmos nomes de referência nunca compartilham.
  - A conexão do Supavisor passou a expor esse destino em `options`. Uma conexão sem destino declarado fica com entrada própria por objeto.
- **A janela limita a aquisição e conta do início da leitura.** Decisão do dono de 06/12/2026, no plano de arquitetura: a revogação pode levar até 15 min.
  - A janela de 60 s começa no início da primeira leitura de chave no Vault (`lidoEm`). Uma carga cujo material chega vencido falha fechada, e erro de leitura nunca fica guardado.
  - O pedido usa o material que recebeu até terminar. O pior caso é 60 s mais a duração do pedido, que é limitada pelo prazo da composição e pelo teto de parede da Edge (150 s). Isso fica bem abaixo dos 15 min aceitos.
  - As três revisões de 05/12 exigiam guarda a cada uso, inclusive nas assinaturas de idempotência. Essa exigência saiu, e com ela os envoltórios por método e os getters de chave: menos código no caminho da cifra.
  - Uma falha local de verificação (decifrar, abrir cursor) ainda descarta a entrada para os próximos pedidos.
- **Revisão de 06/12/2026 (Codex), corrigida:**
  - relógio monotônico (`performance.now`) na janela e no temporizador;
  - a carga abortada pelo último cancelamento fica marcada como "encerrando" até devolver a conexão, e o pedido novo espera, sem segunda leitura simultânea da mesma combinação;
  - quem já esperava uma carga recebe o material fresco mesmo que o teto de 8 o tenha tirado do cache, sem releitura. Falha, vencimento e descarte continuam recusando.
- **Retenção.** Mantido o que as revisões aprovaram:
  - o temporizador guarda só a chave e o número da entrada e é cancelado na remoção;
  - cargas em voo nunca são expulsas;
  - o teto de 8 vale só para entradas prontas;
  - uma carga em voo por chave, abortada só quando todos os interessados cancelam.
- **Cronômetro.** `carregarCofreNativo` conta na etapa `cofre` do `Server-Timing` (`cronometro-pedido.ts`), o que permite medir a taxa de acerto da janela por pedido.
- **Rotação.**
  - Uma `key_id` nova muda a chave do cache e vale no pedido seguinte **das instâncias que já receberam a nova configuração**. Uma instância aquecida mantém a fotografia de ambiente da criação do handler até ser reciclada (revisão do #258, achado 5).
  - A troca no lugar de um segredo com a mesma referência (HMAC, atestado) vale em até 60 s.
  - Se a troca no lugar quebrar uma verificação local (decifrar, abrir cursor), a entrada sai antes da janela.
  - A verificação do atestado acontece no banco e a recusa chega como `sem_permissao`, indistinguível de uma recusa de autorização. Por isso não descarta a entrada: na troca no lugar da chave de atestado, as escritas atestadas podem ser recusadas por até 60 s.
- **Cancelamento.**
  - A carga compartilhada usa um `AbortController` próprio, abortado só quando todos os interessados cancelam. Assim se preserva a garantia anterior (`compor-pacientes-nativo.test.ts`): uma conexão que chega depois do prazo é devolvida destruída, sem ler o Vault.
  - Na Edge, o descarte ainda pode enviar `ROLLBACK` (`conexao-supavisor.ts`). A garantia é de nenhuma leitura do Vault, não de tráfego zero (revisão do #258, achado 6).
  - Quem cancela recebe `ErroCofreIndisponivel` na hora.
- **Cópias das chaves de idempotência.** Quem recebe pode zerar a chave sem corromper o cache. Cifra, atestador e cursor não expõem o material.

## Modelo de ameaças (recorte)

| Caminho de abuso | Ativo | Controle | Prioridade |
|---|---|---|---|
| Material de chave vive mais tempo na memória do isolate | Chaves de cifra, HMAC e atestado | Já existia por pedido no mesmo isolate. Agora o cache solta a referência 60 s depois da leitura, por temporizador, e retém no máximo 8 combinações. Não sai do isolate, não é logado e não vai a nenhuma resposta. | Baixa |
| Resposta de um usuário servida a outro | Dados de caso, sessão | O cache não guarda nada por usuário. Sessão, concessão e atestado são conferidos no banco a cada pedido, como antes. | Não aplicável |
| Chave revogada ou trocada no lugar continua em uso | Integridade e sigilo | A aquisição vale até 60 s depois da leitura, e o uso vai até o fim do pedido (≤ 60 s + 150 s), dentro dos 15 min aceitos pelo dono. A `key_id` nova não espera, nas instâncias com a configuração nova. Falha de verificação local descarta a entrada. | Baixa (troca no lugar é rara e manual) |
| Dois bancos com os mesmos nomes de referência | Sigilo entre ambientes | O destino entra na chave do cache. | Coberto por teste |
| Forçar o descarte com cursor ou campo adulterado (amplificação) | Disponibilidade do banco | No pior caso, volta ao comportamento anterior: uma carga por pedido. | Baixa |
| Falha do cofre mascarada pelo cache | Fechamento por falha | Falha não fica guardada. Carga nova falha fechada (`ErroCofreIndisponivel`). | Coberto por teste |

## Rotação de chave com a janela

- **Troca de `key_id` de cifra:**
  1. publicar a configuração nova;
  2. esperar drenar os workers com a configuração anterior e os pedidos em voo (até ~210 s na Edge Free);
  3. só então fazer a varredura final de recriptografia.

  Até lá, um pedido em voo ainda pode cifrar com o `key_id` que capturou. O segredo histórico fica no Vault até confirmar a janela de recuperação, como pede `docs/desenvolvimento/cifra-autenticada.md`.
- **Troca no lugar** de uma chave AES sob o mesmo `key_id` quebra a leitura dos envelopes existentes, com ou sem cache. Não fazer.
- **Troca da chave HMAC:** segue o procedimento separado já documentado.

## Fora deste PR (registrado)

- Revisão do #258, achado 4, preexistente: em `configuracao-servidor.ts`, quando a releitura falha, o mapa de configuração anterior é devolvido sem limite de idade. Um interruptor desligado no banco pode continuar ligado enquanto a leitura falhar. É política anterior, fora do diff. Encaminhado à coordenação como mudança própria.

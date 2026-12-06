## Decisões

- **Janela de 60 s por isolate.** Autorizada pela coordenação em 05/12/2026: TTL de 60 s, nada de sessão ou usuário, invalidação ao falhar a verificação e revisão independente obrigatória.
- **Chave do cache = destino do banco + referências do ambiente.**
  - O destino é `user@host:porta/banco`, sem senha (revisão do #258, achado 3). Conexões equivalentes compartilham a entrada: na Edge, cada domínio da agregadora cria a sua conexão, mas todas apontam para o mesmo destino. Destinos diferentes com os mesmos nomes de referência nunca compartilham.
  - A conexão do Supavisor passou a expor esse destino em `options`. Uma conexão sem destino declarado fica com entrada própria por objeto.
- **Versão simples (coordenação, 06/12/2026).** Três rodadas de revisão reprovaram fronteiras de concorrência (carga compartilhada, coalescência, cancelamento), sinal de complexidade demais para o ganho. O dono não quer engenharia em excesso, então ficou só isto:
  - um `Map` por isolate com `{cofre, lidoEm}`, em que `lidoEm` é o relógio monotônico do início da primeira leitura de chave no Vault;
  - entrada com menos de 60 s é usada; senão o pedido lê do Vault e grava;
  - erro de leitura nunca grava nem serve material antigo (falha fechada), e carga cujo material chega vencido também falha fechada;
  - sem coalescência: pedidos simultâneos com a entrada vencida podem ler o Vault cada um, o que é aceitável;
  - o cancelamento é o de antes, porque cada pedido lê com o próprio sinal; uma conexão que chega depois do prazo volta destruída, sem consulta;
  - teto simples de 8 combinações, saindo a mais antiga. Uma entrada vencida fica em memória até ser relida, expulsa pelo teto ou o isolate acabar (sem temporizador);
  - uma falha local de verificação (decifrar, abrir cursor) descarta a entrada;
  - as chaves de idempotência são entregues em cópia.
- **A janela limita a aquisição** (dono, 06/12/2026: revogação em até 15 min). O pedido usa o material que recebeu até terminar: no pior caso ~210 s na Edge Free (60 s + 150 s de vida do worker).
- **Cronômetro.** `carregarCofreNativo` conta na etapa `cofre` do `Server-Timing` (#275), o que permite medir a taxa de acerto por pedido.
- **Rotação.**
  - Uma `key_id` nova muda a chave do cache e vale no pedido seguinte das instâncias que já receberam a configuração nova.
  - A troca no lugar de um segredo com a mesma referência (HMAC, atestado) vale em até 60 s para novas aquisições.
  - A recusa de atestado no banco chega como `sem_permissao` e não descarta a entrada.

## Modelo de ameaças (recorte)

| Caminho de abuso | Ativo | Controle | Prioridade |
|---|---|---|---|
| Material de chave vive mais tempo na memória do isolate | Chaves de cifra, HMAC e atestado | Já existia por pedido no mesmo isolate. Agora fica até ser relido, expulso pelo teto de 8 ou o isolate acabar. Não sai do isolate, não é logado e não vai a nenhuma resposta. | Baixa |
| Resposta de um usuário servida a outro | Dados de caso, sessão | O cache não guarda nada por usuário. Sessão, concessão e atestado são conferidos no banco a cada pedido, como antes. | Não aplicável |
| Chave revogada ou trocada no lugar continua em uso | Integridade e sigilo | A aquisição vale até 60 s depois da leitura, e o uso vai até o fim do pedido (≤ 60 s + 150 s), dentro dos 15 min aceitos pelo dono. A `key_id` nova não espera, nas instâncias com a configuração nova. Falha de verificação local descarta a entrada. | Baixa (troca no lugar é rara e manual) |
| Dois bancos com os mesmos nomes de referência | Sigilo entre ambientes | O destino entra na chave do cache. | Coberto por teste |
| Forçar o descarte com cursor ou campo adulterado, ou rajada com a entrada vencida (amplificação) | Disponibilidade do banco | No pior caso, volta ao comportamento anterior: uma carga por pedido. | Baixa |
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

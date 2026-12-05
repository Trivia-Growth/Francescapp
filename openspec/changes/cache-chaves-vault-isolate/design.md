## Decisões

- **Janela de 60 s por isolate.** Autorizada pela coordenação em 05/12/2026: TTL de 60 s, nada de sessão ou usuário, invalidação ao falhar a verificação e revisão independente obrigatória.
- **Chave do cache = destino do banco + referências do ambiente.**
  - O destino é `user@host:porta/banco`, sem senha (revisão do #258, achado 3). Conexões equivalentes compartilham a entrada: na Edge, cada domínio da agregadora cria a sua conexão, mas todas apontam para o mesmo destino. Destinos diferentes com os mesmos nomes de referência nunca compartilham.
  - A conexão do Supavisor passou a expor esse destino em `options`. Uma conexão sem destino declarado fica com entrada própria por objeto.
- **O limite vale no uso, não só na aquisição** (revisão do #258, achado 1).
  - Cada operação com chave (cifrar, decifrar, `calcularHmac`, atestar, emitir e abrir cursor) confere se o material lido do Vault tem menos de 60 s e continua vigente. Se não tiver, relê antes de operar, ou entra na releitura em voo.
  - A janela conta a partir da leitura do Vault, então uma carga lenta não entrega material já vencido.
  - Métodos sem chave (`canonicalizar`) seguem diretos. Um método novo não listado faz a carga falhar fechada, para não escapar da janela por esquecimento.
- **Retenção** (revisão do #258, achado 2). A entrada vencida é desvinculada por um temporizador sem `ref`, mesmo sem nova requisição. O cache retém no máximo 8 combinações. Isso permite a coleta pelo runtime, mas não promete zerar os objetos de Web Crypto.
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
| Chave revogada ou trocada no lugar continua em uso | Integridade e sigilo | Até 60 s da leitura, conferido em cada uso. A `key_id` nova não espera, nas instâncias com a configuração nova. Falha de verificação local descarta a entrada. | Baixa (troca no lugar é rara e manual) |
| Dois bancos com os mesmos nomes de referência | Sigilo entre ambientes | O destino entra na chave do cache. | Coberto por teste |
| Forçar o descarte com cursor ou campo adulterado (amplificação) | Disponibilidade do banco | No pior caso, volta ao comportamento anterior: uma carga por pedido. | Baixa |
| Falha do cofre mascarada pelo cache | Fechamento por falha | Falha não fica guardada. Carga nova falha fechada (`ErroCofreIndisponivel`). | Coberto por teste |

## Fora deste PR (registrado)

- Revisão do #258, achado 4, preexistente: em `configuracao-servidor.ts`, quando a releitura falha, o mapa de configuração anterior é devolvido sem limite de idade. Um interruptor desligado no banco pode continuar ligado enquanto a leitura falhar. É política anterior, fora do diff. Encaminhado à coordenação como mudança própria.

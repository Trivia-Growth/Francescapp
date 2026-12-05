## Decisões

- **Janela de 60 s por isolate.** Autorizada pela coordenação em 05/12/2026: TTL de 60 s, nada de sessão ou usuário, invalidação ao falhar a verificação e revisão independente obrigatória.
- **Chave do cache = referências do ambiente.** Não entra a identidade da conexão. Na Edge, cada domínio da agregadora cria a sua conexão por operação, mas todas apontam para o mesmo banco com o mesmo usuário restrito. Uma chave por pool perderia quase todo o ganho.
- **Rotação.**
  - Uma `key_id` nova muda a chave do cache, então a troca vale no pedido seguinte.
  - A troca no lugar de um segredo com a mesma referência (HMAC, atestado) vale em até 60 s.
  - Se a troca no lugar quebrar uma verificação local (decifrar, abrir cursor), a entrada sai antes da janela.
  - A verificação do atestado acontece no banco e a recusa chega como `sem_permissao`, indistinguível de uma recusa de autorização. Por isso não descarta a entrada: na troca no lugar da chave de atestado, as escritas atestadas podem ser recusadas por até 60 s.
- **Cancelamento.**
  - A carga compartilhada usa um `AbortController` próprio, abortado só quando todos os interessados cancelam. Assim se preserva a garantia anterior (`compor-pacientes-nativo.test.ts`): uma conexão que chega depois do prazo é devolvida destruída, sem consulta.
  - Quem cancela recebe `ErroCofreIndisponivel` na hora.
- **Cópias das chaves de idempotência.** Quem recebe pode zerar a chave sem corromper o cache. Cifra, atestador e cursor não expõem o material.

## Modelo de ameaças (recorte)

| Caminho de abuso | Ativo | Controle | Prioridade |
|---|---|---|---|
| Material de chave vive mais tempo na memória do isolate | Chaves de cifra, HMAC e atestado | Já existia por pedido no mesmo isolate. Agora vive até 60 s depois do último uso. Não sai do isolate, não é logado e não vai a nenhuma resposta. | Baixa |
| Resposta de um usuário servida a outro | Dados de caso, sessão | O cache não guarda nada por usuário. Sessão, concessão e atestado são conferidos no banco a cada pedido, como antes. | Não aplicável |
| Chave revogada ou trocada no lugar continua em uso | Integridade e sigilo | Até 60 s. A `key_id` nova não espera. Falha de verificação local descarta a entrada. | Baixa (troca no lugar é rara e manual) |
| Forçar o descarte com cursor ou campo adulterado (amplificação) | Disponibilidade do banco | No pior caso, volta ao comportamento anterior: uma carga por pedido. | Baixa |
| Falha do cofre mascarada pelo cache | Fechamento por falha | Falha não fica guardada. Carga nova falha fechada (`ErroCofreIndisponivel`). | Coberto por teste |

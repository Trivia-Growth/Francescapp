# Guia de tom por perfil (FR-113)

Decisão do dono (grill de dezembro/2026, item 20): **o tom dos textos muda por perfil — acolhedor e
simples para a família, objetivo e técnico para a equipe.** Este guia é o texto de referência do
requisito FR-113 (`openspec/changes/jornadas-por-perfil`, tarefas 5.1 a 5.3). Ele muda palavras,
nunca regra: quem vê o quê, quando e por quê continua sendo decidido pelo servidor e pelo banco.

## Duas audiências, duas vozes

| | **Família** (Portal) | **Equipe** (Administração, Case Manager, Profissional, Financeiro) |
| --- | --- | --- |
| Quem lê | Pessoa em momento sensível, no celular, sem formação técnica. | Pessoa em plantão, com pressa, que conhece o processo. |
| Voz | Calorosa, direta, em frases curtas. Fala "você" e "a equipe". | Objetiva, no vocabulário do processo. Frase que cabe numa linha. |
| Prioridade | Dizer o que está acontecendo e o que fazer em seguida. | Dizer o estado exato e a ação possível. |
| Jargão | Nunca. Sem sigla, código, nome de tabela ou termo de sistema. | Permitido o vocabulário de negócio (turno, passagem, ciência, sinal). |
| Erro | Assume a falha do sistema, nunca culpa a pessoa. Diz o que tentar. | Diz o que falhou e o que o sistema fez ou não fez. |
| Vazio | Explica quando a informação aparece, sem soar como falta. | Diz que não há registro e, quando cabe, como criar. |

## Regras

1. **Comece pelo que a pessoa precisa saber**, não pelo que o sistema fez. "Não conseguimos abrir a
   agenda agora" em vez de "Falha na consulta".
2. **Família: nada de culpa nem de alarme.** "Confira" e "tente de novo", nunca "inválido",
   "negado", "erro" ou "operação não permitida".
3. **Família: use as palavras que ela usa.** "Atualização" em vez de "registro"; "mensagem da equipe"
   em vez de "mensagem publicada". As referências de desenho já usam "turno" com a família ("Último
   registro de turno", "Observações do turno"): ali o termo fica. O nome da equipe e da
   coordenação continua o do produto.
4. **Não prometa o que o sistema não garante.** Nada de "resposta imediata", "urgente", diagnóstico
   ou conduta. Os textos obrigatórios (abaixo) não se reescrevem.
5. **O botão diz o que acontece**, com verbo: "Enviar à coordenação", "Tentar de novo", "Ver mais
   atualizações". Rótulo curto, sem ponto final.
6. **Uma ideia por frase, até duas frases por mensagem.** Texto longo vira lista ou fica fora da
   tela.
7. **Mesmo significado, mesma frase.** A situação "não há nada ainda" tem uma redação por audiência
   (tabelas abaixo); tela nova reaproveita em vez de inventar outra.
8. **Saudação pelo nome exibível** só quando a fonte for autorizada para aquela audiência; sem
   nome autorizado, a saudação é genérica ("Olá"). Nunca se deduz nome do e-mail.
9. **Acessível por texto:** a mensagem faz sentido lida sozinha por leitor de tela, sem depender de
   cor, ícone ou posição.

## Textos que não mudam

Textos obrigatórios não configuráveis (ressalvas clínicas, aviso de quem lê o conteúdo, consentimento
e retenção) ficam como estão e **não** entram na revisão de tom. A lista protegida e o teste que a
guarda estão em `web/textos-obrigatorios-nao-configuraveis.test.ts`. Em dúvida se um texto é
obrigatório, trate como obrigatório e pergunte antes de mexer. Mensagens públicas do envelope de erro
do servidor (`packages/contracts/src/erros.ts`) são contrato: o tom da família é aplicado na tela,
sobre o código do erro, sem alterar o que o servidor devolve.

## Exemplos por situação e audiência

### Vazio (consulta bem-sucedida, nada a mostrar)

| Situação | Família | Equipe |
| --- | --- | --- |
| Sem atualizações | "Quando a equipe compartilhar uma novidade, ela aparece aqui." | "Nenhuma atualização compartilhada." |
| Sem compromissos | "Não há compromissos marcados por enquanto." | "Nenhum compromisso futuro." |
| Sem mensagens | "Ainda não há mensagens da equipe." | "Nenhuma mensagem publicada." |
| Sem turno compartilhado | "Quando a equipe compartilhar um registro de turno, ele aparece aqui." | "Nenhum turno compartilhado." |
| Sem objetivos | "Os objetivos do cuidado aparecem aqui quando a equipe os compartilhar." | "Nenhum objetivo publicado." |

### Erro de carregamento (a consulta falhou; nunca apresentar como vazio)

| Situação | Família | Equipe |
| --- | --- | --- |
| Falha ao consultar | "Não conseguimos abrir isto agora. Tente de novo em instantes." | "Não foi possível consultar. Tente novamente." |
| Sem permissão | "Esta informação não está disponível para o seu acesso." | "Operação não permitida para o seu perfil." |
| Sessão terminada | "Sua sessão terminou. Entre de novo para continuar." | "Sessão inválida. Entre novamente." |
| Sem conexão | "Sem conexão. O conteúdo das áreas do aplicativo não é guardado no aparelho e volta a aparecer quando a rede voltar." (mesma frase, ao vivo na casca) | idem |

### Sucesso e confirmação

| Situação | Família | Equipe |
| --- | --- | --- |
| Relato enviado | "Recebemos seu relato. A coordenação vai ler." | "Relato enviado à coordenação." |
| Rascunho salvo | "Rascunho guardado. Você pode continuar depois." | "Rascunho salvo." |
| Marcar como visto | "Atualizações marcadas." | "Atualizações marcadas." |
| Falta de campo | "Conte quando aconteceu e o que aconteceu para enviar." | "Informe quando e o que aconteceu." |

### Confirmação antes de uma ação irreversível

- Família: diga o que vai acontecer e ofereça a saída. "Quer mesmo cancelar? Você pode voltar e
  continuar escrevendo."
- Equipe: diga o objeto e a consequência. "Encerrar o acesso de <nome>? A pessoa deixa de ver o caso
  agora."

## Vocabulário

| Equipe diz | Família lê |
| --- | --- |
| registro, evolução | atualização |
| mensagem publicada | mensagem da equipe |
| indisponível para este acesso | não está disponível para o seu acesso |
| operação, recurso, requisição | (diga o que a pessoa queria fazer) |
| sessão inválida | sua sessão terminou |
| coordenação, equipe | coordenação, equipe (sem mudança) |

## Onde está aplicado

- **Portal da família (FR-113, 5.2):** início do acompanhamento, agenda e mensagens, último turno, atualizações, objetivos, dados do paciente e Diário (relato da família). Mensagens de
  falha das telas da família vêm de `web/tom-familia.ts`, que traduz o código de erro para o tom
  da família sem tocar no contrato do servidor.
- **Equipe:** mantém a redação objetiva atual. Mudar texto da equipe só para ficar mais curto ou
  mais preciso, nunca mais caloroso.
- **Avisos da família (J8, `jornadas-avisos-familia`):** a frente aplica este guia aos próprios
  textos ao entrar na main.
- **Telas novas (5.3):** cada fatia aplica o guia às suas telas e responde ao item de texto do
  checklist do PR.

## Checklist de texto do PR

- [ ] Tela da família: nenhuma palavra do vocabulário da equipe, sigla, código ou "erro/inválido".
- [ ] Vazio, erro, sucesso e confirmação seguem as tabelas acima, sem frase nova para situação já
  coberta.
- [ ] Erro nunca aparece como vazio, e vazio nunca aparece como erro.
- [ ] Textos obrigatórios intactos (`textos-obrigatorios-nao-configuraveis.test.ts` verde).
- [ ] Nenhuma regra de negócio, permissão ou audiência mudou por causa de texto.

# Design — assistente-dar-acesso

## Contexto verificado no código (base `origin/main` 8160a179)

| Peça | Onde | O que faz | Quem |
|---|---|---|---|
| Criar conta | `POST /api/acessos` (`acessos-nativo.ts`, `api.acesso_gerenciado_privado`) | Conta Google (`aguardando_google`, concessão `pendente`) ou interna (`aguardando_confirmacao_email`, concessão `vinculada` com `usuario_id`). Família sem concessão de equipe. Financeiro só interno (#248). | Administradora |
| Convite de equipe | `POST /api/admin/concessoes-equipe` + barreira de equipe (`ciclo-concessao-equipe.ts`) | Concessão Google `pendente`, inclusive Financeiro (#219). Sem nome. | Administradora |
| Vínculo de equipe ao caso | `POST /api/pacientes/:id/acessos` + barreira de acesso (`ciclo-acesso.ts`) | Exige `usuario_id` com concessão `vinculada` e conta ativa. CM usa ids derivados (`id-equipe-caso.ts`). | Administradora; CM responsável (J4b) |
| Catálogo da equipe para o CM | `GET /api/pacientes/:id/equipe-catalogo` | Nome, elegível, gestor. Alçada `cadastro.gere_caso`. | CM responsável |
| Acesso da família | `POST /api/vinculo-familia` (`api.vinculo_familia`, #251) | Pelo e-mail de conta Família **ativa**; `acesso_id` idempotente. | Administradora; CM responsável (D3) |

## Decisões

1. **Orquestrar, não reimplementar.** O assistente chama as mesmas portas HTTP e os mesmos ciclos de barreira das telas atuais; o servidor continua decidindo cada operação. Nenhuma migration, rota ou grant novo.
2. **Caminho de cada combinação (Administradora, pessoa nova):**
   - Profissional + e-mail e senha → criar conta interna → ligar cada caso escolhido (barreira de acesso) com o `usuario_id` devolvido.
   - Profissional + Google → criar conta Google. Casos depois da primeira entrada (não há `usuario_id` antes).
   - Família + e-mail e senha → criar conta interna Família. Casos depois de ela confirmar o código (o banco só vincula conta ativa — regra do #251, mantida).
   - Financeiro + e-mail e senha → criar conta interna Financeiro. Sem casos (o banco recusa vínculo a Financeiro).
   - Financeiro + Google → convite de equipe com perfil Financeiro (a conta gerenciada recusa Financeiro por Google). Sem nome guardado (limite atual do convite).
   - Família por Google não é oferecida: o Google da empresa é para a equipe. Restrição só de tela; o servidor não muda.
3. **Quem já tem conta.** Ao avançar do passo 1, a Administradora tem o e-mail conferido contra a lista de Acessos e a lista da Equipe (todas as páginas). Conta encontrada fixa o perfil e pula a criação: o assistente só liga os casos, ou explica por que ainda não dá (Google sem primeira entrada; família sem código; revogada). É assim que se conclui o que ficou para depois.
4. **CM responsável.** Abre o assistente em "Meus casos". Passo 1 junta quem é e o que faz: alguém da equipe (lista do catálogo, por nome) ou um familiar (e-mail da conta). Passo 2: casos que ele gere (titular ou substituto vigente, já confirmados por `meus-casos`). Passo 3: revisar. Não cria conta, não oferece Financeiro.
5. **Problema 1, versão G, no assistente.** Antes de cada envio com barreira, a conferência roda sozinha: sem reserva aberta nem resultado pendente alheio, segue calada (a reserva já confirmada do envio anterior é encerrada sem pergunta). Resultado pendente do próprio envio que acabou de voltar conferido (mesmo `acesso_id`/concessão) é reconhecido sem perguntar. Reserva aberta (outra aba) ou resultado alheio geram uma pergunta concreta ("Um acesso ao caso X enviado antes ficou sem conferência…"). Cancelar interrompe sem efeito. A operação de conta pendente de Acessos usa a mesma chave de `sessionStorage` da tela Acessos e é conferida ao abrir; enquanto não se resolver, a criação fica bloqueada com a frase concreta.
6. **Execução sequencial e honesta.** Os envios saem um por vez; o primeiro resultado incerto para a fila e a tela lista o que foi feito, o que não foi e onde conferir. Nada é repetido às cegas. A senha sai do estado antes de a chamada partir e nunca vai para armazenamento.
7. **Motivo.** Um campo, "Por que esta pessoa precisa de acesso?", usado em todos os envios (conta, convite, vínculos). Fica cifrado e auditado pelas rotas existentes.

## Modelo de ameaças (recorte desta mudança)

- **Escopo:** só cliente. Ativos: contas e vínculos com caso (dados clínicos), senha inicial, motivo. Fronteira de confiança: navegador → rotas existentes (sessão, origem, atestado, RLS/RPC).
- **Abuso: escalar pela tela** (profissional comum, Financeiro ou Família abrindo o assistente, CM em caso alheio). Mitigação existente: cada rota recusa no servidor e no banco (provas do #251, J4b, acessos). Nesta mudança: a área só é oferecida a quem tem `administrar_concessoes`/perfil administrador; o botão do CM só aparece com caso gerido confirmado; a prova conectada repete as negativas pela API com a sessão de cada perfil.
- **Abuso: envio duplicado/concorrente** (duas abas). Mitigação existente: barreiras com época, reserva e recibo; idempotência de `acesso_id`. Nesta mudança: o reconhecimento automático só vale para o resultado do próprio envio conferido; o resto pergunta.
- **Vazamento da senha.** Mitigação: estado limpo com `flushSync` antes do envio, nunca em `sessionStorage`/log; a tela final não a repete.
- **Troca de sessão no meio.** Mitigação existente nos ciclos (`verificarIdentidade`); o assistente confere a identidade capturada antes de cada passo e descarta respostas de outra sessão.

Hipóteses a confirmar com o solicitante: nenhuma de regra; a oferta de Família só por e-mail e senha é restrição de tela.

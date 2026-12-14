## Por que

Decisão do dono de 14/12/2026: "o administrador pode ver e editar todos os casos e todas as funções do sistema; o `agenda@francescato.com.br` deve poder ver todas as features, casos e preenchimento". A leitura sem vínculo já existia (D5, `20261207900000`), mas algumas escritas ainda exigiam vínculo ou ser o CM responsável, mesmo da Administradora. O inventário completo, com arquivo e linha de cada gate, está no desenho aprovado pela coordenação (`reports/francescapp-admin-edita-tudo/desenho.md`, fora do repositório).

Regime de urgência: sem bancada local; a CI remota (`verificar-banco` → `verificar:base-producao`) é a evidência de banco, e a revisão independente fica com a coordenação.

## Decisões (coordenação, 14/12/2026)

- **D1 SIM**: a Administradora cria e edita tarefas, também na conversão de registro do Diário e no contato de coordenação. **Revoga a decisão 6 de `tarefas-por-conta`** (06/12/2026: "a Administradora lê e atribui, sem criar nem editar"). Quem pode ser **responsável** de uma tarefa não muda: a Administradora só com vínculo.
- **D2 SIM**: os atos do CM responsável valem para a Administradora em qualquer caso. São eles: relatório mensal à família (pacote, gerar, revisar, publicar), registro da revisão do plano, progresso dos objetivos, modelo de plano aplicado ao caso e pré-anamnese (listar, ler, emitir, revogar, revisar).
- **D3 MANTER**: aprovar o plano de crise segue exigindo habilitação e CM atual (DF-021).
- **D4 MANTER**: turno, escala, catálogo e ficha de plantão seguem só em leitura para a Administradora sem vínculo (D5). Escrever turno como administrador seria assinar registro de plantão de outra pessoa.
- **D5 SIM**: o marcador de acesso administrativo fica só no banco por enquanto; a tela Auditoria vem depois.
- Gestão de acesso (convites, concessão e revogação de vínculo) **já admitia** a Administradora sem vínculo (`cadastro.gere_caso`). Nada muda ali.

## O que muda

- `20261219960000_auditoria_acesso_administrativo.sql`: coluna `auditoria.evento.acesso_administrativo`, calculada por um gatilho BEFORE INSERT próprio, com dono dedicado sem login nem BYPASSRLS. O valor é verdadeiro quando o ator é Administradora ativa sem vínculo vigente com o caso do evento. O gatilho sempre sobrescreve o valor informado, então o marcador não pode ser forjado. A coluna não carrega conteúdo clínico, e a trilha continua imutável.
- `20261219960100_administrador_edita_sem_vinculo.sql`:
  - ponto único novo `cadastro.alcance_edicao_caso(usuario, paciente)`: `vinculo` (vínculo travado FOR SHARE, como antes), `administrativo` (Administradora ativa sem vínculo) ou NULL;
  - nos atos do CM, a regra "CM atual + vínculo" passa a usar o ponto único existente `cadastro.gere_caso`;
  - remendos por âncora única em Anamnese (gravar, histórico), tarefas (gravação e barreira), contato de coordenação, revisão do plano, progresso, relatório mensal (RPC e guarda da tabela), modelos de plano e pré-anamnese;
  - policies permissivas novas baseadas em `gere_caso` onde o RLS repetia a regra; as restritivas de tarefa passam a admitir a Administradora.
- Nenhum vínculo implícito: nada é inserido em `cadastro.acesso_paciente`. A barreira de concessão (`ffcm.acesso_paciente.barreira_ativa`) não é tocada.
- Front (`web/main.ts`): a seção Tarefas deixa de ser só leitura para a Administradora, e ela passa a ver a conversão em tarefa no Diário e o painel de pré-anamnese. A Anamnese já seguia o `pode_editar` do servidor.
- Provas: suíte nova `supabase/tests/administrador_sem_vinculo_producao.sql`. As suítes `leitura_administrativa_ficha`, `tela_ficha`, `leituras_lembretes_sem_trava`, `pre_anamnese` e `tarefa_atribuicao` (`*_producao`) foram ajustadas só onde a decisão mudou; as negativas de profissional, família e financeiro ficaram intactas.
- Reversão: `supabase/drafts/20261219960000_…_rollback.sql` (mantém a coluna) e `supabase/drafts/20261219960100_…_rollback.sql`.

## Fora do escopo

- Nada em produção: a release é da coordenação (Management API, uma transação por migration).
- Marcador na tela Auditoria (D5), plano de crise só com sessão Google (PR separado, prioridade baixa) e "Registrar atendimento" no Seu dia da Administradora.

## Decisões

- **Porta sem trava só nas leituras.** Mesmo critério de D2/D3 de `consulta-sessao-por-pedido`. Uma leitura não precisa serializar com a revogação: ela confere a sessão vigente no próprio snapshot. A escrita (`registrar` de Etapas) mantém a porta com trava.
- **`perfil_leitura_carteira` mantém a assinatura.** Os três chamadores (`enriquecer_lista_casos`, `consultar_resumo_carteira`, `confirmar_vinculo_paciente`) não mudam. A rota declarada é uma só, `GET /api/carteira/leitura`, que identifica a leitura interna da carteira. Antes, o evento de sessão dessas leituras não tinha rota.
- **Etapas aceita família** (`p_aceitar_familiar = true`), como antes: a porta antiga caía em `consultar_sessao_familiar_nativa` quando a consulta geral voltava vazia. A porta revisada tenta a sessão familiar dedicada antes da geral. Uma conta não é, ao mesmo tempo, de equipe e familiar.

## Modelo de ameaças (recorte)

| Caminho de abuso | Ativo | Controle | Prioridade |
|---|---|---|---|
| Revogação no meio de uma leitura | Acesso ao dado clínico | A leitura confere sessão, concessão e usuário no próprio snapshot. Uma revogação confirmada antes do início nega; uma revogação concorrente vale a partir da próxima leitura, como em D2. Os negativos estão provados (sessão encerrada, concessão revogada, usuário inativo, sessão Auth removida). | Baixa |
| Escrita de Etapas sem serializar com a revogação | Integridade | `registrar` continua na porta com trava (asserção sobre a definição da função). | Coberto |
| Perda de auditoria | FR-039 | Um evento `consultar_sessao_pedido` com a rota, mais o evento da RPC (prova 4). | Coberto |
| Outro perfil ou caso sem vínculo | Sigilo | Autorização de caso e vínculo inalterada. Provas: Profissional sem vínculo é negado (vínculo, Etapas, enriquecimento) ou recebe lote vazio; Financeiro é negado; distribuição só para a Administradora. | Coberto |

## Prova

`supabase/tests/leituras_lista_sem_trava_producao.sql`, sobre o esquema de produção (`verificar:base-producao`):

1. positivos por perfil;
2. ausência de `FOR UPDATE` na concessão depois de cada leitura (`pgrowlocks`), com contraprova pela porta antiga;
3. negativos de sessão;
4. eventos;
5. escrita de Etapas ainda na porta com trava.

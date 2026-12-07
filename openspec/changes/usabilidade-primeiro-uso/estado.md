# Estado — usabilidade-primeiro-uso

Base `origin/main` em `8160a179`, item Orca 34. O relatório foi lido e delimita esta entrega. Visão do caso, lista de casos e tour pertencem a frentes paralelas. Próximo passo: implementar e provar os ajustes locais. A autorização existente permanece como contrato.

## PR #297

A implementação cobre o catálogo com as 27 dicas e as superfícies sob esta frente. O formulário do Diário usa a data civil de São Paulo, mostra o erro por campo e foca o primeiro erro. O relatório usa a referência do servidor para o mês fechado anterior. O acesso familiar reutiliza os campos autorizados e só executa o encerramento após motivo e confirmação. Quando uma conta antiga não traz nome ou e-mail ao contrato, o cartão indica que a identificação está ausente.

### Evidência e pendências

- `pnpm exec openspec validate usabilidade-primeiro-uso --strict` passou.
- `pnpm run verificar:rapido` passou antes das últimas adequações de provas. As provas Playwright do Diário passaram a 320, 390 e 1440 px e o comparativo antes/depois foi produzido na mesma fixture. [Capturas](../../../docs/auditoria-visual-2026-12/evidencias-usabilidade-34/README.md)
- A revisão local de padrões e aderência conferiu o diff com a base `8160a179` e o relatório. As mutações ainda usam as mesmas rotas e provas de sessão. A revisão por outros agentes foi dispensada pela ordem de execução individual.
- Integração paralela: em Lista, instalar as dicas `aCompletar` e `periodicidade`, usar Casos no resumo, “Busca nesta lista” no filtro e “primeiro caso” no estado vazio. Em Visão, trocar o selo de informação insuficiente pela frequência a combinar e instalar a mesma dica `periodicidade`. A lista e a Visão estão fora do diff direto.
- Próximo passo: concluir as provas focais e a ativação. A revisão final do HEAD e a CI ficam pendentes até os gates rodarem.
- Pedido adicional do dono incorporado. Rótulos visíveis e exemplos fictícios esmaecidos nos campos deste recorte. O gatilho de ajuda entra na mesma linha quando há espaço e os campos sem dica mantêm a sua estrutura.
- `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/acesso-familia-conta.sh` retornou `ORCA27_E2E_OK`, com listagem nominal, vínculo pela Administradora, negativas para Família, CM de outro caso e conta sem sessão, encerramento pelo CM responsável e remoção do caso da conta familiar. Capturas 390/1440 guardadas.

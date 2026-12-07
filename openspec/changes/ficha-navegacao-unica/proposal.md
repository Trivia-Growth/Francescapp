## Why

Item 34, problema 8 da avaliação de usabilidade de 12/2026. A ficha do caso tinha três navegações ao mesmo tempo (lateral "Neste caso" + "Gestão do caso", faixa de abas e o seletor "Seções · …"), com nomes divergentes ("Relatório mensal" × "Relatório à família"). No celular, as abas apareciam cortadas e o seletor vinha embaixo.

## What Changes

- Uma navegação só na ficha da equipe: abas fixas Visão do caso · Diário · Plano de cuidado · Pendências · Tarefas · Documentos · Linha do tempo · Meu turno (cada perfil só vê as que já recebe) e "Mais" com o restante, uma vez cada, agrupado por tarefa e com uma dica por grupo.
- Sai o seletor "Seções · …". "Mais" mostra a seção aberta ali ("Mais · Rede de cuidado"), abre sobre o conteúdo e fecha com Esc, toque fora ou escolha.
- No celular, a mesma faixa rola de lado, com borda esmaecida e a aba atual trazida à vista; "Mais" fica fixo à direita.
- A lateral global e a gaveta "Mais" do app deixam de repetir as seções do caso para a equipe. A busca do topo continua achando-as.
- Um nome só por audiência: "Relatório à família" para a equipe (aba, título do painel, lembretes do Seu dia) e "Relatório do mês" para a família (lateral e ficha).

## Capabilities

### Modified Capabilities

- `interface-e-navegacao`: VIS-015 (navegação única) estendida à ficha do caso.

## Impact

Somente interface: `web/ficha.tsx`, `web/main.ts` (abas fixas), `web/navegacao-casca.tsx`, `web/relatorio-mensal.tsx` e estilos. Ids das seções e endereços `#paciente/<id>/<seção>` não mudam; autorização, audiência por perfil, tela única da ficha e leituras sob demanda ficam intactas. Família sem mudança de navegação (decisão da coordenação de 07/12/2026), só o rótulo do relatório na lateral.

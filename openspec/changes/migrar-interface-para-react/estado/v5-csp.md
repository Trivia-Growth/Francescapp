# V5 — CSP real em telas montadas; violação de Trusted Types do Zod

- **Achado (produção, 01/12):** ao abrir `https://ffcmapp.netlify.app/`, o console mostrava
  "This document requires 'TrustedScript' assignment". Pelo evento `securitypolicyviolation`,
  a origem era o chunk `configuracao-sistema-*.js`, amostra `Function|(\n) {\n\n})`. É a
  sondagem `allowsEval` do Zod 4 (`try { Function("") } catch {}`), rodada a cada
  `z.object()` construído.
- **O que deixava de funcionar:** nada. O Zod captura a exceção e valida no modo
  interpretado. A prova antiga dependia justamente dessa violação para mostrar Trusted Types
  em vigor. O efeito era só o erro no console em toda abertura da aplicação, o que também
  esconderia uma violação real.
- **Correção, sem mexer na CSP:** `web/zod-configurado.ts` liga `config({ jitless: true })`
  e reexporta `zod/v4`. Um alias em `web/vite.config.ts` faz `import … from 'zod'` resolver
  para ele. Um import no ponto de entrada não bastou, por ordem de avaliação: os contratos
  vão para um chunk compartilhado que roda inteiro antes do corpo da entrada. Com o alias,
  todo contrato depende do módulo configurado. O modo de validação é o mesmo de antes; muda
  só que o Zod não sonda mais.
- **Prova (V5):** `scripts/prova-celular/trusted-types-producao.mjs` roda sobre o
  `build:web` servido pelo `vite preview`, com a CSP do arquivo (`style-src 'self'`,
  `require-trusted-types-for 'script'`, sem `unsafe-*`). Ele mostra Trusted Types em vigor:
  `innerHTML` com texto cru lança `TypeError` (o `eval` injetado pelo protocolo de depuração
  escapa da checagem e por isso não serve de prova). Depois percorre o acesso com uma
  entrada interna recusada, Carteira, Início, Regras, as 19 seções da ficha e as 13 áreas da
  Administração, e exige zero `securitypolicyviolation` e zero erro de página. A Carteira com
  resposta inválida continua recusada.
- **Contraprova:** sem o alias, a varredura falhou com as violações `Function` do Zod.
  Restaurado, passou. Na main `ea7114f`, a mesma varredura falha da mesma forma.
- Ativação local (01/12): lint, typecheck, contratos, cadastro, funções, proxy, web (997),
  `build:web`, a varredura de CSP, configuração e `verificar:celular` (158) passaram. RLS
  local saiu 0. `typecheck:deno` não rodou (deno ausente).

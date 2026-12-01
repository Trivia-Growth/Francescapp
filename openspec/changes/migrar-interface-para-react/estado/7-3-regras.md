# Tarefa 7.3 — textos `ffcm.regras.*` com marcador de semente

- **Situação (conferida pela coordenação em produção, só leitura, 01/12):** as quatro chaves
  (`funcionamento`, `periodos`, `canais`, `diario`) ainda tinham o texto de semente
  "Preencha aqui…" da migration `20261119320000_regras_atendimento_publicas.sql`, com
  `ffcm.regras.ativa = true`. Família, paciente e profissional viam as instruções como se
  fossem a regra.
- **Guarda (decisão da coordenação, opção b):** `TelaRegrasAtendimento` trata o valor que
  começa com "Preencha aqui" como não publicado (`eTextoDeSemente`). Quem não administra vê
  "A equipe ainda não publicou este texto.". Quem administra vê também que aquele é o texto
  de partida, oculto para os demais, com o caminho "Administração → Configuração", onde os
  textos já são editáveis (sem migration). `podeEditar` usa a mesma regra que libera a área
  Configuração (perfil administrador).
- **Pendência de conteúdo (registrada, fora da engenharia):** os quatro textos definitivos
  são regras de negócio da Edilaine. A coordenação pediu os textos ao dono, e o
  preenchimento é feito na Configuração.
- **Prova:** Vitest em `regras-atendimento.test.ts`, com dois casos novos: família sem o
  texto de semente e sem o atalho; administrador com o atalho e sem o texto de semente.
  Chromium em `regras-texto-semente.pw.ts`, com as quatro chaves exatamente como a semente
  as grava, nos dois perfis, a 320, 390 e 1440 px, sem rolagem horizontal e com axe zero.
- **Contraprova:** com a guarda desligada, o Chromium encontrou "Preencha aqui por onde pedir
  ajuda…" na tela. Revertida, passou.
- Capturas antes e depois (profissional e administrador, 390 e 1440 px) em
  `docs/auditoria-visual-2026-11/tarefa-73-*`.
- Ativação local (01/12): lint, typecheck, contratos, cadastro, funções, proxy, web (999),
  build, Trusted Types, configuração e `verificar:celular` (160) passaram. RLS local saiu 0.
  `typecheck:deno` não rodou (deno ausente).

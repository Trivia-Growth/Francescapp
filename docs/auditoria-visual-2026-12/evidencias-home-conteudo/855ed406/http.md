# Chromium sobre HTTP · 855ed406

Chromium 159.0.8154.6, Node v22.23.5. Cada visita abriu a rota real de bootstrap do servidor manual, que configurou a conta fictícia. O servidor respondeu as chamadas de API em loopback. Antes do bootstrap, a mesma origem devolveu 401 a GET /api/sessao sem cookie. As portas abaixo registram a execução e foram encerradas ao fim.

| Largura | Perfil | Ação | Endereço local usado | Captura |
| ---: | --- | --- | --- | --- |
| 1440 | familia | Negativa | `http://127.0.0.1:33117/_francescato` | [Negativa](http/capturas/negativa-familia-1440.png) |
| 1440 | administrador | Negativa | `http://127.0.0.1:44265/_francescato` | [Negativa](http/capturas/negativa-administrador-1440.png) |
| 1440 | profissional | Abrir agenda Consultar compromissos | `http://127.0.0.1:40443/_francescato` | [Minha agenda](http/capturas/ver-agenda-1440.png) |
| 1440 | profissional | Verificar disponibilidade para agendar | `http://127.0.0.1:45461/_francescato` | [Novo compromisso](http/capturas/agendar-compromisso-1440.png) |
| 1440 | profissional | Verificar disponibilidade para agendar | `http://127.0.0.1:45015/_francescato` | [Minha agenda](http/capturas/agenda-sem-escrita-1440.png) |
| 1440 | profissional | Abrir Diário Selecionar um caso | `http://127.0.0.1:37581/_francescato` | [Diário e evolução](http/capturas/consultar-diario-1440.png) |
| 1440 | profissional | Registrar evolução No Diário de um caso | `http://127.0.0.1:43967/_francescato` | [Registrar evolução profissional](http/capturas/registrar-evolucao-1440.png) |
| 1440 | profissional | Consultar documentos Selecionar um caso | `http://127.0.0.1:46765/_francescato` | [Nenhum documento anexado a este caso ainda.](http/capturas/consultar-documentos-1440.png) |
| 1440 | profissional | Anexar documento Selecionar um caso | `http://127.0.0.1:36233/_francescato` | [Anexar documento](http/capturas/anexar-documento-1440.png) |
| 1440 | profissional | Abrir meu turno Selecionar um caso | `http://127.0.0.1:37489/_francescato` | [Meu turno](http/capturas/meu-turno-1440.png) |
| 1440 | administrador | Novo caso Cadastrar pessoa | `http://127.0.0.1:42873/_francescato` | [Novo paciente](http/capturas/novo-caso-1440.png) |
| 390 | familia | Negativa | `http://127.0.0.1:44467/_francescato` | [Negativa](http/capturas/negativa-familia-390.png) |
| 390 | administrador | Negativa | `http://127.0.0.1:42933/_francescato` | [Negativa](http/capturas/negativa-administrador-390.png) |
| 390 | profissional | Abrir agenda | `http://127.0.0.1:37223/_francescato` | [Minha agenda](http/capturas/ver-agenda-390.png) |
| 390 | profissional | Verificar disponibilidade para agendar | `http://127.0.0.1:33969/_francescato` | [Novo compromisso](http/capturas/agendar-compromisso-390.png) |
| 390 | profissional | Verificar disponibilidade para agendar | `http://127.0.0.1:38749/_francescato` | [Minha agenda](http/capturas/agenda-sem-escrita-390.png) |
| 390 | profissional | Abrir Diário | `http://127.0.0.1:36535/_francescato` | [Diário e evolução](http/capturas/consultar-diario-390.png) |
| 390 | profissional | Registrar evolução | `http://127.0.0.1:39365/_francescato` | [Registrar evolução profissional](http/capturas/registrar-evolucao-390.png) |
| 390 | profissional | Consultar documentos | `http://127.0.0.1:38585/_francescato` | [Nenhum documento anexado a este caso ainda.](http/capturas/consultar-documentos-390.png) |
| 390 | profissional | Anexar documento | `http://127.0.0.1:34069/_francescato` | [Anexar documento](http/capturas/anexar-documento-390.png) |
| 390 | profissional | Abrir meu turno | `http://127.0.0.1:38485/_francescato` | [Meu turno](http/capturas/meu-turno-390.png) |
| 390 | administrador | Novo caso | `http://127.0.0.1:43041/_francescato` | [Novo paciente](http/capturas/novo-caso-390.png) |

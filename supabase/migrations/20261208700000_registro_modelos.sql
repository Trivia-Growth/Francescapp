-- FR-108. Modelos sem dados de caso, editáveis pelo catálogo versionado existente.
insert into identidade.configuracao_sistema
  (id, chave, valor, tipo, rotulo, descricao, exposicao)
values
  (
    gen_random_uuid(), 'ffcm.registro.modelos',
    '[
      "Fonoaudiologia | Fonoaudiologia | Descreva a atividade e a resposta durante a comunicação.",
      "Psicologia | Psicologia | Registre a atividade, o progresso observado e o próximo passo.",
      "Terapia ocupacional | Terapia ocupacional | Descreva a atividade e a participação observada.",
      "Fisioterapia | Fisioterapia | Registre a atividade e a resposta ao movimento.",
      "Psicopedagogia | Psicopedagogia | Descreva a atividade e o progresso na aprendizagem."
    ]'::jsonb,
    'lista', 'Modelos de registro rápido',
    'Uma linha por modelo: Tipo | Área da síntese profissional | Orientação de preenchimento. Ajuste as áreas no próprio catálogo do Diário. Use apenas exemplos genéricos, sem nomes ou dados de casos.',
    'servidor'
  );

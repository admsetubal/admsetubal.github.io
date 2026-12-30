-- Versão 2: valores iniciais das listas. Não substitui o que já existir.
INSERT INTO cargos(id, nome, exige_departamento, ordem)
SELECT lower(hex(randomblob(16))), v.column1, v.column2, v.column3 FROM (VALUES
  ('Membro', 0, 1), ('Cooperador(a)', 0, 2), ('Diácono(isa)', 0, 3), ('Presbítero', 0, 4),
  ('Evangelista', 0, 5), ('Missionário(a)', 0, 6), ('Líder', 1, 7)) AS v
WHERE NOT EXISTS (SELECT 1 FROM cargos);

INSERT INTO categorias_agenda(id, nome, ordem)
SELECT lower(hex(randomblob(16))), v.column1, v.column2 FROM (VALUES
  ('Congresso ou evento festivo', 1), ('Curso', 2), ('Ação social', 3), ('Culto externo', 4),
  ('Reunião de obreiros', 5), ('Reunião geral ou assembleia', 6), ('Batismo', 7),
  ('Encerramento da EBD', 8)) AS v
WHERE NOT EXISTS (SELECT 1 FROM categorias_agenda);

PRAGMA user_version = 2;

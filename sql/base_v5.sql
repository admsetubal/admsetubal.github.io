-- Versão 5: sexo na ficha, responsável só em texto e o cargo de líder volta a pedir departamento.
ALTER TABLE membros ADD COLUMN sexo TEXT CHECK (sexo IN ('M','F'));
UPDATE membros SET sexo = 'M' WHERE id IN (SELECT parente_id FROM vinculos WHERE tipo = 'pai');
UPDATE membros SET sexo = 'F' WHERE sexo IS NULL AND id IN (SELECT parente_id FROM vinculos WHERE tipo = 'mae');

-- Quem está ligado como cônjuge é casado: sem isto, o campo ficaria escondido na ficha.
UPDATE membros SET estado_civil = 'casado' WHERE estado_civil IS NULL AND id IN (
  SELECT membro_id FROM vinculos WHERE tipo = 'conjuge' UNION SELECT parente_id FROM vinculos WHERE tipo = 'conjuge');

UPDATE membros SET responsavel_externo = (
  SELECT p.nome || coalesce(', +' || p.telefone, '') FROM vinculos v JOIN membros p ON p.id = v.parente_id
  WHERE v.membro_id = membros.id AND v.tipo = 'responsavel')
WHERE responsavel_externo IS NULL AND id IN (SELECT membro_id FROM vinculos WHERE tipo = 'responsavel');
DELETE FROM vinculos WHERE tipo = 'responsavel';

UPDATE cargos SET exige_departamento = 1 WHERE nome LIKE 'Líder%' OR nome LIKE 'LÍDER%' OR nome LIKE 'líder%' OR nome LIKE 'lider%';

PRAGMA user_version = 5;

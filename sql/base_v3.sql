-- Versão 3: telefone do visitante opcional, matrículas nunca repetidas e texto do anúncio.
CREATE TABLE visitantes_novo (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
  telefone TEXT CHECK (telefone IS NULL OR length(trim(telefone)) > 0),
  data_visita TEXT NOT NULL DEFAULT (date('now','localtime')) CHECK (date(data_visita) IS NOT NULL),
  culto TEXT,
  convidado_por TEXT,
  observacoes TEXT,
  autoriza_anuncio INTEGER NOT NULL DEFAULT 0 CHECK (autoriza_anuncio IN (0,1)),
  lote_id TEXT REFERENCES lotes_visitantes(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  membro_id TEXT REFERENCES membros(id) ON DELETE SET NULL,
  convertido_em TEXT
);
INSERT INTO visitantes_novo(id, nome, telefone, data_visita, culto, convidado_por, observacoes,
  autoriza_anuncio, lote_id, criado_em, membro_id, convertido_em)
SELECT id, nome, telefone, data_visita, culto, convidado_por, observacoes,
  autoriza_anuncio, lote_id, criado_em, membro_id, convertido_em FROM visitantes;
DROP TABLE visitantes;
ALTER TABLE visitantes_novo RENAME TO visitantes;
CREATE INDEX ix_visitantes_data ON visitantes(data_visita);
CREATE INDEX ix_visitantes_telefone ON visitantes(telefone);
CREATE INDEX ix_membros_telefone ON membros(telefone);

CREATE TABLE contadores (
  nome TEXT PRIMARY KEY,
  valor INTEGER NOT NULL
);
INSERT INTO contadores(nome, valor) SELECT 'matricula', coalesce(max(matricula), 0) FROM membros;

INSERT INTO modelos_texto(id, tipo, nome, corpo, padrao)
SELECT lower(hex(randomblob(16))), 'anuncio_visitantes', 'Anúncio de visitantes',
  '*Visitantes de {data}*' || char(10) || char(10) || '{lista}' || char(10) || char(10) || 'Sejam bem-vindos!', 1
WHERE NOT EXISTS (SELECT 1 FROM modelos_texto WHERE tipo = 'anuncio_visitantes' AND padrao = 1);

PRAGMA user_version = 3;

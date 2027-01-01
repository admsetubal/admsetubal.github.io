-- Par de chaves do tablet da receção: ele fecha os registos com a pública e só esta base os abre.
CREATE TABLE chave_rececao (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  publica TEXT NOT NULL,
  privada TEXT NOT NULL,
  criada_em TEXT NOT NULL DEFAULT (datetime('now'))
);

PRAGMA user_version = 6;

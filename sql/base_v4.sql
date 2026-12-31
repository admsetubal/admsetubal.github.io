-- Versão 4: palavra-passe por utilizador, família, congregações, estados novos.
-- A app desliga as chaves estrangeiras durante esta passagem e verifica-as no fim.
DROP TRIGGER tr_mudanca_confirmada;

CREATE TABLE congregacoes (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
  ordem INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1))
);
INSERT INTO congregacoes(id, nome, ordem) VALUES (lower(hex(randomblob(16))), 'Sede', 1);

CREATE TABLE opcoes (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
INSERT INTO opcoes(chave, valor) VALUES ('usar_ministerios', '0'), ('usar_grupos', '0');

CREATE TABLE membros_novo (
  id TEXT PRIMARY KEY,
  matricula INTEGER NOT NULL UNIQUE,
  nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
  data_nascimento TEXT NOT NULL CHECK (date(data_nascimento) IS NOT NULL),
  estado_civil TEXT CHECK (estado_civil IN ('solteiro','casado','viuvo','divorciado')),
  morada TEXT,
  telefone TEXT CHECK (telefone IS NULL OR length(trim(telefone)) > 0),
  email TEXT,
  batismo_aguas INTEGER NOT NULL DEFAULT 0 CHECK (batismo_aguas IN (0,1)),
  data_batismo TEXT CHECK (data_batismo IS NULL OR date(data_batismo) IS NOT NULL),
  status TEXT NOT NULL DEFAULT 'congregando' CHECK (status IN ('ativo','inativo','congregando','experiencia',
    'transito','disciplina','transferido','desligado','excluido','falecido')),
  congregacao_id TEXT REFERENCES congregacoes(id) ON DELETE RESTRICT,
  grupo_id TEXT REFERENCES grupos(id) ON DELETE RESTRICT,
  responsavel_externo TEXT,
  maioridade_vista TEXT,
  data_consentimento TEXT,
  data_cadastro TEXT NOT NULL DEFAULT (date('now','localtime')),
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (batismo_aguas = 1 OR data_batismo IS NULL)
);
INSERT INTO historico_status(id, membro_id, status_anterior, status_novo)
SELECT lower(hex(randomblob(16))), id, 'visitante', 'congregando' FROM membros WHERE status = 'visitante';
INSERT INTO membros_novo(id, matricula, nome, data_nascimento, morada, telefone, email, batismo_aguas, data_batismo,
  status, congregacao_id, grupo_id, data_consentimento, data_cadastro, criado_em, atualizado_em)
SELECT id, matricula, nome, data_nascimento, morada, telefone, email, batismo_aguas, data_batismo,
  CASE status WHEN 'visitante' THEN 'congregando' ELSE status END, (SELECT id FROM congregacoes), grupo_id,
  data_consentimento, data_cadastro, criado_em, atualizado_em FROM membros;
DROP TABLE membros;
ALTER TABLE membros_novo RENAME TO membros;
CREATE INDEX ix_membros_nome ON membros(nome COLLATE NOCASE);
CREATE INDEX ix_membros_status ON membros(status);
CREATE INDEX ix_membros_cadastro ON membros(data_cadastro);
CREATE INDEX ix_membros_batismo ON membros(data_batismo);
CREATE INDEX ix_membros_telefone ON membros(telefone);
CREATE INDEX ix_membros_aniversario ON membros(strftime('%m-%d', data_nascimento));

-- "parente_id" é o pai, a mãe, o cônjuge ou o responsável de "membro_id".
CREATE TABLE vinculos (
  id TEXT PRIMARY KEY,
  membro_id TEXT NOT NULL REFERENCES membros(id) ON DELETE CASCADE,
  parente_id TEXT NOT NULL REFERENCES membros(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('pai','mae','conjuge','responsavel')),
  CHECK (membro_id <> parente_id),
  UNIQUE (membro_id, tipo)
);
CREATE INDEX ix_vinculos_parente ON vinculos(parente_id);

CREATE TRIGGER tr_membro_novo AFTER INSERT ON membros BEGIN
  INSERT INTO historico_status(id, membro_id, status_novo)
  VALUES (lower(hex(randomblob(16))), NEW.id, NEW.status);
END;
CREATE TRIGGER tr_membro_status AFTER UPDATE OF status ON membros
WHEN OLD.status <> NEW.status BEGIN
  INSERT INTO historico_status(id, membro_id, status_anterior, status_novo)
  VALUES (lower(hex(randomblob(16))), NEW.id, OLD.status, NEW.status);
END;
CREATE TRIGGER tr_mudanca_confirmada AFTER UPDATE OF estado ON documentos
WHEN NEW.tipo = 'carta_mudanca' AND NEW.estado = 'confirmado' AND OLD.estado <> 'confirmado' BEGIN
  UPDATE membros SET status = 'transferido', atualizado_em = datetime('now') WHERE id = NEW.membro_id;
END;

-- O cofre guarda a palavra-passe dos backups, fechada com a palavra-passe de cada pessoa.
CREATE TABLE utilizadores_novo (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('admin','lideranca','rececao','leitura')),
  cofre TEXT,
  cofre_sal TEXT,
  cofre_iv TEXT,
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1))
);
INSERT INTO utilizadores_novo(id, nome, perfil, ativo) SELECT id, nome, perfil, ativo FROM utilizadores;
DROP TABLE utilizadores;
ALTER TABLE utilizadores_novo RENAME TO utilizadores;

PRAGMA user_version = 4;

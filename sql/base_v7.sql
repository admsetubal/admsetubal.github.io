-- Uma visita pode ser de uma pessoa ou de uma igreja, com quem a representa.
ALTER TABLE visitantes ADD COLUMN tipo TEXT NOT NULL DEFAULT 'pessoa' CHECK (tipo IN ('pessoa','igreja'));
ALTER TABLE visitantes ADD COLUMN representante TEXT;

PRAGMA user_version = 7;

-- Diz se as últimas alterações já estão no Google Drive.
ALTER TABLE dispositivo ADD COLUMN alteracoes_sem_drive INTEGER NOT NULL DEFAULT 1 CHECK (alteracoes_sem_drive IN (0,1));

PRAGMA user_version = 2;

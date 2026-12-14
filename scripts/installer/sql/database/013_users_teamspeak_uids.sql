-- Migration 013: mais de um UID do TeamSpeak por jogador (uma identidade por computador).
-- teamspeak_uid passa a guardar os UIDs separados por vírgula (UID é base64, sem vírgula); até 5
-- UIDs de 44 caracteres cabem em 255. Valor com um UID (da 012) continua válido.

ALTER TABLE users
  MODIFY COLUMN teamspeak_uid VARCHAR(255) NULL DEFAULT NULL;

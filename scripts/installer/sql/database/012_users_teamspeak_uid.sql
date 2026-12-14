-- Migration 012: vínculo do jogador com o TeamSpeak (voz por time no round faca).
-- UID da identidade do TeamSpeak (base64: 28 caracteres no TS3, 44 no TS6). NULL = sem vínculo.

ALTER TABLE users
  ADD COLUMN teamspeak_uid VARCHAR(64) NULL DEFAULT NULL AFTER steam_id;

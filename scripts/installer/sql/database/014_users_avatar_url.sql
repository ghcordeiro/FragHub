-- Migration 014: foto do perfil Steam do jogador (URL de avatars.*.steamstatic.com).
-- Preenchida ao vincular a Steam, a cada login via Steam e pelo POST /players/me/steam-sync.

ALTER TABLE users
  ADD COLUMN avatar_url VARCHAR(512) NULL DEFAULT NULL AFTER display_name;

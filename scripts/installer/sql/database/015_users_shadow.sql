-- Migration 015: jogador "sombra".
-- shadow = 1: conta criada pelo webhook do MatchZy para quem jogou sem conta no portal (steam_id e nome do jogo,
-- email steam_<id>@steam.local, senha aleatória que ninguém sabe). Conta no ranking e no ELO.
-- Vira 0 no primeiro login pela Steam. Enquanto for 1, quem vincula essa Steam a outra conta absorve o sombra.

ALTER TABLE users
  ADD COLUMN shadow TINYINT(1) NOT NULL DEFAULT 0 AFTER role;

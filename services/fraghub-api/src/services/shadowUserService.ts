import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Knex } from 'knex';
import logger from '../logger';
import { applySteamProfile, fetchSteamProfile } from './steamProfileService';
import { findUserBySteamId, insertUser, type UserRow } from './userService';

/**
 * Jogador "sombra" (users.shadow = 1): quem jogou no servidor sem conta no portal. Criado pelo webhook do MatchZy
 * com o mesmo email do login Steam (steam_<id>@steam.local) e senha aleatória que ninguém sabe, para entrar em
 * stats, ELO e ranking. O primeiro login pela Steam cai nesta mesma conta (busca por steam_id) e zera o shadow.
 */

const STEAM_EMAIL_DOMAIN = '@steam.local';

function shadowName(steamId: string, name: string | null): string {
  const clean = (name ?? '').replace(/\p{Cc}/gu, '').trim();
  return clean ? clean.slice(0, 120) : `Steam ${steamId.slice(-6)}`;
}

/**
 * user_id das estatísticas de um jogador: a conta com esse steam_id, ou um sombra novo. Banido fica sem user_id
 * (fora do ranking e do ELO), como antes.
 */
export async function playerUserId(
  trx: Knex,
  steamId: string,
  name: string | null,
): Promise<number | null> {
  const u = await findUserBySteamId(trx, steamId);
  if (u) return u.banned_at == null ? u.id : null;
  // Custo baixo: a senha é aleatória e descartada, só não pode ficar vazia (login por email compara o hash).
  const hash = await bcrypt.hash(randomBytes(32).toString('hex'), 4);
  return insertUser(trx, {
    email: `steam_${steamId}${STEAM_EMAIL_DOMAIN}`,
    password_hash: hash,
    display_name: shadowName(steamId, name),
    role: 'player',
    steam_id: steamId,
    shadow: true,
  });
}

/** Sombra que nunca entrou no portal: pode ser absorvido por quem vincula a Steam dele. */
export function isAbsorbableShadow(u: UserRow): boolean {
  return Boolean(u.shadow) && u.email.endsWith(STEAM_EMAIL_DOMAIN);
}

/**
 * Passa tudo do sombra para a conta que está vinculando a Steam: stats, elo_history, fila e bans; o ELO do sombra
 * (se a conta ainda não tem histórico) e o ban, se houver. O sombra não é apagado: fica sem steam_id, com email
 * trocado (libera o steam_<id>@steam.local) e marcado como banido com o motivo "mesclado", fora das listagens.
 * Rodar dentro da transação do vínculo.
 */
export async function absorbShadowUser(trx: Knex, shadow: UserRow, target: UserRow): Promise<void> {
  const targetHasHistory = await trx('elo_history').where({ user_id: target.id }).first();
  for (const table of ['stats', 'elo_history', 'queue_players']) {
    await trx(table).where({ user_id: shadow.id }).update({ user_id: target.id });
  }
  await trx('player_bans').where({ player_id: shadow.id }).update({ player_id: target.id });
  await trx('users')
    .where({ id: target.id })
    .update({
      ...(targetHasHistory ? {} : { elo_rating: shadow.elo_rating }),
      ...(shadow.banned_at != null && target.banned_at == null
        ? { banned_at: shadow.banned_at, banned_reason: shadow.banned_reason }
        : {}),
      updated_at: trx.fn.now(),
    });
  await trx('users')
    .where({ id: shadow.id })
    .update({
      steam_id: null,
      email: `steam_${shadow.steam_id}+mesclado${shadow.id}${STEAM_EMAIL_DOMAIN}`,
      banned_at: shadow.banned_at ?? trx.fn.now(),
      banned_reason: `Conta sombra mesclada na conta #${target.id}`,
      updated_at: trx.fn.now(),
    });
  logger.info('[SHADOW] sombra absorvido', { shadowId: shadow.id, userId: target.id });
}

/**
 * Nome e foto da Steam para os sombras sem foto, um por vez (a Steam devolve 429 se apertar). Fora da transação e
 * sem await no webhook: Steam fora do ar não atrasa a partida; falha deixa o nome do jogo.
 */
export async function refreshShadowProfiles(knex: Knex, steamIds: string[]): Promise<void> {
  for (const steamId of steamIds) {
    try {
      const u = await findUserBySteamId(knex, steamId);
      if (!u || !u.shadow || u.avatar_url) continue;
      await applySteamProfile(knex, u.id, await fetchSteamProfile(steamId));
    } catch (e) {
      logger.warn('[SHADOW] perfil Steam não atualizado', {
        steamId,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}

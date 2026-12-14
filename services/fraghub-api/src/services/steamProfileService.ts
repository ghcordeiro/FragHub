import type { Knex } from 'knex';

/** Nome e foto do perfil público da Steam; campo ausente quando não veio ou não passou na validação. */
export type SteamProfile = { name?: string; avatarUrl?: string };

const AVATAR_HOSTS = new Set([
  'avatars.steamstatic.com',
  'avatars.akamai.steamstatic.com',
  'avatars.cloudflare.steamstatic.com',
  'avatars.fastly.steamstatic.com',
]);

function xmlField(xml: string, tag: string): string | undefined {
  const m = xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${tag}>`));
  return m ? (m[1] ?? m[2]) : undefined;
}

/** Só aceita https num host de avatar da Steam (a URL vai para o <img> do portal e para a CSP). */
export function safeSteamAvatarUrl(raw: string | undefined): string | undefined {
  if (!raw || raw.length > 512) return undefined;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' && AVATAR_HOSTS.has(u.hostname) ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Lê o XML de `steamcommunity.com/profiles/<id>/?xml=1`; perfil privado, erro ou XML inválido devolvem {}. */
export function parseSteamProfileXml(xml: string): SteamProfile {
  if (!/<profile>/.test(xml) || xmlField(xml, 'privacyState') !== 'public') return {};
  const name = xmlField(xml, 'steamID')
    ?.replace(/\p{Cc}/gu, '')
    .trim();
  const avatarUrl = safeSteamAvatarUrl(xmlField(xml, 'avatarFull'));
  return {
    ...(name && { name: name.slice(0, 120) }), // users.display_name é VARCHAR(120)
    ...(avatarUrl && { avatarUrl }),
  };
}

/** Busca o perfil público (sem chave da Steam Web API). Nunca lança: falha vira {}. */
export async function fetchSteamProfile(steamId: string): Promise<SteamProfile> {
  if (!/^\d{17}$/.test(steamId)) return {};
  try {
    const res = await fetch(`https://steamcommunity.com/profiles/${steamId}/?xml=1`, {
      signal: AbortSignal.timeout(5000),
      redirect: 'follow',
    });
    if (!res.ok) return {};
    return parseSteamProfileXml(await res.text());
  } catch {
    return {};
  }
}

/** Grava nome e foto que vieram da Steam; o que não veio fica como está. */
export async function applySteamProfile(
  trx: Knex,
  userId: number,
  profile: SteamProfile,
): Promise<void> {
  const fields = {
    ...(profile.name && { display_name: profile.name }),
    ...(profile.avatarUrl && { avatar_url: profile.avatarUrl }),
  };
  if (Object.keys(fields).length === 0) return;
  await trx('users')
    .where({ id: userId })
    .update({ ...fields, updated_at: trx.fn.now() });
}

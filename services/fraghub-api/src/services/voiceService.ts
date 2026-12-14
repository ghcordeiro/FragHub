import type { Knex } from 'knex';
import { loadEnv } from '../config/env';
import logger from '../logger';
import { createTeamSpeakProvider } from './teamspeakVoice';
import { teamspeakUids } from './userService';

/**
 * Voz (TeamSpeak hoje, Discord depois): move os jogadores para o canal do time no início do
 * round faca e devolve todos ao Lobby no fim da partida. Desligado sem config; nunca derruba a partida.
 */

/** Cliente conectado no servidor de voz. */
export type VoiceClient = { id: string; uid: string; nickname: string; channelId: string };

/** Contrato que cada servidor de voz implementa. */
export interface VoiceProvider {
  /** Cria os canais que faltam. Devolve nome -> id. */
  garantirCanais(nomes: string[]): Promise<Map<string, string>>;
  jogadoresConectados(): Promise<VoiceClient[]>;
  mover(jogador: VoiceClient, canalId: string): Promise<void>;
}

/** Jogador no servidor de CS quando o round faca começa (vem do plugin fraghub-voice). */
export type KnifePlayer = { steamId: string; name?: string; side: 'ct' | 't' };
/** Linha de users para o vínculo jogador -> voz. */
export type VoiceLink = {
  steamId: string;
  /** Um UID por computador do jogador; vazio = sem vínculo. */
  teamspeakUids: string[];
  displayName: string | null;
};
export type VoiceChannels = { lobby: string; teamA: string; teamB: string };
export type Movimento = { steamId: string; cliente: VoiceClient; canal: string };

export function voiceChannelsFromEnv(): VoiceChannels {
  const env = loadEnv();
  return {
    lobby: env.TS_CHANNEL_LOBBY,
    teamA: env.TS_CHANNEL_TEAM_A,
    teamB: env.TS_CHANNEL_TEAM_B,
  };
}

export function voiceProviderFromEnv(): VoiceProvider | null {
  const env = loadEnv();
  if (!env.TS_WEBQUERY_URL || !env.TS_WEBQUERY_API_KEY) return null;
  return createTeamSpeakProvider({
    url: env.TS_WEBQUERY_URL,
    apiKey: env.TS_WEBQUERY_API_KEY,
    serverId: env.TS_SERVER_ID,
  });
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * Quem vai para qual canal. O lado no round faca define o time: CT = Time A, TR = Time B
 * (o canal fica com o time a partida toda, mesmo com a troca de lado no intervalo).
 * Vínculo: UIDs do TeamSpeak salvos no perfil (qualquer um conectado serve); sem UID, apelido igual ao nome no FragHub ou no jogo
 * (só se um único cliente tiver esse apelido).
 */
export function planejarMovimentos(
  jogadores: KnifePlayer[],
  vinculos: VoiceLink[],
  conectados: VoiceClient[],
  canais: VoiceChannels,
): { movimentos: Movimento[]; ausentes: string[] } {
  const porSteam = new Map(vinculos.map((v) => [v.steamId, v]));
  const usados = new Set<string>();
  const movimentos: Movimento[] = [];
  const ausentes: string[] = [];
  for (const j of jogadores) {
    const v = porSteam.get(j.steamId);
    const uids = v?.teamspeakUids ?? [];
    let cliente = conectados.find((c) => !usados.has(c.id) && uids.includes(c.uid));
    if (!cliente && uids.length === 0) {
      const nomes = new Set([norm(v?.displayName), norm(j.name)].filter(Boolean));
      const iguais = conectados.filter((c) => !usados.has(c.id) && nomes.has(norm(c.nickname)));
      if (iguais.length === 1) cliente = iguais[0];
    }
    if (!cliente || usados.has(cliente.id)) {
      ausentes.push(j.steamId);
      continue;
    }
    usados.add(cliente.id);
    movimentos.push({
      steamId: j.steamId,
      cliente,
      canal: j.side === 'ct' ? canais.teamA : canais.teamB,
    });
  }
  return { movimentos, ausentes };
}

const erro = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function moverTodos(provider: VoiceProvider, lista: { cliente: VoiceClient; cid: string }[]) {
  let ok = 0;
  for (const { cliente, cid } of lista) {
    try {
      await provider.mover(cliente, cid);
      ok++;
    } catch (e) {
      logger.warn('[VOICE] Falha ao mover cliente', { clid: cliente.id, error: erro(e) });
    }
  }
  return ok;
}

/** Início do round faca: cada jogador para o canal do seu time. */
export async function moverParaTimes(
  jogadores: KnifePlayer[],
  knex: Knex,
  provider: VoiceProvider | null = voiceProviderFromEnv(),
  canais: VoiceChannels = voiceChannelsFromEnv(),
): Promise<void> {
  if (!provider) return;
  try {
    const ids = await provider.garantirCanais([canais.lobby, canais.teamA, canais.teamB]);
    const rows: { steam_id: string; teamspeak_uid: string | null; display_name: string | null }[] =
      jogadores.length === 0
        ? []
        : await knex('users')
            .whereIn(
              'steam_id',
              jogadores.map((j) => j.steamId),
            )
            .select('steam_id', 'teamspeak_uid', 'display_name');
    const vinculos = rows.map((r) => ({
      steamId: String(r.steam_id),
      teamspeakUids: teamspeakUids(r.teamspeak_uid),
      displayName: r.display_name,
    }));
    const conectados = await provider.jogadoresConectados();
    const { movimentos, ausentes } = planejarMovimentos(jogadores, vinculos, conectados, canais);
    const ok = await moverTodos(
      provider,
      movimentos.map((m) => ({ cliente: m.cliente, cid: ids.get(m.canal)! })),
    );
    logger.info('[VOICE] Round faca: jogadores movidos para os times', {
      movidos: ok,
      foraDoTeamSpeak: ausentes,
    });
  } catch (e) {
    logger.warn('[VOICE] Servidor de voz indisponível; partida segue sem mover', {
      error: erro(e),
    });
  }
}

/** Fim da partida: todo mundo que está nos canais dos times volta ao Lobby. */
export async function voltarAoLobby(
  provider: VoiceProvider | null = voiceProviderFromEnv(),
  canais: VoiceChannels = voiceChannelsFromEnv(),
): Promise<void> {
  if (!provider) return;
  try {
    const ids = await provider.garantirCanais([canais.lobby, canais.teamA, canais.teamB]);
    const times = new Set([ids.get(canais.teamA), ids.get(canais.teamB)]);
    const lobby = ids.get(canais.lobby)!;
    const conectados = await provider.jogadoresConectados();
    const ok = await moverTodos(
      provider,
      conectados.filter((c) => times.has(c.channelId)).map((cliente) => ({ cliente, cid: lobby })),
    );
    logger.info('[VOICE] Fim da partida: jogadores de volta ao Lobby', { movidos: ok });
  } catch (e) {
    logger.warn('[VOICE] Servidor de voz indisponível; ninguém voltou ao Lobby', {
      error: erro(e),
    });
  }
}

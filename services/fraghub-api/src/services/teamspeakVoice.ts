import type { VoiceClient, VoiceProvider } from './voiceService';

/** Erro da WebQuery do TeamSpeak (status.code != 0). */
export class TeamSpeakError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(`TeamSpeak ${code}: ${message}`);
  }
}

const ALREADY_MEMBER_OF_CHANNEL = 770;

type Row = Record<string, string>;

/**
 * VoiceProvider pela WebQuery HTTP do TeamSpeak 6 (GET /<sid>/<comando>?params, header x-api-key).
 * A chave precisa de scope "write" (channellist, clientlist, channelcreate, clientmove).
 */
export function createTeamSpeakProvider(cfg: {
  url: string;
  apiKey: string;
  serverId: number;
  timeoutMs?: number;
}): VoiceProvider {
  const base = cfg.url.replace(/\/+$/, '');

  async function call(cmd: string, params: Record<string, string> = {}): Promise<Row[]> {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`${base}/${cfg.serverId}/${cmd}${qs ? `?${qs}` : ''}`, {
      headers: { 'x-api-key': cfg.apiKey },
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 5000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      body?: Row[];
      status?: { code: number; message: string };
    };
    if (json.status?.code !== 0) {
      throw new TeamSpeakError(
        json.status?.code ?? res.status,
        json.status?.message ?? 'sem resposta',
      );
    }
    return json.body ?? [];
  }

  return {
    async garantirCanais(nomes) {
      const ids = new Map((await call('channellist')).map((c) => [c.channel_name, c.cid]));
      for (const nome of nomes) {
        if (ids.has(nome)) continue;
        const [criado] = await call('channelcreate', {
          channel_name: nome,
          channel_flag_permanent: '1',
        });
        ids.set(nome, criado.cid);
      }
      return ids;
    },

    async jogadoresConectados(): Promise<VoiceClient[]> {
      const lista = await call('clientlist', { '-uid': '' });
      return lista
        .filter((c) => c.client_type === '0') // 1 = conexão de query, não é gente
        .map((c) => ({
          id: c.clid,
          uid: c.client_unique_identifier,
          nickname: c.client_nickname,
          channelId: c.cid,
        }));
    },

    async mover(jogador, canalId) {
      if (jogador.channelId === canalId) return;
      try {
        await call('clientmove', { clid: jogador.id, cid: canalId });
      } catch (e) {
        if (e instanceof TeamSpeakError && e.code === ALREADY_MEMBER_OF_CHANNEL) return;
        throw e;
      }
    },
  };
}

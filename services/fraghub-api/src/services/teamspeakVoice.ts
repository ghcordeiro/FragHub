import http from 'node:http';
import https from 'node:https';
import type { VoiceClient, VoiceProvider } from './voiceService';

// node:http e não fetch: o fetch do Node (undici) recusa a porta 10080 da WebQuery ("bad port", lista do padrão Fetch).
function httpGet(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ status: number; raw: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers, timeout: timeoutMs }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => (raw += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, raw }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('TeamSpeak: timeout')));
    req.on('error', reject);
  });
}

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
    const { status, raw } = await httpGet(
      `${base}/${cfg.serverId}/${cmd}${qs ? `?${qs}` : ''}`,
      { 'x-api-key': cfg.apiKey },
      cfg.timeoutMs ?? 5000,
    );
    let json: { body?: Row[]; status?: { code: number; message: string } } = {};
    try {
      json = JSON.parse(raw) as typeof json;
    } catch {
      // resposta sem JSON: cai no erro abaixo com o status HTTP
    }
    if (json.status?.code !== 0) {
      throw new TeamSpeakError(json.status?.code ?? status, json.status?.message ?? 'sem resposta');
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

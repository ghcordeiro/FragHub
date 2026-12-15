import { loadEnv } from '../config/env';

/**
 * Cliente do fraghub-power do lab (GAME_NIGHT_POWER_URL + GAME_NIGHT_POWER_TOKEN): liga/desliga a VM do CS2,
 * estado via OCI + A2S e, pelo agente da VM, RCON e reinício do container. Usado pela noite de jogo, pelos canais
 * do TeamSpeak (no próprio power) e pela página Servidores do admin.
 */

export interface PowerStatus {
  estado: string;
  vm?: string;
  jogadores: number;
  maxJogadores: number | null;
  mapa: string | null;
  ip: string;
  porta: number;
  senha?: string;
  ligadoPor: string | null;
  ligadoEm: string | null;
  usoHojeMin: number;
  tetoMin: number;
}

export class PowerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function powerEnabled(): boolean {
  const env = loadEnv();
  return !!env.GAME_NIGHT_POWER_URL && !!env.GAME_NIGHT_POWER_TOKEN;
}

export async function power<T = PowerStatus>(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const env = loadEnv();
  if (!env.GAME_NIGHT_POWER_URL || !env.GAME_NIGHT_POWER_TOKEN) {
    throw new PowerError(503, 'Noite de jogo não configurada');
  }
  const res = await fetch(`${env.GAME_NIGHT_POWER_URL.replace(/\/+$/, '')}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.GAME_NIGHT_POWER_TOKEN}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  }).catch(() => {
    throw new PowerError(502, 'Serviço de liga/desliga fora do ar');
  });
  const json = (await res.json().catch(() => ({}))) as T & { erro?: string };
  if (!res.ok) {
    // 429 = teto do dia; 409 = VM desligada; 503 = ligando (agente ainda não responde); 400 = pedido recusado.
    // O resto vira 502 (o problema é do serviço, não do pedido).
    throw new PowerError(
      [400, 409, 429, 503].includes(res.status) ? res.status : 502,
      json.erro ?? `fraghub-power ${res.status}`,
    );
  }
  return json;
}

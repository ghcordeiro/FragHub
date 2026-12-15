/**
 * ADMIN-03: Server service layer
 * Handles server lifecycle control (start/stop/restart) and RCON command execution.
 * All systemd calls use fixed service names from config (never interpolate from input).
 *
 * Lab (GAME_NIGHT_POWER_URL): um servidor só, o CS2 da VM da noite de jogo, tudo pelo fraghub-power: estado real
 * (OCI + A2S), ligar/desligar (mesmo caminho do TeamSpeak e da noite de jogo), reiniciar (o agente da VM manda
 * "quit" pelo RCON e o compose sobe o container de novo) e RCON (agente da VM, allowlist conferida lá também).
 */

import { Knex } from 'knex';
import logger from '../logger';
import * as rconService from './rconService';
import * as adminService from './adminService';
import { validateCommand } from './rconService';
import type { AdminAction } from '../types/admin';
import { power, powerEnabled, type PowerStatus } from './gamePower';

export type ServerStatus = 'online' | 'offline' | 'starting' | 'stopping';

export interface ServerView {
  id: string;
  name: string;
  status: ServerStatus;
  players_connected: number;
  /** null = sem medida (o front esconde a coluna se nenhum servidor tiver). */
  uptime: string | null;
  /** true = servidor do lab (fraghub-power): ações e console seguem o estado real. */
  remote: boolean;
  service?: string;
  vm?: string;
  max_players?: number | null;
  map?: string | null;
}

const REMOTE_ID = 'cs2';
const ESTADO: Record<string, ServerStatus> = {
  online: 'online',
  ligando: 'starting',
  desligando: 'stopping',
};
const POWER_ACTION = { start: '/ligar', stop: '/desligar', restart: '/reiniciar' } as const;

export function formatUptime(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

/** Status do fraghub-power para a linha da tabela do admin. */
export function remoteView(s: PowerStatus, now = Date.now()): ServerView {
  const status = ESTADO[s.estado] ?? 'offline';
  const up = s.ligadoEm && status !== 'offline' ? now - Date.parse(s.ligadoEm) : NaN;
  return {
    id: REMOTE_ID,
    name: 'CS2',
    status,
    vm: s.vm,
    players_connected: s.jogadores,
    max_players: s.maxJogadores,
    map: s.mapa,
    uptime: Number.isFinite(up) ? formatUptime(up) : null,
    remote: true,
  };
}

// Server configurations with fixed systemd service names
const SERVER_CONFIG: Record<string, { service: string; rcon_port: number }> = {
  cs2: {
    service: 'cs2-game-server',
    rcon_port: 27015,
  },
  csgo: {
    service: 'csgo-game-server',
    rcon_port: 27015,
  },
};

/**
 * List all configured servers with live status.
 */
export async function listServers(_db: Knex): Promise<ServerView[]> {
  try {
    if (powerEnabled()) return [remoteView(await power('/status'))];

    const servers: ServerView[] = [];

    for (const [server_id, config] of Object.entries(SERVER_CONFIG)) {
      // Instalador avulso: CS:GO só aparece se tiver RCON configurado.
      if (server_id !== 'cs2' && !process.env[`RCON_PASSWORD_${server_id.toUpperCase()}`]) continue;
      const status = await rconService.getServerStatus(server_id);

      servers.push({
        id: server_id,
        name: server_id.toUpperCase(),
        service: config.service,
        remote: false,
        ...status,
      });
    }

    return servers;
  } catch (err) {
    logger.error('[SERVER] listServers failed:', err);
    throw err;
  }
}

/**
 * Control server lifecycle (start/stop/restart).
 * Only allows specified actions; service names come from config, never from input.
 */
export async function controlServer(
  db: Knex,
  server_id: string,
  action: 'start' | 'stop' | 'restart',
  admin_id: number,
  ip_address: string | undefined,
): Promise<{ server_id: string; action: string; status: string; server?: ServerView }> {
  try {
    // Validate action
    if (!['start', 'stop', 'restart'].includes(action)) {
      throw new Error('Invalid action');
    }

    let server: ServerView | undefined;
    if (powerEnabled()) {
      if (server_id !== REMOTE_ID) throw new Error('Server not found');
      const row = await db('users').where({ id: admin_id }).first();
      const quem = `portal:${row?.display_name ?? row?.email ?? admin_id}`;
      logger.info(`[SERVER] ${action.toUpperCase()} ${server_id} por ${quem} (fraghub-power)`);
      const r = await power<PowerStatus | { reiniciando: boolean }>(POWER_ACTION[action], 'POST', {
        quem,
      });
      if ('estado' in r) server = remoteView(r);
    } else {
      // Look up server config (never interpolate server_id into shell command)
      const config = SERVER_CONFIG[server_id];
      if (!config) {
        throw new Error('Server not found');
      }

      // In production, would call: systemctl {action} {service}
      // For v0.6, log and return mock response
      logger.info(
        `[SERVER] ${action.toUpperCase()} server ${server_id} (service: ${config.service})`,
      );
    }

    // Log audit
    const action_type =
      action === 'start' ? 'server_start' : action === 'stop' ? 'server_stop' : 'server_restart';
    await adminService.createAuditLog(
      db,
      admin_id,
      action_type as AdminAction,
      'server',
      undefined,
      { server_id, action },
      ip_address,
    );

    return {
      server_id,
      action,
      status: 'success',
      server,
    };
  } catch (err) {
    logger.error('[SERVER] controlServer failed:', err);
    throw err;
  }
}

/**
 * Execute a validated RCON command on a server.
 * Sanitizes, validates, executes, and logs.
 */
export async function executeRconCommand(
  db: Knex,
  server_id: string,
  command: string,
  admin_id: number,
  ip_address: string | undefined,
): Promise<{ output: string; command_sanitized: string }> {
  try {
    // Look up server config
    const remote = powerEnabled();
    if (remote ? server_id !== REMOTE_ID : !SERVER_CONFIG[server_id]) {
      throw new Error('Server not found');
    }

    // Sanitize and validate
    const sanitized = rconService.sanitizeCommand(command);
    const validation = validateCommand(sanitized);

    if (!validation.valid) {
      throw new Error(validation.reason || 'Command not allowed');
    }

    // Execute (lab: agente da VM, pelo fraghub-power)
    const result = remote
      ? {
          output:
            (await power<{ saida: string }>('/rcon', 'POST', { comando: sanitized })).saida ||
            '(sem saída)',
        }
      : await rconService.executeRcon(server_id, sanitized);

    // Log audit (fire-and-forget, never block response)
    await adminService.createAuditLog(
      db,
      admin_id,
      'rcon_command',
      'server',
      undefined,
      {
        server_id,
        command: sanitized,
        output_lines: result.output.split('\n').length,
      },
      ip_address,
    );

    return {
      output: result.output,
      command_sanitized: sanitized,
    };
  } catch (err) {
    logger.error('[SERVER] executeRconCommand failed:', err);
    throw err;
  }
}

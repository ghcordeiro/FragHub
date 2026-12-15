import { config } from 'dotenv';
import { z } from 'zod';

config();

const envSchema = z
  .object({
    PORT: z.coerce.number().default(3001),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    LOG_LEVEL: z.string().default('info'),
    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().default(3306),
    DB_NAME: z.string().min(1),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    // Login com Google é opcional: sem os três, /api/auth/google volta ao login com error=google_disabled.
    GOOGLE_CLIENT_ID: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
    GOOGLE_CLIENT_SECRET: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
    GOOGLE_REDIRECT_URI: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().url().optional(),
    ),
    FRONTEND_URL: z.string().url(),
    STEAM_REALM: z.string().url(),
    STEAM_RETURN_URL: z.string().url(),
    STEAM_STATE_SECRET: z.string().min(32),
    WEBHOOK_SECRET: z.string().min(32),
    COOKIE_SECURE: z
      .preprocess((v) => String(v).toLowerCase() !== 'false', z.boolean())
      .default(true),
    DISCORD_WEBHOOK_URL: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().url().optional(),
    ),
    GAME_SERVER_CONNECT: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
    // K do Elo de time (eloService.computeMatchElo): times iguais = ±K/2 de base, antes do desempenho.
    ELO_K: z.coerce.number().int().min(1).max(100).default(30),
    // Phase 5: Matchmaking Queue Configuration
    MAX_ELO_DIFF: z.coerce
      .number()
      .default(50)
      .describe('Maximum ELO difference between team averages'),
    QUEUE_TIMEOUT_MINUTES: z.coerce
      .number()
      .default(10)
      .describe('Minutes of inactivity before removal from queue'),
    QUEUE_MAP_POOL: z
      .string()
      .default('de_dust2,de_mirage,de_inferno,de_nuke,de_overpass,de_ancient,de_anubis')
      .describe('Comma-separated list of available maps'),
    VETO_TIMEOUT_SECONDS: z.coerce
      .number()
      .default(30)
      .describe('Seconds per veto turn before auto-ban'),
    MATCHZY_BACKUP_PATH: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
    // Voz (TeamSpeak 6 WebQuery). Sem URL e chave, a voz fica desligada.
    TS_WEBQUERY_URL: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().url().optional(),
    ),
    TS_WEBQUERY_API_KEY: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
    // Noite de jogo: serviço fraghub-power do lab (liga/desliga a VM do CS2). Sem URL e token, as rotas dão 503.
    GAME_NIGHT_POWER_URL: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().url().optional(),
    ),
    GAME_NIGHT_POWER_TOKEN: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
    TS_SERVER_ID: z.coerce.number().int().positive().default(1),
    TS_CHANNEL_LOBBY: z.string().min(1).default('Lobby'),
    TS_CHANNEL_TEAM_A: z.string().min(1).default('Time A'),
    TS_CHANNEL_TEAM_B: z.string().min(1).default('Time B'),
    // Skins (WeaponPaints): desligadas por padrão (risco de ban do GSLT). Ligadas, a API lê e grava as
    // tabelas wp_* no banco próprio do plugin, com o usuário que o instalador cria só para ele.
    FRAGHUB_ENABLE_SKINS: z.preprocess((v) => String(v ?? '').trim() === '1', z.boolean()),
    SKINS_DB_HOST: z.string().min(1).default('127.0.0.1'),
    SKINS_DB_PORT: z.coerce.number().default(3306),
    SKINS_DB_NAME: z.string().min(1).default('fraghub_skins'),
    SKINS_DB_USER: z.string().min(1).default('fraghub_skins'),
    SKINS_DB_PASSWORD: z.preprocess(
      (v) => (v === undefined || v === null || String(v).trim() === '' ? undefined : String(v)),
      z.string().optional(),
    ),
    /** Diretório com os JSON do catálogo (o `data/` do pacote do WeaponPaints). */
    SKINS_CATALOG_PATH: z.preprocess(
      (v) =>
        v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim(),
      z.string().optional(),
    ),
  })
  .refine((e) => !e.FRAGHUB_ENABLE_SKINS || !!e.SKINS_DB_PASSWORD, {
    message: 'SKINS_DB_PASSWORD é obrigatório com FRAGHUB_ENABLE_SKINS=1',
    path: ['SKINS_DB_PASSWORD'],
  });

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function loadEnv(): Env {
  if (cached) {
    return cached;
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('[FATAL] Invalid environment', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  cached = parsed.data;
  return cached;
}

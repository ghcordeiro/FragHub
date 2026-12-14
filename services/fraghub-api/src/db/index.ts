import { config } from 'dotenv';
import knex, { Knex } from 'knex';
import { loadEnv } from '../config/env';

config();

export const db: Knex = knex({
  client: 'mysql2',
  connection: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? '3306'),
    user: process.env.DB_USER ?? '',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'fraghub_db',
    charset: 'utf8mb4',
  },
  pool: {
    min: 0,
    max: 10,
  },
});

// Banco do WeaponPaints (fraghub_skins). Só existe com FRAGHUB_ENABLE_SKINS=1; o usuário dele não
// enxerga as tabelas da API.
const env = loadEnv();
export const skinsDb: Knex | null = env.FRAGHUB_ENABLE_SKINS
  ? knex({
      client: 'mysql2',
      connection: {
        host: env.SKINS_DB_HOST,
        port: env.SKINS_DB_PORT,
        user: env.SKINS_DB_USER,
        password: env.SKINS_DB_PASSWORD ?? '',
        database: env.SKINS_DB_NAME,
        charset: 'utf8mb4',
      },
      pool: { min: 0, max: 5 },
    })
  : null;

export function getKnex(): Knex {
  return db;
}

export async function assertDatabaseConnection(): Promise<void> {
  await db.raw('SELECT 1');
}

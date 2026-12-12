import { config } from 'dotenv';
config();

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

import { createApp } from './app.js';
import { MIN_TOKEN_LENGTH } from './middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PORT = Number(process.env['PORT'] ?? 8081);
// Loopback by default: the panel is reached through the Nginx LAN block. Set SYSADMIN_HOST to change it.
const HOST = process.env['SYSADMIN_HOST'] || '127.0.0.1';
const TOKEN = process.env['SYSADMIN_TOKEN'] ?? '';

if (TOKEN.length < MIN_TOKEN_LENGTH) {
  console.error(`[fraghub-sysadmin] SYSADMIN_TOKEN missing or shorter than ${MIN_TOKEN_LENGTH} characters; refusing to start.`);
  process.exit(1);
}

const app = createApp({
  token: TOKEN,
  trustProxy: process.env['SYSADMIN_TRUST_PROXY'] || undefined,
  publicDir: join(__dirname, '..', 'public'),
});

app.listen(PORT, HOST, () => {
  console.log(`[fraghub-sysadmin] Running on ${HOST}:${PORT}`);
});

import { OAuth2Client } from 'google-auth-library';
import type { Env } from '../config/env';

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** Os três valores do Google, ou null quando o login com Google está desligado (env vazia). */
export function googleConfig(env: Env): GoogleConfig | null {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GOOGLE_REDIRECT_URI: redirectUri,
  } = env;
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

export function createGoogleClient(cfg: GoogleConfig): OAuth2Client {
  return new OAuth2Client(cfg.clientId, cfg.clientSecret, cfg.redirectUri);
}

export function buildGoogleAuthUrl(client: OAuth2Client, state: string): string {
  return client.generateAuthUrl({
    access_type: 'online',
    prompt: 'select_account',
    scope: [
      'openid',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
    ],
    state,
  });
}

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string;
};

export async function verifyGoogleAuthCode(
  client: OAuth2Client,
  code: string,
  audience: string,
): Promise<GoogleProfile> {
  const { tokens } = await client.getToken(code);
  if (!tokens.id_token) {
    throw new Error('Missing id_token');
  }
  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token,
    audience,
  });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) {
    throw new Error('Invalid Google profile');
  }
  return {
    sub: payload.sub,
    email: payload.email,
    name: payload.name ?? payload.email.split('@')[0] ?? 'User',
  };
}

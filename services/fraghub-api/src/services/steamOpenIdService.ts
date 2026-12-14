export const STEAM_OPENID_LOGIN = 'https://steamcommunity.com/openid/login';

export function steamId64FromClaimedId(claimedId: string | undefined): string | null {
  if (!claimedId) {
    return null;
  }
  const m = claimedId.match(/\/openid\/id\/(\d{17})$/);
  return m?.[1] ?? null;
}

/** `returnTo` must include any custom query params (e.g. `state`) before calling Steam. */
export function buildSteamOpenIdRedirectUrl(returnTo: string, realm: string): string {
  const p = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnTo,
    'openid.realm': realm,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return `${STEAM_OPENID_LOGIN}?${p.toString()}`;
}

export type SteamOpenIdVerifyResult = { ok: true } | { ok: false; kind: 'invalid' | 'unavailable' };

// Campos que a Steam assina e que a verificação usa; sem eles na lista `openid.signed`, a resposta é rejeitada.
const REQUIRED_SIGNED = [
  'op_endpoint',
  'claimed_id',
  'identity',
  'return_to',
  'response_nonce',
  'assoc_handle',
];
const NONCE_MAX_AGE_MS = 5 * 60 * 1000;
// shortcut: nonces vistos ficam em memória do processo; com mais de uma instância da API, mover para o banco.
const seenNonces = new Map<string, number>();

/**
 * Checagens locais do OpenID 2.0 (spec 11.1 a 11.3) antes do `check_authentication`:
 * a asserção tem de ter sido emitida pela Steam para esta URL de retorno (com o mesmo `state`),
 * ter os campos certos assinados e um nonce novo e não reutilizado.
 */
export function checkSteamAssertionFields(
  params: URLSearchParams,
  expectedReturnTo: string,
): boolean {
  if (params.get('openid.mode') !== 'id_res') return false;
  if (params.get('openid.op_endpoint') !== STEAM_OPENID_LOGIN) return false;
  const claimed = params.get('openid.claimed_id');
  if (!claimed || claimed !== params.get('openid.identity')) return false;
  if (!/^https:\/\/steamcommunity\.com\/openid\/id\/\d{17}$/.test(claimed)) return false;

  const signed = (params.get('openid.signed') ?? '').split(',');
  if (!REQUIRED_SIGNED.every((f) => signed.includes(f))) return false;

  let returnTo: URL;
  let expected: URL;
  try {
    returnTo = new URL(params.get('openid.return_to') ?? '');
    expected = new URL(expectedReturnTo);
  } catch {
    return false;
  }
  if (returnTo.origin !== expected.origin || returnTo.pathname !== expected.pathname) return false;
  // Os parâmetros que pusemos no return_to (o state) têm de chegar iguais na query do callback.
  for (const [k, v] of returnTo.searchParams) {
    if (params.get(k) !== v) return false;
  }

  const nonce = params.get('openid.response_nonce') ?? '';
  const issuedAt = Date.parse(nonce.slice(0, 20));
  const now = Date.now();
  if (!Number.isFinite(issuedAt) || Math.abs(now - issuedAt) > NONCE_MAX_AGE_MS) return false;
  for (const [n, exp] of seenNonces) if (exp < now) seenNonces.delete(n);
  if (seenNonces.has(nonce)) return false;
  seenNonces.set(nonce, now + 2 * NONCE_MAX_AGE_MS);
  return true;
}

/**
 * Valida a resposta da Steam: checagens locais (`checkSteamAssertionFields`) e depois o POST
 * `check_authentication` com os mesmos pares que a Steam devolveu (só o mode trocado).
 */
export async function verifySteamOpenIdAssertion(
  params: URLSearchParams,
  expectedReturnTo: string,
): Promise<SteamOpenIdVerifyResult> {
  if (!checkSteamAssertionFields(params, expectedReturnTo)) {
    return { ok: false, kind: 'invalid' };
  }
  const form = new URLSearchParams(params);
  form.set('openid.mode', 'check_authentication');

  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 5000);
  try {
    const res = await fetch(STEAM_OPENID_LOGIN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: ac.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      return { ok: false, kind: 'unavailable' };
    }
    if (/^is_valid:true$/m.test(text)) {
      return { ok: true };
    }
    return { ok: false, kind: 'invalid' };
  } catch {
    return { ok: false, kind: 'unavailable' };
  } finally {
    clearTimeout(t);
  }
}

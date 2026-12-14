import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkSteamAssertionFields,
  steamId64FromClaimedId,
  verifySteamOpenIdAssertion,
} from './steamOpenIdService';

const RETURN_TO = 'http://127.0.0.1:3001/api/auth/steam/login/callback';

/** Resposta `id_res` como a Steam manda de volta para o callback (query inteira). */
function assertion(overrides: Record<string, string> = {}, state = 'abc123'): URLSearchParams {
  const claimed = 'https://steamcommunity.com/openid/id/76561197960265728';
  return new URLSearchParams({
    state,
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': claimed,
    'openid.identity': claimed,
    'openid.return_to': `${RETURN_TO}?state=${state}`,
    'openid.response_nonce': `${new Date().toISOString().slice(0, 19)}Z${randomBytes(6).toString('hex')}`,
    'openid.assoc_handle': '1234567890',
    'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig': 'c2lnbmF0dXJl',
    ...overrides,
  });
}

describe('steamOpenIdService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('extracts SteamID64 from claimed_id URL', () => {
    expect(steamId64FromClaimedId('https://steamcommunity.com/openid/id/76561197960265728')).toBe(
      '76561197960265728',
    );
  });

  it('returns null for invalid input', () => {
    expect(steamId64FromClaimedId(undefined)).toBeNull();
    expect(steamId64FromClaimedId('https://steamcommunity.com/openid/id/7656119')).toBeNull();
    expect(steamId64FromClaimedId('not-a-url')).toBeNull();
  });

  it('accepts a well-formed assertion for our return_to', () => {
    expect(checkSteamAssertionFields(assertion(), RETURN_TO)).toBe(true);
  });

  it('rejects an assertion issued for another site (relay of a phished login)', () => {
    const p = assertion({ 'openid.return_to': 'https://evil.example/cb?state=abc123' });
    expect(checkSteamAssertionFields(p, RETURN_TO)).toBe(false);
  });

  it('rejects when the state in return_to differs from the callback query', () => {
    const p = assertion();
    p.set('state', 'other');
    expect(checkSteamAssertionFields(p, RETURN_TO)).toBe(false);
  });

  it('rejects when claimed_id is not signed or differs from identity', () => {
    expect(
      checkSteamAssertionFields(
        assertion({
          'openid.signed': 'signed,op_endpoint,identity,return_to,response_nonce,assoc_handle',
        }),
        RETURN_TO,
      ),
    ).toBe(false);
    expect(
      checkSteamAssertionFields(
        assertion({
          'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561197960265729',
        }),
        RETURN_TO,
      ),
    ).toBe(false);
  });

  it('rejects another OpenID provider and a non id_res mode', () => {
    expect(
      checkSteamAssertionFields(
        assertion({ 'openid.op_endpoint': 'https://evil.example/openid' }),
        RETURN_TO,
      ),
    ).toBe(false);
    expect(checkSteamAssertionFields(assertion({ 'openid.mode': 'cancel' }), RETURN_TO)).toBe(
      false,
    );
  });

  it('rejects a replayed or stale nonce', () => {
    const p = assertion();
    expect(checkSteamAssertionFields(p, RETURN_TO)).toBe(true);
    expect(checkSteamAssertionFields(p, RETURN_TO)).toBe(false);
    const old = assertion({ 'openid.response_nonce': '2020-01-01T00:00:00Zdeadbeef' });
    expect(checkSteamAssertionFields(old, RETURN_TO)).toBe(false);
  });

  it('verify: does not call Steam when local checks fail', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await verifySteamOpenIdAssertion(
      assertion({ 'openid.return_to': 'https://evil.example/cb?state=abc123' }),
      RETURN_TO,
    );
    expect(r).toEqual({ ok: false, kind: 'invalid' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('verify: posts check_authentication and needs is_valid:true', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n'),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await verifySteamOpenIdAssertion(assertion(), RETURN_TO)).toEqual({ ok: true });
    const body = new URLSearchParams(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body.get('openid.mode')).toBe('check_authentication');

    fetchMock.mockImplementation(
      async () => new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:false\n'),
    );
    expect(await verifySteamOpenIdAssertion(assertion(), RETURN_TO)).toEqual({
      ok: false,
      kind: 'invalid',
    });
  });
});

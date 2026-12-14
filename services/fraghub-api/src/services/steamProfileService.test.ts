import { describe, expect, it } from 'vitest';
import { parseSteamProfileXml, safeSteamAvatarUrl } from './steamProfileService';

// Formato real de steamcommunity.com/profiles/<id>/?xml=1 (recortado).
const xml = (
  privacy: string,
  name: string,
  avatar: string,
) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><profile>
	<steamID64>76561198098281638</steamID64>
	<steamID><![CDATA[${name}]]></steamID>
	<privacyState>${privacy}</privacyState>
	<avatarIcon><![CDATA[https://avatars.akamai.steamstatic.com/abc.jpg]]></avatarIcon>
	<avatarFull><![CDATA[${avatar}]]></avatarFull>
</profile>`;
const AVATAR =
  'https://avatars.akamai.steamstatic.com/8eddaedb99a35135f1d3ff3096daa4d957ad35c5_full.jpg';

describe('parseSteamProfileXml', () => {
  it('lê nome e avatarFull de perfil público', () => {
    expect(parseSteamProfileXml(xml('public', ' @vettrixmusic ', AVATAR))).toEqual({
      name: '@vettrixmusic',
      avatarUrl: AVATAR,
    });
  });

  it('perfil privado não muda nada', () => {
    expect(parseSteamProfileXml(xml('private', 'Fulano', AVATAR))).toEqual({});
  });

  it('XML inválido ou de erro devolve {}', () => {
    expect(parseSteamProfileXml('<html>oops</html>')).toEqual({});
    expect(parseSteamProfileXml('')).toEqual({});
    expect(
      parseSteamProfileXml(
        '<?xml version="1.0"?><response><error><![CDATA[The specified profile could not be found.]]></error></response>',
      ),
    ).toEqual({});
  });

  it('ignora avatar fora dos hosts da Steam e nome vazio', () => {
    expect(parseSteamProfileXml(xml('public', 'Fulano', 'https://evil.example/a.jpg'))).toEqual({
      name: 'Fulano',
    });
    expect(parseSteamProfileXml(xml('public', '  ', AVATAR))).toEqual({ avatarUrl: AVATAR });
  });
});

describe('safeSteamAvatarUrl', () => {
  it('aceita só https em host de avatar da Steam', () => {
    expect(safeSteamAvatarUrl(AVATAR)).toBe(AVATAR);
    expect(safeSteamAvatarUrl('https://avatars.steamstatic.com/x.jpg')).toBeDefined();
    expect(safeSteamAvatarUrl('http://avatars.steamstatic.com/x.jpg')).toBeUndefined();
    expect(safeSteamAvatarUrl('https://avatars.steamstatic.com.evil.io/x.jpg')).toBeUndefined();
    expect(safeSteamAvatarUrl('javascript:alert(1)')).toBeUndefined();
    expect(
      safeSteamAvatarUrl(`https://avatars.steamstatic.com/${'a'.repeat(600)}`),
    ).toBeUndefined();
  });
});

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { balanceTeams } from './queueService';
import { createTeamSpeakProvider, TeamSpeakError } from './teamspeakVoice';
import {
  moverParaTimes,
  planejarMovimentos,
  voiceProviderFromEnv,
  voltarAoLobby,
  type KnifePlayer,
  type VoiceClient,
  type VoiceProvider,
} from './voiceService';

const canais = { lobby: 'Lobby', teamA: 'Time A', teamB: 'Time B' };
const IDS = new Map([
  ['Lobby', '10'],
  ['Time A', '11'],
  ['Time B', '12'],
]);

/** TeamSpeak de mentira: guarda onde cada cliente está. */
function fakeProvider(conectados: VoiceClient[], opts: { falhaEm?: string } = {}) {
  const onde = new Map(conectados.map((c) => [c.id, c.channelId]));
  const provider: VoiceProvider = {
    garantirCanais: vi.fn(async () => IDS),
    jogadoresConectados: vi.fn(async () =>
      conectados.map((c) => ({ ...c, channelId: onde.get(c.id)! })),
    ),
    mover: vi.fn(async (c: VoiceClient, cid: string) => {
      if (c.id === opts.falhaEm) throw new Error('boom');
      onde.set(c.id, cid);
    }),
  };
  return { provider, onde };
}

/** knex mínimo: users.whereIn(steam_id).select() devolve as linhas dadas. */
function fakeKnex(rows: Record<string, unknown>[]) {
  const chain = { whereIn: vi.fn(() => chain), select: vi.fn(async () => rows) };
  return Object.assign(
    vi.fn(() => chain),
    chain,
  ) as never;
}

const steam = (n: number) => `7656119800000000${n}`.slice(0, 17);
const uid = (n: number) => `${'A'.repeat(42)}${n}=`;

describe('planejarMovimentos', () => {
  it('UID vinculado manda para o time do lado no faca; sem UID casa pelo apelido', () => {
    const jogadores: KnifePlayer[] = [
      { steamId: steam(1), side: 'ct', name: 'Fulano' },
      { steamId: steam(2), side: 't', name: 'xX_Beltrano' },
    ];
    const conectados: VoiceClient[] = [
      { id: '5', uid: uid(1), nickname: 'outro nome', channelId: '10' },
      { id: '6', uid: uid(9), nickname: 'beltrano ', channelId: '10' },
    ];
    const { movimentos, ausentes } = planejarMovimentos(
      jogadores,
      [
        { steamId: steam(1), teamspeakUids: [uid(1)], displayName: 'Fulano' },
        { steamId: steam(2), teamspeakUids: [], displayName: 'Beltrano' },
      ],
      conectados,
      canais,
    );
    expect(ausentes).toEqual([]);
    expect(movimentos.map((m) => [m.cliente.id, m.canal])).toEqual([
      ['5', 'Time A'],
      ['6', 'Time B'],
    ]);
  });

  it('UID vinculado mas desconectado não cai no apelido; apelido ambíguo é ignorado', () => {
    const { movimentos, ausentes } = planejarMovimentos(
      [
        { steamId: steam(1), side: 'ct', name: 'Fulano' },
        { steamId: steam(2), side: 't', name: 'Zé' },
      ],
      [{ steamId: steam(1), teamspeakUids: [uid(1)], displayName: 'Fulano' }],
      [
        { id: '5', uid: uid(7), nickname: 'Fulano', channelId: '10' },
        { id: '6', uid: uid(8), nickname: 'zé', channelId: '10' },
        { id: '7', uid: uid(9), nickname: 'Zé', channelId: '10' },
      ],
      canais,
    );
    expect(movimentos).toEqual([]);
    expect(ausentes).toEqual([steam(1), steam(2)]);
  });
  it('jogador com 2 UIDs (PC e notebook) casa pelo que estiver conectado', () => {
    const { movimentos, ausentes } = planejarMovimentos(
      [{ steamId: steam(1), side: 't', name: 'Fulano' }],
      [{ steamId: steam(1), teamspeakUids: [uid(1), uid(2)], displayName: 'Fulano' }],
      [
        { id: '5', uid: uid(7), nickname: 'Fulano', channelId: '10' },
        { id: '6', uid: uid(2), nickname: 'notebook', channelId: '10' },
      ],
      canais,
    );
    expect(ausentes).toEqual([]);
    expect(movimentos.map((m) => [m.cliente.id, m.canal])).toEqual([['6', 'Time B']]);
  });
});

describe('moverParaTimes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('times do balanceamento: cada um vai para o canal do seu time', async () => {
    // 10 jogadores com ELO diferente -> snake draft do queueService.
    const users = Array.from({ length: 10 }, (_, i) => ({
      id: `u${i}`,
      elo_rating: 1500 - i * 50,
      displayName: `P${i}`,
    }));
    const qknex: never = Object.assign(
      vi.fn(() => qknex),
      {
        whereIn: vi.fn(() => qknex),
        where: vi.fn(() => qknex),
        select: vi.fn(async () => users),
        update: vi.fn(async () => 1),
      },
    ) as never;
    const { teamA, teamB } = await balanceTeams(
      users.map((u) => u.id),
      qknex,
      { maxEloDiff: 1000 },
    );
    const n = (id: string) => Number(id.slice(1));
    // Time A entra de CT, Time B de TR (como o MatchZy recebe a partida).
    const jogadores: KnifePlayer[] = [
      ...teamA.map((id) => ({ steamId: steam(n(id)), side: 'ct' as const })),
      ...teamB.map((id) => ({ steamId: steam(n(id)), side: 't' as const })),
    ];
    const conectados = users.map((_, i) => ({
      id: String(100 + i),
      uid: uid(i),
      nickname: `P${i}`,
      channelId: '10',
    }));
    const { provider, onde } = fakeProvider(conectados);
    const rows = users.map((_, i) => ({
      steam_id: steam(i),
      teamspeak_uid: uid(i),
      display_name: `P${i}`,
    }));

    await moverParaTimes(jogadores, fakeKnex(rows), provider, canais);

    for (const id of teamA) expect(onde.get(String(100 + n(id)))).toBe('11');
    for (const id of teamB) expect(onde.get(String(100 + n(id)))).toBe('12');
    expect(provider.mover).toHaveBeenCalledTimes(10);
  });

  it('jogador fora do TeamSpeak é ignorado; os outros são movidos', async () => {
    const { provider, onde } = fakeProvider([
      { id: '1', uid: uid(1), nickname: 'A', channelId: '10' },
    ]);
    await moverParaTimes(
      [
        { steamId: steam(1), side: 't' },
        { steamId: steam(2), side: 'ct' },
      ],
      fakeKnex([
        { steam_id: steam(1), teamspeak_uid: `${uid(3)},${uid(1)}`, display_name: 'A' }, // 2 UIDs na coluna
        { steam_id: steam(2), teamspeak_uid: uid(2), display_name: 'B' },
      ]),
      provider,
      canais,
    );
    expect(onde.get('1')).toBe('12');
    expect(provider.mover).toHaveBeenCalledTimes(1);
  });

  it('uma falha ao mover não para os outros', async () => {
    const { provider, onde } = fakeProvider(
      [
        { id: '1', uid: uid(1), nickname: 'A', channelId: '10' },
        { id: '2', uid: uid(2), nickname: 'B', channelId: '10' },
      ],
      { falhaEm: '1' },
    );
    await moverParaTimes(
      [
        { steamId: steam(1), side: 'ct' },
        { steamId: steam(2), side: 'ct' },
      ],
      fakeKnex([
        { steam_id: steam(1), teamspeak_uid: uid(1), display_name: 'A' },
        { steam_id: steam(2), teamspeak_uid: uid(2), display_name: 'B' },
      ]),
      provider,
      canais,
    );
    expect(onde.get('2')).toBe('11');
  });

  it('TeamSpeak fora do ar não lança (a partida segue)', async () => {
    const provider: VoiceProvider = {
      garantirCanais: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      jogadoresConectados: vi.fn(),
      mover: vi.fn(),
    };
    await expect(
      moverParaTimes([{ steamId: steam(1), side: 'ct' }], fakeKnex([]), provider, canais),
    ).resolves.toBeUndefined();
    await expect(voltarAoLobby(provider, canais)).resolves.toBeUndefined();
    expect(provider.mover).not.toHaveBeenCalled();
  });

  it('sem config de voz não faz nada', async () => {
    expect(voiceProviderFromEnv()).toBeNull();
    await expect(moverParaTimes([], fakeKnex([]))).resolves.toBeUndefined();
    await expect(voltarAoLobby()).resolves.toBeUndefined();
  });
});

describe('voltarAoLobby', () => {
  it('só quem está nos canais dos times volta ao Lobby', async () => {
    const { provider, onde } = fakeProvider([
      { id: '1', uid: uid(1), nickname: 'A', channelId: '11' },
      { id: '2', uid: uid(2), nickname: 'B', channelId: '12' },
      { id: '3', uid: uid(3), nickname: 'C', channelId: '99' },
    ]);
    await voltarAoLobby(provider, canais);
    expect([onde.get('1'), onde.get('2'), onde.get('3')]).toEqual(['10', '10', '99']);
  });
});

describe('createTeamSpeakProvider (WebQuery)', () => {
  // Servidor HTTP de verdade: o cliente usa node:http (o fetch recusa a porta 10080 da WebQuery).
  let server: http.Server;
  let responder: (url: string) => unknown = () => ({});
  let calls: string[] = [];
  let ts: ReturnType<typeof createTeamSpeakProvider>;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      expect(req.headers['x-api-key']).toBe('k');
      calls.push(req.url ?? '');
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(responder(req.url ?? '')));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as AddressInfo;
    ts = createTeamSpeakProvider({ url: `http://127.0.0.1:${port}/`, apiKey: 'k', serverId: 1 });
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  function stubFetch(r: (url: string) => unknown) {
    responder = r;
    calls = [];
    return calls;
  }
  const ok = (body: unknown[]) => ({ body, status: { code: 0, message: 'ok' } });

  it('garantirCanais cria só os que faltam', async () => {
    const calls = stubFetch((url) =>
      url.includes('channellist')
        ? ok([{ cid: '1', channel_name: 'Lobby' }])
        : ok([{ cid: url.includes('Time+A') ? '2' : '3' }]),
    );
    const ids = await ts.garantirCanais(['Lobby', 'Time A', 'Time B']);
    expect([...ids]).toEqual([
      ['Lobby', '1'],
      ['Time A', '2'],
      ['Time B', '3'],
    ]);
    expect(calls[0]).toBe('/1/channellist');
    expect(calls[1]).toContain('/1/channelcreate?channel_name=Time+A&channel_flag_permanent=1');
  });

  it('jogadoresConectados ignora conexões de query', async () => {
    stubFetch(() =>
      ok([
        {
          clid: '1',
          cid: '1',
          client_type: '1',
          client_nickname: 'serveradmin',
          client_unique_identifier: 'serveradmin',
        },
        {
          clid: '7',
          cid: '4',
          client_type: '0',
          client_nickname: 'Fulano',
          client_unique_identifier: uid(1),
        },
      ]),
    );
    expect(await ts.jogadoresConectados()).toEqual([
      { id: '7', uid: uid(1), nickname: 'Fulano', channelId: '4' },
    ]);
  });

  it('mover: já no canal não chama; erro 770 é ok; outros erros sobem', async () => {
    const c = { id: '7', uid: uid(1), nickname: 'F', channelId: '4' };
    const calls = stubFetch(() => ({
      status: { code: 770, message: 'already member of channel' },
    }));
    await ts.mover(c, '4');
    expect(calls).toEqual([]);
    await expect(ts.mover(c, '5')).resolves.toBeUndefined();
    expect(calls[0]).toContain('/1/clientmove?clid=7&cid=5');

    stubFetch(() => ({ status: { code: 512, message: 'invalid clientID' } }));
    await expect(ts.mover(c, '5')).rejects.toBeInstanceOf(TeamSpeakError);
  });
});

// node --test deploy/game-night/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { PLUGINS, comandoPermitido, createServer, doPortal, paraPortal, rcon, rconLer, rconPacote } from './agente.mjs';

const SA = PLUGINS['cs2-simpleadmin'];
const TOKEN = 'x'.repeat(40);

test('paraPortal esconde DatabaseConfig; doPortal devolve o valor do disco e ignora o que veio', () => {
  const disco = JSON.stringify({ DatabaseConfig: { DatabasePassword: 'segredo' }, Timezone: 'UTC' });
  const visto = paraPortal(SA, disco);
  assert.ok(!visto.includes('segredo'));
  const novo = JSON.parse(
    doPortal(SA, JSON.stringify({ Timezone: 'America/Sao_Paulo', DatabaseConfig: { DatabasePassword: 'x' } }), disco),
  );
  assert.equal(novo.Timezone, 'America/Sao_Paulo');
  assert.equal(novo.DatabaseConfig.DatabasePassword, 'segredo');
});

test('doPortal recusa vazio, JSON inválido, array e arquivo grande', () => {
  assert.throws(() => doPortal(SA, '', '{}'), { status: 400 });
  assert.throws(() => doPortal(SA, '{x', '{}'), { status: 400 });
  assert.throws(() => doPortal(SA, '[]', '{}'), { status: 400 });
  assert.throws(() => doPortal(PLUGINS.matchzy, 'a'.repeat(300 * 1024), ''), { status: 413 });
  assert.equal(doPortal(PLUGINS.matchzy, 'matchzy_x 1\n', ''), 'matchzy_x 1\n');
});

test('rconPacote/rconLer: ida e volta, pacote partido fica no resto', () => {
  const a = rconPacote(7, 2, 'status');
  const [p1, resto1] = rconLer(a.subarray(0, 8));
  assert.deepEqual(p1, []);
  assert.equal(resto1.length, 8);
  const [p2, resto2] = rconLer(Buffer.concat([a, rconPacote(8, 0, 'ok')]));
  assert.deepEqual(p2, [
    { id: 7, tipo: 2, corpo: 'status' },
    { id: 8, tipo: 0, corpo: 'ok' },
  ]);
  assert.equal(resto2.length, 0);
});

test('rcon: autentica e executa contra um servidor falso', async () => {
  const srv = net.createServer((s) => {
    let buf = Buffer.alloc(0);
    s.on('data', (d) => {
      let ps;
      [ps, buf] = rconLer(Buffer.concat([buf, d]));
      for (const p of ps) {
        if (p.tipo === 3) s.write(Buffer.concat([rconPacote(p.id, 0, ''), rconPacote(p.corpo === 'rc' ? p.id : -1, 2, '')]));
        else s.write(rconPacote(p.id, 0, `feito: ${p.corpo}\n`));
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const porta = srv.address().port;
  try {
    assert.equal(await rcon({ host: '127.0.0.1', porta, senha: 'rc', cmd: 'exec x' }), 'feito: exec x');
    await assert.rejects(rcon({ host: '127.0.0.1', porta, senha: 'errada', cmd: 'x' }), /senha recusada/);
  } finally {
    srv.close();
  }
});

async function comServidor(fn, executar = async () => 'ok') {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-'));
  const sa = path.join(raiz, SA.arquivo);
  fs.mkdirSync(path.dirname(sa), { recursive: true });
  fs.writeFileSync(sa, JSON.stringify({ DatabaseConfig: { DatabasePassword: 'segredo' }, Timezone: 'UTC' }), {
    mode: 0o600,
  });
  const mz = path.join(raiz, PLUGINS.matchzy.arquivo);
  fs.mkdirSync(path.dirname(mz), { recursive: true });
  fs.writeFileSync(mz, 'matchzy_knife_enabled_default true\n');
  const srv = createServer({ token: TOKEN, raiz }, { executar });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const chamar = (p, init = {}) =>
    fetch(base + p, { ...init, headers: { authorization: `Bearer ${TOKEN}`, ...init.headers } }).then(async (r) => ({
      status: r.status,
      json: await r.json(),
    }));
  try {
    await fn({ raiz, sa, mz, chamar, base });
  } finally {
    srv.close();
    fs.rmSync(raiz, { recursive: true });
  }
}

test('HTTP: token, plugin fora da lista e caminho do cliente', () =>
  comServidor(async ({ chamar, base }) => {
    assert.equal((await fetch(`${base}/config/matchzy`)).status, 401);
    assert.equal((await chamar('/config/nao-existe')).status, 404);
    assert.equal((await chamar('/config/..%2F..%2Fetc%2Fpasswd')).status, 404);
    assert.equal((await chamar('/config/__proto__')).status, 404);
    assert.equal((await fetch(`${base}/saude`)).status, 200);
  }));

test('HTTP: GET esconde a senha; PUT grava, mantém modo, marca o MatchZy e aplica pelo RCON', async () => {
  const cmds = [];
  await comServidor(
    async ({ sa, mz, chamar }) => {
      const g = await chamar('/config/cs2-simpleadmin');
      assert.equal(g.status, 200);
      assert.ok(!g.json.conteudo.includes('segredo'));
      assert.ok(g.json.nota);

      const put = (plugin, conteudo) =>
        chamar(`/config/${plugin}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ conteudo }),
        });
      const r = await put('cs2-simpleadmin', '{"Timezone":"America/Sao_Paulo"}');
      assert.equal(r.status, 200);
      assert.equal(r.json.aplicado, true);
      const disco = JSON.parse(fs.readFileSync(sa, 'utf8'));
      assert.equal(disco.DatabaseConfig.DatabasePassword, 'segredo');
      assert.equal(disco.Timezone, 'America/Sao_Paulo');
      assert.equal(fs.statSync(sa).mode & 0o777, 0o600);

      assert.equal((await put('cs2-simpleadmin', '{quebrado')).status, 400);
      assert.equal(JSON.parse(fs.readFileSync(sa, 'utf8')).Timezone, 'America/Sao_Paulo');

      assert.equal((await put('matchzy', 'matchzy_knife_enabled_default false\n')).status, 200);
      assert.equal(fs.readFileSync(mz, 'utf8'), 'matchzy_knife_enabled_default false\n');
      assert.ok(fs.existsSync(`${mz}.portal`));
      assert.ok(!fs.existsSync(`${sa}.portal`));
    },
    async (cmd) => {
      cmds.push(cmd);
      return 'ok';
    },
  );
  assert.deepEqual(cmds, ['css_plugins reload "CS2-SimpleAdmin (RELEASE)"', 'exec MatchZy/config_override.cfg']);
});

test('HTTP: RCON fora do ar salva e avisa que não aplicou', () =>
  comServidor(
    async ({ chamar }) => {
      const r = await chamar('/config/matchzy', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conteudo: 'a 1\n' }),
      });
      assert.equal(r.status, 200);
      assert.deepEqual([r.json.salvo, r.json.aplicado], [true, false]);
    },
    async () => {
      throw new Error('RCON sem resposta');
    },
  ));

test('HTTP: "Could not reload plugin" conta como não aplicado', () =>
  comServidor(
    async ({ chamar }) => {
      const r = await chamar('/config/cs2-simpleadmin', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conteudo: '{}' }),
      });
      assert.deepEqual([r.status, r.json.salvo, r.json.aplicado], [200, true, false]);
      assert.match(r.json.erro, /Could not reload/);
    },
    async () => 'Could not reload plugin "x"',
  ));

test('HTTP: plugin sem arquivo dá 404 (WeaponPaints sem o perfil skins)', () =>
  comServidor(async ({ chamar }) => {
    assert.equal((await chamar('/config/weaponpaints')).status, 404);
  }));

test('rcon: "quit" conta como feito quando o servidor fecha a conexão sem responder', async () => {
  const srv = net.createServer((s) => {
    let buf = Buffer.alloc(0);
    s.on('data', (d) => {
      let ps;
      [ps, buf] = rconLer(Buffer.concat([buf, d]));
      for (const p of ps) {
        if (p.tipo === 3) s.write(rconPacote(p.id, 2, ''));
        else s.destroy();
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const porta = srv.address().port;
  try {
    assert.equal(await rcon({ host: '127.0.0.1', porta, senha: 'rc', cmd: 'quit' }), '');
    await assert.rejects(rcon({ host: '127.0.0.1', porta, senha: 'rc', cmd: 'status' }), /fechou|RCON/);
  } finally {
    srv.close();
  }
});

test('comandoPermitido: a allowlist da API, sem encadear nem trocar senha', () => {
  for (const c of ['status', 'mp_maxrounds 30', 'say oi galera', 'changelevel de_inferno', 'exec gamemode_competitive.cfg'])
    assert.equal(comandoPermitido(c), true, c);
  for (const c of ['quit', 'restart', 'status; quit', 'say a\nquit', 'rcon_password x', 'sv_password x', 'exec ../x.cfg', 'x'.repeat(300), 1])
    assert.equal(comandoPermitido(c), false, String(c));
});

test('HTTP: /rcon só com a allowlist; /reiniciar manda quit; RCON fora do ar dá 503', async () => {
  const vistos = [];
  let fora = false;
  await comServidor(
    async ({ chamar }) => {
      const post = (p, corpo) => chamar(p, { method: 'POST', body: JSON.stringify(corpo) });
      assert.deepEqual(await post('/rcon', { comando: 'status' }), { status: 200, json: { saida: 'saída de status' } });
      assert.equal((await post('/rcon', { comando: 'quit' })).status, 400);
      assert.equal((await post('/rcon', { comando: 'status; quit' })).status, 400);
      assert.deepEqual(await post('/reiniciar', { comando: 'status' }), { status: 200, json: { reiniciando: true } });
      fora = true;
      assert.equal((await post('/rcon', { comando: 'status' })).status, 503);
      assert.deepEqual(vistos, ['status', 'quit']);
    },
    async (cmd) => {
      if (fora) throw new Error('RCON: connect ECONNREFUSED');
      vistos.push(cmd);
      return `saída de ${cmd}`;
    },
  );
});

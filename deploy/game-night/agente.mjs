// fraghub-agente: lê e grava as configs dos plugins do CS2 para o Plugin Config do portal (via fraghub-power do lab).
// Sem dependências (Node 24). Roda no compose com network_mode host, porta 8090; o UFW da VM e a Security List só
// deixam o IP do lab chegar nela (ver README, seção "Plugin Config pelo portal").
//
// HTTP (Authorization: Bearer AGENT_TOKEN): GET /config/:plugin e PUT /config/:plugin ({"conteudo": "..."}).
// GET /saude sem token. O cliente só escolhe o plugin; o caminho do arquivo vem da tabela PLUGINS abaixo.
// Depois de gravar, aplica pelo RCON (127.0.0.1:27015/tcp, publicado só no loopback pelo compose).
// Página Servidores do admin: POST /rcon ({"comando"}, só a allowlist RCON_OK) e POST /reiniciar (manda "quit" pelo
// RCON; o restart: unless-stopped do compose sobe o container cs2 de novo, sem socket do Docker aqui).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CSS = 'game/csgo/addons/counterstrikesharp/configs/plugins';
const DB_WP = ['DatabaseHost', 'DatabasePort', 'DatabaseUser', 'DatabasePassword', 'DatabaseName'];

// arquivo: relativo à raiz do volume cs2. oculto: chaves que o pre.sh grava a cada boot (banco e senha); não vão
// para o portal e o que vier nelas é ignorado. aplicar: comando RCON depois de gravar.
// marcar: o pre.sh só copia a versão do repositório se não existir "<arquivo>.portal".
export const PLUGINS = {
  matchzy: {
    arquivo: 'game/csgo/cfg/MatchZy/config_override.cfg',
    aplicar: 'exec MatchZy/config_override.cfg',
    marcar: true,
    nota:
      'config_override.cfg do MatchZy. Depois de salvo aqui, o servidor mantém esta versão nos próximos boots ' +
      '(não volta à do repositório). Aplicado na hora com exec; vale para a próxima partida.',
  },
  'cs2-simpleadmin': {
    arquivo: `${CSS}/CS2-SimpleAdmin/CS2-SimpleAdmin.json`,
    oculto: ['DatabaseConfig'],
    aplicar: 'css_plugins reload "CS2-SimpleAdmin (RELEASE)"', // nome que o css_plugins list mostra
    nota:
      'DatabaseConfig não aparece: o servidor grava a cada boot (MariaDB local). EnableMetrics e EnableUpdateCheck ' +
      'voltam a false no boot. O resto fica como salvo aqui. Aplicado com css_plugins reload.',
  },
  weaponpaints: {
    arquivo: `${CSS}/WeaponPaints/WeaponPaints.json`,
    oculto: DB_WP,
    aplicar: 'css_plugins reload WeaponPaints',
    nota:
      'Banco (Database*) não aparece: o servidor grava a cada boot (banco central de skins do lab). O resto fica ' +
      'como salvo aqui. Aplicado com css_plugins reload.',
  },
};

const MAX = 256 * 1024;

// Mesma allowlist da API (services/fraghub-api/src/config/rconAllowlist.ts), conferida de novo aqui na fronteira.
const RCON_OK = [
  /^status$/i,
  /^(mp_roundtime|mp_freezetime|mp_maxrounds|mp_buytime) \d+$/i,
  /^(sv_cheats|mp_restartgame) [01]$/i,
  /^(say|say_team|ban|kick|unban) .+$/i,
  /^banid \d+ .+$/i,
  /^removeid \d+$/i,
  /^exec [a-zA-Z0-9_]+\.cfg$/i,
  /^(map|changelevel) [a-zA-Z0-9_]+$/i,
];

export function comandoPermitido(c) {
  return (
    typeof c === 'string' &&
    c.length <= 256 &&
    !/[\x00-\x1f;|&`$]/.test(c) &&
    !/rcon_password|sv_password/i.test(c) &&
    RCON_OK.some((r) => r.test(c))
  );
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Texto mostrado no portal: JSON sem as chaves ocultas. */
export function paraPortal(p, bruto) {
  if (!p.oculto) return bruto;
  const j = JSON.parse(bruto);
  for (const k of p.oculto) delete j[k];
  return `${JSON.stringify(j, null, 2)}\n`;
}

/** Conteúdo a gravar: valida e devolve as chaves ocultas com o valor que está no disco. */
export function doPortal(p, conteudo, atual) {
  if (typeof conteudo !== 'string' || conteudo.length === 0) throw new HttpError(400, 'conteudo vazio');
  if (Buffer.byteLength(conteudo) > MAX) throw new HttpError(413, 'arquivo grande demais (máx. 256 KB)');
  if (!p.oculto) return conteudo;
  let j;
  try {
    j = JSON.parse(conteudo);
  } catch (e) {
    throw new HttpError(400, `JSON inválido: ${e.message}`);
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new HttpError(400, 'JSON precisa ser um objeto');
  const velho = atual ? JSON.parse(atual) : {};
  for (const k of p.oculto) {
    delete j[k];
    if (k in velho) j[k] = velho[k];
  }
  return `${JSON.stringify(j, null, 2)}\n`;
}

// ---------- RCON (Source, TCP) ----------
export function rconPacote(id, tipo, corpo) {
  const b = Buffer.from(corpo, 'utf8');
  const buf = Buffer.alloc(14 + b.length);
  buf.writeInt32LE(10 + b.length, 0);
  buf.writeInt32LE(id, 4);
  buf.writeInt32LE(tipo, 8);
  b.copy(buf, 12);
  return buf; // os 2 bytes finais já são zero
}

/** Lê pacotes inteiros do buffer; devolve [{id, tipo, corpo}] e o resto. */
export function rconLer(buf) {
  const out = [];
  while (buf.length >= 4) {
    const tam = buf.readInt32LE(0);
    if (buf.length < 4 + tam) break;
    out.push({ id: buf.readInt32LE(4), tipo: buf.readInt32LE(8), corpo: buf.toString('utf8', 12, 4 + tam - 2) });
    buf = buf.subarray(4 + tam);
  }
  return [out, buf];
}

export function rcon({ host, porta, senha, cmd, timeoutMs = 5000 }) {
  return new Promise((resolve, reject) => {
    const s = net.connect(porta, host);
    let buf = Buffer.alloc(0);
    const fim = (err, v) => {
      clearTimeout(t);
      s.destroy();
      err ? reject(err) : resolve(v);
    };
    // "quit" derruba o servidor sem resposta: depois de enviado, conexão fechada ou silêncio contam como feito.
    let enviado = false;
    const ou = (msg) => fim(enviado && cmd === 'quit' ? null : new Error(msg), '');
    const t = setTimeout(() => ou('RCON sem resposta'), timeoutMs);
    s.on('error', (e) => ou(`RCON: ${e.message}`));
    s.on('close', () => ou('RCON fechou a conexão'));
    s.on('connect', () => s.write(rconPacote(1, 3, senha)));
    s.on('data', (d) => {
      let pacotes;
      [pacotes, buf] = rconLer(Buffer.concat([buf, d]));
      for (const p of pacotes) {
        if (p.tipo === 2 && p.id === -1) return fim(new Error('RCON: senha recusada'));
        if (p.tipo === 2 && p.id === 1) {
          enviado = true;
          s.write(rconPacote(2, 2, cmd));
        } else if (p.tipo === 0 && p.id === 2) return fim(null, p.corpo.trim());
      }
    });
  });
}

// ---------- HTTP ----------
export function createServer(cfg, deps = {}) {
  const { executar = (cmd) => rcon({ host: cfg.rconHost, porta: cfg.rconPorta, senha: cfg.rconSenha, cmd }) } = deps;
  const tokenOk = (h) => {
    const a = Buffer.from(String(h ?? ''));
    const b = Buffer.from(`Bearer ${cfg.token}`);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  const ler = (f) => {
    try {
      return fs.readFileSync(f, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  };
  return http.createServer(async (req, res) => {
    const send = (code, obj) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    try {
      if (req.url === '/saude') return send(200, { ok: true });
      if (!tokenOk(req.headers.authorization)) return send(401, { erro: 'token' });
      if (req.method === 'POST' && (req.url === '/rcon' || req.url === '/reiniciar')) {
        let raw = '';
        for await (const ch of req) if ((raw += ch).length > 4096) throw new HttpError(413, 'corpo grande demais');
        let comando = 'quit';
        if (req.url === '/rcon') {
          try {
            comando = JSON.parse(raw || '{}').comando;
          } catch {
            throw new HttpError(400, 'corpo não é JSON');
          }
          if (!comandoPermitido(comando)) throw new HttpError(400, 'comando fora da lista');
        }
        let saida;
        try {
          saida = await executar(comando);
        } catch (e) {
          throw new HttpError(503, e.message); // servidor ainda subindo (RCON fechado)
        }
        console.log(JSON.stringify({ evento: req.url.slice(1), comando }));
        return send(200, req.url === '/rcon' ? { saida: saida.slice(0, 8000) } : { reiniciando: true });
      }
      const m = /^\/config\/([a-z0-9-]+)$/.exec(req.url ?? '');
      const p = m && Object.hasOwn(PLUGINS, m[1]) ? PLUGINS[m[1]] : null;
      if (!p) return send(404, { erro: 'plugin fora da lista' });
      const arq = path.join(cfg.raiz, p.arquivo);
      if (req.method === 'GET') {
        const bruto = ler(arq);
        if (bruto === null) throw new HttpError(404, 'arquivo ainda não existe (o plugin está instalado?)');
        return send(200, { conteudo: paraPortal(p, bruto), nota: p.nota });
      }
      if (req.method === 'PUT') {
        let raw = '';
        for await (const ch of req) if ((raw += ch).length > MAX * 2) throw new HttpError(413, 'corpo grande demais');
        let corpo;
        try {
          corpo = JSON.parse(raw || '{}');
        } catch {
          throw new HttpError(400, 'corpo não é JSON');
        }
        const atual = ler(arq);
        if (atual === null) throw new HttpError(404, 'arquivo ainda não existe (o plugin está instalado?)');
        const novo = doPortal(p, corpo.conteudo, atual);
        // Grava ao lado e renomeia: o plugin nunca lê arquivo pela metade. Mesmo modo do original (o pre.sh usa 600).
        const tmp = `${arq}.tmp`;
        fs.writeFileSync(tmp, novo, { mode: fs.statSync(arq).mode & 0o777 });
        fs.renameSync(tmp, arq);
        if (p.marcar) fs.writeFileSync(`${arq}.portal`, `${new Date().toISOString()}\n`);
        console.log(JSON.stringify({ evento: 'config', plugin: m[1], bytes: Buffer.byteLength(novo) }));
        try {
          const saida = await executar(p.aplicar);
          // A CounterStrikeSharp responde 200 no RCON mesmo quando não acha o plugin ("Could not reload plugin ...").
          if (/^(could not|unknown command)/i.test(saida)) throw new Error(saida.slice(0, 200));
          return send(200, { salvo: true, aplicado: true, comando: p.aplicar, saida: saida.slice(0, 2000) });
        } catch (e) {
          return send(200, { salvo: true, aplicado: false, comando: p.aplicar, erro: e.message });
        }
      }
      return send(405, { erro: 'método' });
    } catch (e) {
      if (!e.status) console.error(req.url, e.message);
      return send(e.status ?? 500, { erro: e.status ? e.message : 'erro interno' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const env = process.env;
  const cfg = {
    token: env.AGENT_TOKEN,
    raiz: env.CS2_DIR ?? '/cs2',
    rconHost: env.RCON_HOST ?? '127.0.0.1',
    rconPorta: Number(env.RCON_PORT ?? 27015),
    rconSenha: env.CS2_RCONPW,
  };
  if (!cfg.token || cfg.token.length < 32) throw new Error('AGENT_TOKEN ausente ou curto (rode ./gerar-env.sh)');
  if (!cfg.rconSenha) throw new Error('falta CS2_RCONPW');
  createServer(cfg).listen(Number(env.PORT ?? 8090), () => console.log('fraghub-agente no ar'));
}

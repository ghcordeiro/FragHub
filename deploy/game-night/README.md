# Noite de jogo (CS2 com Docker)

Servidor privado de CS2 para 5v5 entre amigos, com senha, fora da lista pública, com MatchZy
(knife, `.ready`, pause e demo gravada sozinha). Roda numa VM x86 da Oracle Cloud em São Paulo,
ligada só no domingo. Não depende do instalador do FragHub.

| Arquivo | Para quê |
|---|---|
| `docker-compose.yml` | Servidor (`joedwards32/cs2:5.0.1`), MariaDB local (sem porta para fora da VM) e agente do Plugin Config |
| `agente.mjs` | Configs dos plugins, console RCON e reinício do CS2 para o portal (via fraghub-power do lab) |
| `pre.sh` | Roda no container antes do CS2: instala os plugins do `versions.lock`, liga o Metamod e grava as configs |
| `versions.lock` | Metamod, CounterStrikeSharp, MatchZy, CS2-SimpleAdmin (e WeaponPaints) com versão, URL e sha256 |
| `mariadb-init.sh` | Entrypoint do MariaDB: cria/atualiza o banco e o usuário `fraghub_admin` a cada start |
| `cfg/MatchZy/config_override.cfg` | Ajustes do MatchZy (knife, ready, demos) |
| `gerar-env.sh` | Cria o `.env`: gera as senhas e pede o GSLT |
| `cloud-init.yaml` | Prepara a VM Ubuntu 24.04: Docker, UFW, swap, repo |
| `oci-create.sh` | Cria a VM uma vez (cobra dinheiro) |
| `oci-up.sh` / `oci-down.sh` | Liga e desliga a VM e mostra o IP |

Versões fixadas em 12/12/2026: Metamod 2.0.0.1494, CounterStrikeSharp 1.0.381 (with-runtime),
MatchZy 0.9.3, CS2-SimpleAdmin build-1.9.1 (com AnyBaseLib 0.9.4, PlayerSettings 0.9.4 e
MenuManager 1.4.1). Skins: WeaponPaints build-484.

## 1. Criar o GSLT (uma vez)

1. Entre em <https://steamcommunity.com/dev/managegameservers> com a **conta Steam descartável**.
   A conta precisa ter telefone verificado e não pode ser limitada.
2. App ID **730**, memo `fraghub`. Copie o token.
3. O token não vai para o git. Ele só entra no `.env` da VM, pelo `gerar-env.sh`.

## 2. Configurar o oci CLI (uma vez)

1. A conta Oracle precisa estar em **Pay As You Go**. Na conta só Free Tier, o shape E4 não sobe.
2. `oci setup config` (gera a chave da API e o `~/.oci/config`). Suba a chave pública em
   *Perfil > API keys* no console.
3. Teste: `oci iam region list --output table`.
4. Use São Paulo: `export OCI_CLI_REGION=sa-saopaulo-1` (ou `region=sa-saopaulo-1` no perfil).

## 3. Criar a VM (uma vez)

```bash
cd deploy/game-night
export OCI_CLI_REGION=sa-saopaulo-1
export FRAGHUB_OCI_COMPARTMENT_ID=ocid1.tenancy.oc1..xxxx   # ou o OCID de um compartment
./oci-create.sh
```

O script pede confirmação e cria: VCN, internet gateway, Security List (SSH só do seu IP atual,
UDP 27015 aberto para todos), subnet pública e a instância `VM.Standard.E4.Flex` com 2 OCPU,
8 GB de RAM, Ubuntu 24.04 e boot volume de 100 GB. O OCID fica em `oci.env` (fora do git).
Para mudar: `FRAGHUB_OCPUS=4`, `FRAGHUB_MEMORY_GB=16`, `FRAGHUB_SSH_PUBKEY=~/.ssh/outra.pub`.

O `cloud-init.yaml` leva uns 5 minutos: instala Docker e UFW, cria swap de 4 GB, clona o repo em
`/opt/FragHub`, gera o `.env` com as senhas e baixa a imagem.

### Primeira subida

Faça antes do primeiro domingo: o jogo tem ~60 GB e o download leva de 15 a 30 minutos.

```bash
ssh -t ubuntu@IP /opt/FragHub/deploy/game-night/gerar-env.sh   # cola o GSLT (não aparece na tela)
ssh ubuntu@IP 'cd /opt/FragHub/deploy/game-night && docker compose up -d && docker logs -f fraghub-cs2'
```

Está pronto quando o log mostra `[fraghub] matchzy 0.9.3 ok` e depois o mapa carregando.
Com `restart: unless-stopped`, o container volta sozinho a cada boot da VM.

A senha dos jogadores aparece no fim do `gerar-env.sh`. Para ver de novo:
`ssh ubuntu@IP grep CS2_PW /opt/FragHub/deploy/game-night/.env`.

Admins (MatchZy, CounterStrikeSharp e CS2-SimpleAdmin com `@css/root`: `.map`, `.start`, `.forceready`,
`.restore <rodada>`, `!kick`, `!ban`, `!admin`): ponha os SteamID64 em `FRAGHUB_ADMINS` no `.env`, separados por
vírgula, e rode `docker compose up -d`. Comandos na seção [Admin (CS2-SimpleAdmin)](#admin-cs2-simpleadmin).
Jogadores voltam a rodada atual com `.stop` dos dois times (só se ninguém levou dano).

Backup de rodada: o compose sobe o CS2 com `-allow_round_backup_files` (via `CS2_ADDITIONAL_ARGS`). Desde o
update de out/2026, sem essa opção o `mp_backup_round_auto` não grava os `matchzy_<id>_<mapa>_round<N>.txt` em
`game/csgo/` e o `.restore <rodada>` falha com `... is missing or incomplete`. Para mais argumentos, ponha
`CS2_ADDITIONAL_ARGS=...` no `.env`: eles são somados a esse. O backup `round<N>` é o placar depois de N rodadas; o MatchZy só grava o
`.json` dele quando a rodada seguinte começa, então `.restore N` só funciona a partir daí.

## 4. Domingo

No dia a dia quem liga é o portal (página **Noite de jogo**) ou o canal **▶ Ligar servidor** do TeamSpeak, com
desligamento automático: ver [`docs/noite-de-jogo.md`](../../docs/noite-de-jogo.md). Os scripts abaixo são o caminho
manual.

```bash
./oci-up.sh      # liga a VM e mostra o IP
```

Espere 2 a 5 minutos (o container atualiza o jogo se a Valve soltou update). Mande para a galera:

```
connect IP:27015; password SENHA
```

No console do CS2 (tecla `'`). O servidor não aparece na lista da comunidade.

Na partida (chat):

- `.ready` / `.unready`: todos os conectados dão `.ready` e começa o knife round.
- Depois do knife, o time que ganhou escolhe `.stay` ou `.switch`.
- `.pause` (tática), `.tech` (técnica), `.unpause` (os dois times).
- Admin: `.map de_inferno`, `.restart`, `.forceready`.

Console do servidor sem RCON exposto: `ssh -t ubuntu@IP docker attach --sig-proxy=false fraghub-cs2`
(sair com `Ctrl+P` `Ctrl+Q`). RCON só local: `ssh -L 27015:127.0.0.1:27015 ubuntu@IP` e um cliente
RCON apontando para `127.0.0.1:27015`.

## Admin (CS2-SimpleAdmin)

O [CS2-SimpleAdmin](https://github.com/daffyyyy/CS2-SimpleAdmin) dá kick, ban, mute, slay e troca de mapa para
quem está em `FRAGHUB_ADMINS`. Bans, mutes e o histórico ficam no banco `fraghub_admin` do MariaDB local (volume
`skins-db`, persistente). A senha é `FRAGHUB_ADMIN_DB_PASSWORD` no `.env` (o `gerar-env.sh` gera). A config
(`configs/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.json`) passa pelo `pre.sh` a cada start, que impõe o banco e deixa
métricas e checagem de update desligadas (o resto fica como o Plugin Config do portal gravou); sem webhook do
Discord: nada sai da VM. As mensagens saem em pt-BR.

No chat use `!comando` (ou `/comando`, que não aparece para os outros); no console ou RCON, `css_comando`.
Alvo: `#userid` (veja em `!players`) ou parte do nome. Tempo em minutos, `0` = permanente.

| Comando | O que faz |
|---|---|
| `!admin` | Menu de admin (jogadores, servidor, bans) |
| `!players` / `!who <alvo>` | Lista jogadores com `#userid` / mostra dados de um jogador |
| `!kick <alvo> [motivo]` | Expulsa |
| `!ban <alvo> [minutos] [motivo]` / `!addban <steamid64> [minutos] [motivo]` | Bane (conectado / por SteamID) |
| `!unban <steamid64 ou nome>` | Tira o ban |
| `!mute` / `!gag` / `!silence <alvo> [minutos] [motivo]` | Corta voz / chat / os dois (`!unmute`, `!ungag`, `!unsilence`) |
| `!warn <alvo> [motivo]` | Advertência |
| `!slay <alvo>` / `!slap <alvo> [dano]` | Mata / dá um tapa |
| `!team <alvo> <ct\|t\|spec>` | Troca de time |
| `!map <mapa>` / `!wsmap <id>` | Troca o mapa / mapa da Workshop |
| `!rr` | Reinicia a partida |
| `!say` / `!csay` / `!asay <mensagem>` | Mensagem como admin no chat / no centro / só para admins |
| `!history <alvo>` / `!penalties` | Histórico de punições |

`!map`, `!rr`, `!team`, `!asay` e `!ban` também existem no MatchZy: com `!` os dois plugins recebem o comando.
Durante a partida prefira os comandos do MatchZy com ponto (`.map`, `.restart`).

Conferir pelo RCON (túnel da seção 4): `css_plugins list` deve listar `CS2-SimpleAdmin`. Tabelas no banco:
`docker exec fraghub-db sh -c 'mariadb -ufraghub_admin -p"$FRAGHUB_ADMIN_DB_PASSWORD" fraghub_admin -e "show tables"'`.

## 5. Baixar as demos

O MatchZy grava uma demo por mapa em `/opt/FragHub/deploy/game-night/demos` na VM (volume
persistente, sobrevive a restart e a update). Elas são o insumo do cs-mira (análise de mira).

```bash
rsync -av ubuntu@IP:/opt/FragHub/deploy/game-night/demos/ ./demos/
```

## 6. Desligar

```bash
./oci-down.sh
```

Desligue sempre. Com a VM parada, a Oracle não cobra CPU nem memória. O disco continua cobrando.

## Custo estimado

Estimativa com a tabela pública da Oracle, **não conferida para a sua conta**. Confira na
[calculadora da Oracle](https://www.oracle.com/cloud/costestimator.html) antes de criar a VM.

| Item | Conta | Por mês |
|---|---|---|
| E4.Flex 2 OCPU + 8 GB, 6 h por domingo (~26 h/mês) | 2 × US$ 0,025 + 8 × US$ 0,0015 = ~US$ 0,062/h | ~US$ 1,60 |
| Boot volume 100 GB (Balanced), cobra mesmo parado | ~US$ 0,0425/GB | ~US$ 4,25 |
| Tráfego de saída | os primeiros 10 TB/mês são grátis | US$ 0 |
| **Total** | | **~US$ 6/mês** |

Com 4 OCPU, a parte da VM vai para ~US$ 3/mês. Os 200 GB de block storage do Always Free podem
cobrir o disco, se o lab ARM não estiver usando essa cota. Para parar de pagar o disco: termine
a instância e apague o boot volume no console.

## Plugin Config pelo portal

O admin edita as configs dos plugins em **Admin → Config. de plugins** no portal. Caminho:
portal → `fraghub-api` → `fraghub-power` (lab) → **agente** desta VM (`agente.mjs`, serviço `agente` do compose) →
arquivo no volume `cs2` + RCON. Com a VM desligada, a tela diz "Ligue o servidor para editar" (409); ligando, 503.

- **Rede:** o agente usa a rede do host (o UFW vale para ele; porta publicada pelo Docker passaria por fora do UFW) e
  escuta na **8090/tcp**. Só o lab chega nela: regra do UFW `ufw allow from 10.0.0.193 to any port 8090 proto tcp`
  (IP privado do nó do lab), Security List da subnet da VM com TCP 8090 só de `10.0.0.193/32`, e o caminho entre as
  duas VCNs é um Local Peering Gateway (nada passa pela internet). Sem a regra do UFW, a porta fica fechada.
- **Token:** `FRAGHUB_AGENT_TOKEN` no `.env` (o `gerar-env.sh` gera; no lab vem do Infisical, `/fraghub/power`
  `AGENT_TOKEN`, o mesmo que o fraghub-power usa).
- **Arquivos (lista fixa no `agente.mjs`; o cliente só escolhe o plugin, nunca o caminho):**

| Plugin | Arquivo | O que o `pre.sh` faz a cada boot | Aplicar depois de salvar |
|---|---|---|---|
| `matchzy` | `cfg/MatchZy/config_override.cfg` | copia a versão do repositório, **exceto** se existir `config_override.cfg.portal` (o agente cria ao salvar): aí mantém a do portal. Nos dois casos garante a linha `exec MatchZy/fraghub_webhook.cfg` no fim (ver "Webhook do portal") | `exec MatchZy/config_override.cfg` |
| `cs2-simpleadmin` | `configs/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.json` | impõe só `DatabaseConfig`, `EnableMetrics=false` e `EnableUpdateCheck=false`; o resto fica | `css_plugins reload "CS2-SimpleAdmin (RELEASE)"` |
| `weaponpaints` | `configs/plugins/WeaponPaints/WeaponPaints.json` | impõe só as chaves `Database*`; o resto fica | `css_plugins reload WeaponPaints` |

  O portal não vê nem grava as chaves de banco (o agente tira na leitura e devolve o valor do disco na gravação) e o
  agente recusa JSON inválido antes de gravar. A gravação é atômica (arquivo `.tmp` + rename, mesmo modo). Se o RCON
  não responder (servidor ainda subindo), o arquivo fica salvo e a tela avisa que vale no próximo boot.
- **Voltar o MatchZy à versão do repositório:** `rm game/csgo/cfg/MatchZy/config_override.cfg.portal` no volume
  (`docker exec fraghub-agente rm /cs2/game/csgo/cfg/MatchZy/config_override.cfg.portal`) e
  `docker compose restart cs2`.
- **Logs:** `docker logs fraghub-agente` (uma linha JSON por gravação, sem o conteúdo).

### Console RCON e reiniciar pelo portal

A página **Admin → Servidores** usa o mesmo agente (mesma porta, mesmo token): `POST /rcon` com `{"comando"}` executa
no RCON local só os comandos da allowlist (a mesma da API: `status`, `mp_*` de round, `say`, `kick`, `ban`,
`changelevel`, `exec <x>.cfg`...; sem `;`, sem caracteres de controle, sem `rcon_password`/`sv_password`), e
`POST /reiniciar` manda `quit` pelo RCON: o servidor fecha e o `restart: unless-stopped` sobe o container `cs2` de
novo. O agente não tem o socket do Docker. Fluxo completo: [`docs/noite-de-jogo.md`](../../docs/noite-de-jogo.md).

## Webhook do portal (partidas e ao vivo)

O MatchZy manda os eventos da partida para a API do portal (`POST /api/matches/webhook`): o portal mostra a partida
ao vivo e grava partida, estatísticas e ELO no fim de cada mapa. Fluxo da API em
[`docs/noite-de-jogo.md`](../../docs/noite-de-jogo.md), seção "Partidas e ao vivo".

- **`.env`:** `FRAGHUB_WEBHOOK_URL` (no lab, `https://<host do portal>/api/matches/webhook`, pela internet via
  Cloudflare Tunnel) e `FRAGHUB_WEBHOOK_SECRET` (o `WEBHOOK_SECRET` da API; no lab, Infisical `/fraghub/portal`).
  Vazios = webhook desligado.
- **`pre.sh`, a cada boot:** grava `cfg/MatchZy/fraghub_webhook.cfg` (modo 600) com `matchzy_remote_log_url`,
  `matchzy_remote_log_header_key "x-fraghub-secret"` e `matchzy_remote_log_header_value`, e garante
  `exec MatchZy/fraghub_webhook.cfg` no fim do `config_override.cfg`. O segredo não vai ao Git nem aparece no
  Plugin Config (o arquivo não está na lista do agente). Se alguém apagar a linha do `exec` pelo portal, o próximo
  boot recoloca; até lá as cvars já carregadas continuam valendo.
- **Ligar sem reiniciar (servidor no ar):** o `pre.sh` só roda no boot. Com o servidor no ar, grave o
  `fraghub_webhook.cfg` no volume (o agente monta o volume em `/cs2`) e aplique por RCON
  `exec MatchZy/fraghub_webhook.cfg`: o MatchZy lê `matchzy_remote_log_url` a cada evento. Reiniciar o container
  `cs2` também serve, mas só com ninguém jogando.
- **Conferir:** `docker logs fraghub-cs2 | grep SendEventAsync` mostra `Sent round_end to ... (200)`; na API,
  `kubectl -n fraghub logs deploy/fraghub-api | grep WEBHOOK`.
- O MatchZy só manda eventos com partida rodando (todos `.ready` ou admin `.start`); aquecimento não gera nada.

## Skins (banco central no lab)

> **Risco:** WeaponPaints dá skins que o jogador não tem, e isso viola as regras da Valve para
> servidores. A punição conhecida é o **ban do GSLT e da conta Steam dona do token** (por isso a
> conta descartável). Os jogadores não instalam nada e as contas deles não estão em jogo.

O jogador escolhe as skins no portal (`/skins`) e **todo servidor de jogo usa as mesmas**: existe um banco só,
`fraghub_skins` no `fraghub-mariadb` do lab, com o usuário `fraghub_skins` (acesso só a esse banco). A API do lab
(`FRAGHUB_ENABLE_SKINS=1`) grava nele e o WeaponPaints de cada VM lê dele pela rede privada da OCI.

No `.env` da VM:

```bash
COMPOSE_PROFILES=skins
FRAGHUB_SKINS_DB_HOST=10.0.0.193   # IP privado do nó do lab (hostPort do fraghub-mariadb)
FRAGHUB_SKINS_DB_PORT=3306
FRAGHUB_SKINS_DB_PASSWORD=...      # Infisical /fraghub/cs2 FRAGHUB_SKINS_DB_PASSWORD (a mesma do lab)
```

e `docker compose up -d`. O `pre.sh` instala o WeaponPaints, grava o banco na config e põe
`FollowCS2ServerGuidelines=false` na CounterStrikeSharp. No jogo: `!ws`, `!knife`, `!gloves`, `!agents`, `!music`
(`!wp` recarrega o que foi escolhido no portal). Sem `FRAGHUB_SKINS_DB_HOST`, o WeaponPaints usa o MariaDB local da
VM (instalação avulsa, sem o lab).

- **Tabelas:** o `migrar.sh` da API (initContainer no lab) cria as `wp_*` com o mesmo schema do plugin
  (`scripts/installer/sql/plugins-cs2/001_weaponpaints.sql`, só `CREATE TABLE IF NOT EXISTS`); o plugin roda o mesmo
  ao carregar. Banco e usuário são criados pelo MariaDB do lab a cada start (`--init-file`, ver o doc do lab).
- **Rede:** o `fraghub-mariadb` publica a 3306 só no IP privado do nó (`hostPort` com `hostIP: 10.0.0.193`, nunca
  pelo Cloudflare Tunnel). A Security List do lab abre TCP 3306 só para a subnet das VMs de jogo (`10.20.1.0/24`) e a
  NetworkPolicy do banco só aceita os pods do namespace `fraghub` e essa subnet. VM nova na mesma subnet já enxerga.
- **Catálogo:** a imagem da API traz os `data/*_en.json` do WeaponPaints na versão do `versions.lock` (sha256 conferido
  no build).

Para desligar: tire `skins` de `COMPOSE_PROFILES` e rode `docker compose up -d`. O WeaponPaints vai para
`plugins/disabled` e a trava volta a `true`. As escolhas continuam no banco central.

## Atualizar plugins

O workflow `cs2-plugin-watch` confere todo dia se saiu release nova e abre um PR que atualiza o
`versions.lock` (versão, URL e sha256). O mesmo lock vale para o instalador. Para trocar à mão:
mude versão, URL e sha256 juntos (`shasum -a 256 arquivo`) e rode
`docker compose up -d --force-recreate`. Se o sha256 não bater, o servidor não sobe e o log diz qual
plugin falhou. Depois de update grande do CS2, a CounterStrikeSharp às vezes precisa de versão nova.

## Problemas comuns

- **Download do jogo recomeça do zero / `state is 0x602` / `Disk write failure` no `content_log.txt`:** a pasta
  `game/` do volume ficou com dono root (o bind mount das demos cria as pastas assim). O serviço `volume-init` do
  compose corrige o dono antes de cada subida; numa instalação antiga, rode `docker compose up -d` de novo.
- **Ninguém conecta:** confira `sudo ufw status` (27015/udp), a Security List na Oracle e se o
  container está de pé (`docker ps`).
- **`[fraghub] pre.sh falhou`:** leia as linhas `[fraghub]` em `docker logs fraghub-cs2`.
- **`FRAGHUB_ADMIN_DB_PASSWORD vazio` ou `rode ./gerar-env.sh` no `docker compose up`:** `.env` antigo; rode
  `./gerar-env.sh` (só gera o que falta) e suba de novo.
- **SimpleAdmin sem banco:** `docker logs fraghub-db` e `docker logs fraghub-cs2 2>&1 | grep -i simpleadmin`.
- **Lag:** suba para 4 OCPU (console da Oracle: *Edit shape*, com a VM parada).
- **Demo não aparece:** a pasta `demos` precisa ser do uid 1000 (`sudo chown 1000:1000 demos`).

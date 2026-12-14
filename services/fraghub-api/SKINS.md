# API de skins (WeaponPaints)

Skins são **opcionais e desligadas por padrão**. O WeaponPaints dá itens que o jogador não tem, o que
viola as diretrizes de servidor da Valve: o GSLT do servidor pode ser banido. Use só com GSLT de conta
descartável e servidor privado com senha.

## Variáveis

| Variável                          | Padrão                  | Descrição                                                                                      |
| --------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------- |
| `FRAGHUB_ENABLE_SKINS`            | `0`                     | `1` liga as rotas `/api/skins/*`. Com `0`, toda rota responde `404 {"code":"SKINS_DISABLED"}`. |
| `SKINS_DB_HOST` / `SKINS_DB_PORT` | `127.0.0.1` / `3306`    | MariaDB do plugin.                                                                             |
| `SKINS_DB_NAME`                   | `fraghub_skins`         | Banco próprio do WeaponPaints (tabelas `wp_*`).                                                |
| `SKINS_DB_USER`                   | `fraghub_skins`         | Usuário com `GRANT` só nesse banco. Não enxerga usuários nem tokens da API.                    |
| `SKINS_DB_PASSWORD`               | (obrigatória com skins) | Senha desse usuário (`FRAGHUB_SKINS_DB_PASSWORD` no instalador).                               |
| `SKINS_CATALOG_PATH`              | `assets/skins-catalog`  | Diretório com os JSON do catálogo (`skins_en.json`, `gloves_en.json`...).                      |

O instalador (`FRAGHUB_ENABLE_SKINS=1` no wizard) cria o banco e o usuário em `plugins-extended-cs2.sh`,
copia o catálogo do pacote do plugin para `/opt/fraghub/state/skins-catalog`, grava essas variáveis no
`.env` da API (`api-setup.sh`) e faz o build do portal com `VITE_ENABLE_SKINS=1` (`portal-setup.sh`).
Sem a flag, nada disso acontece e o portal não mostra a página de skins.

## Lab (banco central)

No lab, `fraghub_skins` fica no `fraghub-mariadb` (o mesmo MariaDB do portal, banco e usuário separados) e todas as
VMs de jogo leem dele: ver `deploy/game-night/README.md`, seção Skins. A imagem da API já traz o catálogo
(`assets/skins-catalog`, baixado no build com o sha256 do `versions.lock`) e o `migrar.sh` cria as tabelas `wp_*`
quando `FRAGHUB_ENABLE_SKINS=1` (usa as mesmas `SKINS_DB_*`). O portal do lab é buildado com `VITE_ENABLE_SKINS=1`
(workflow `imagens`).

## Catálogo

Os JSON vêm do diretório `data/` do próprio pacote do WeaponPaints (GPL-3.0), na versão fixada com
sha256 em `deploy/game-night/versions.lock`. Eles não ficam no repositório: são ~3 MB que mudam a cada
atualização do CS2 e precisam bater com o binário do plugin que está no servidor.

Para desenvolvimento local:

```bash
url="$(awk '$1 == "weaponpaints" {print $5}' deploy/game-night/versions.lock)"
curl -sSL -o /tmp/wp.zip "$url"
mkdir -p services/fraghub-api/assets/skins-catalog
unzip -j -o /tmp/wp.zip 'addons/counterstrikesharp/plugins/WeaponPaints/data/*_en.json' \
  -d services/fraghub-api/assets/skins-catalog
```

## Endpoints

- `GET /api/skins/catalog/index`: lista os `.json` do catálogo.
- `GET /api/skins/catalog/:filename`: um JSON do catálogo (ex.: `skins_en.json`). Só nomes simples, sem caminho.
- `GET /api/skins/loadout`: linhas `wp_*` do jogador logado.
- `PATCH /api/skins/loadout`: corpo validado por [`src/skins/domain.ts`](./src/skins/domain.ts).

O loadout exige JWT e Steam vinculada (`users.steam_id`); sem Steam responde `428 {"code":"STEAM_REQUIRED"}`.
O SteamID vem sempre da conta logada, nunca do corpo: cada jogador só lê e grava o próprio loadout.
Escrita limitada a 40 `PATCH` por minuto por jogador (`skinsWriteLimiter`).

## Login e vínculo com a Steam

- `GET /api/auth/steam/link` (logado) vincula a Steam à conta.
- `GET /api/auth/steam/login` entra com a Steam (cria a conta se o SteamID ainda não existe).

Os dois validam a resposta OpenID 2.0 da Steam antes de confiar no `claimed_id`: `mode=id_res`,
`op_endpoint` da Steam, `claimed_id` igual a `identity` e assinado, `return_to` igual à URL de callback
do `.env` (com o mesmo `state`), nonce com menos de 5 minutos e não reutilizado, e por fim
`check_authentication` na Steam. As URLs de retorno e de redirecionamento vêm só do `.env`
(`STEAM_RETURN_URL`, `STEAM_REALM`, `FRONTEND_URL`).

## Checklist E2E (operador)

1. Instalador com `FRAGHUB_ENABLE_SKINS=1`: `WeaponPaints.dll`, `gamedata/weaponpaints.json`, tabelas `wp_*` em `fraghub_skins`.
2. `.env` da API com `FRAGHUB_ENABLE_SKINS=1` e `SKINS_*`; catálogo em `SKINS_CATALOG_PATH`.
3. Jogador: login no portal, vincula a Steam no perfil, escolhe a skin em `/skins`, salva; no CS2, `!wp`.

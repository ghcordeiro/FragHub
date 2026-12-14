# Desenho: instalador do FragHub para Windows

- **Status:** proposta, só documentação (nada implementado)
- **Data:** 2026-11-30
- **Escopo:** servidor privado de CS2 para mix, hospedado no PC pessoal (Windows) de um amigo, com o portal FragHub junto.
- **Atenção:** escrito antes da 0.9.0. A tabela "Comportamentos atuais do instalador" descreve o instalador de então; desde a F2 (#32) o CS:GO é opt-in (`FRAGHUB_ENABLE_CSGO=0`), o UFW não abre mais `27015/tcp` e o `fraghub-cs2` sobe pelo instalador. Para rodar o jogo no Windows hoje, o caminho pronto é o Docker de `deploy/game-night/` (F0, #31).

---

## 1. Problema e o que é preciso

Um amigo hospeda um servidor privado de CS2 para mix na máquina pessoal dele, que roda Windows. O FragHub hoje só instala em Ubuntu LTS (`scripts/installer/install.sh`). A constituição do projeto diz "Sem suporte Windows na v1.0" (`docs/dev/specs/project/CONSTITUTION.md`), e o spec do instalador lista Windows como fora de escopo (`docs/dev/specs/features/cli-installer/spec.md`).

### Requisitos

1. **Se autoconfigura.** O usuário roda um comando, responde poucas perguntas e recebe no fim o link do portal e o comando de `connect`.
2. **Não pesa na máquina.** Com o mix desligado, o custo fica perto de zero. O servidor de CS2 só fica ligado durante o mix.
3. **Não exige abrir porta no roteador nem IP fixo.** Isso vale também para CGNAT, comum em provedor residencial.
4. **Os jogadores entram de fora da casa do amigo** com o menor atrito possível.
5. **O painel sysadmin não pode vazar.** Ele é "LAN-only" e não tem autenticação.
6. **Atualização e desinstalação limpas.** A desinstalação não pode deixar lixo nem quebrar outro WSL que já exista na máquina.

### Restrições

- **O servidor de CS2 dedicado só roda em x86_64.** O `precheck.sh` já barra outra arquitetura (`check_architecture`). Por isso a VM ARM da OCI não hospeda o jogo. Ela ainda pode servir de relay de UDP (ver seção 3.3).
- **O instalador atual depende de Linux.** Ele usa systemd, LinuxGSM, apt, UFW, Nginx e MariaDB. São cerca de 25 scripts Bash em `scripts/installer/`.
- **O CS2 do servidor usa UDP 27015** para jogo e consultas A2S. O RCON usa TCP 27015 e o GOTV usa UDP 27020 (o `bootstrap.sh` já abre essas portas no UFW).
- **Login Steam e Google exigem URL pública estável.** O `api-setup.sh` grava `STEAM_RETURN_URL`, `GOOGLE_REDIRECT_URI` e `FRONTEND_URL`. Uma URL que muda a cada reinício quebra o login.

### Comportamentos atuais do instalador que importam aqui

| Onde | O que faz hoje | Por que importa no Windows |
|---|---|---|
| `precheck.sh` | Exige `MIN_RAM_GB=8` e `MIN_DISK_GB=100` lidos **de dentro** do Linux | Com o WSL limitado a 6 GB, o precheck falha. O `df` dentro do WSL mostra o tamanho virtual do VHDX (até 1 TB), não o espaço livre real do `C:`. |
| `game-bootstrap.sh` | Provisiona **CS2 e CS:GO**, sempre | O CS:GO baixa dezenas de GB à toa. Precisa de uma flag para pular. |
| `game-services.sh` | `systemctl enable fraghub-cs2.service` (sobe no boot) e um timer de update a cada 2 min | No PC pessoal o CS2 deve ficar **desligado** por padrão. |
| `bootstrap.sh` | Liga o UFW e abre 22, 80, 443 e 27015 | No WSL isso é desnecessário. Quem filtra é o firewall do Windows/Hyper-V (ver seção 3.2). |
| `nginx.sh` | Site em `:80 default_server` e Certbot opcional | O TLS fica no Cloudflare. O Certbot não é usado. |
| `sysadmin-setup.sh` | Nginx em `:8080` com `allow 127.0.0.1`, `10/8`, `172.16/12` e `192.168/16`. **Não é chamado pelo `install.sh`.** | Ver a seção 7. Por trás de um túnel, todo acesso chega de `127.0.0.1`. |
| `install.sh --config <arquivo>` | Já roda sem perguntas (`FRAGHUB_NON_INTERACTIVE=1`) | É a base para as "respostas prontas" do caminho A. |
| `teardown.sh` e `scripts/upgrade.sh` | Já existem | São reaproveitados na desinstalação e na atualização. |

---

## 2. Abordagens

Estimativas em dias de trabalho de uma pessoa que conhece o repositório. Os custos mensais são aproximados e devem ser conferidos na hora de contratar.

### Caminho A: WSL2 + Ubuntu + `install.sh` com respostas prontas

Um script PowerShell ativa o WSL2, cria uma distro Ubuntu **dedicada** ("FragHub"), gera um arquivo de respostas e roda o `install.sh --config` lá dentro. O portal sai por Cloudflare Tunnel. O tráfego do jogo sai por relay de UDP, Tailscale ou playit (ver seção 3.3).

- **Prós:** reaproveita 100% do instalador e dos plugins, que são testados no Linux. Uma base de código só, e o caminho Linux continua sendo a referência. Instala e remove de forma isolada (`wsl --unregister`). Limite de RAM e CPU nativo via `.wslconfig`.
- **Contras:** exige virtualização ligada na BIOS e um reboot na primeira ativação do WSL. Traz as pegadinhas do WSL: a VM desliga quando fica ociosa, há a camada de rede NAT ou espelhada, e tudo depende do usuário estar logado (seção 10). Overhead de 300 a 500 MB da VM.
- **Custo:** R$ 0 com Tailscale. Com relay em VPS pequena, cerca de R$ 20 a 35 por mês. Com a VM da OCI que já existe, R$ 0, se a região servir.
- **Trabalho:** **8 a 10 dias** (detalhe na seção 9).

### Caminho B: Windows nativo

Reescrever o instalador em PowerShell: SteamCMD direto (sem LinuxGSM), CS2 dedicado para Windows, MariaDB e Node para Windows, Nginx ou IIS, e serviços via NSSM ou WinSW. Seria preciso validar o CounterStrikeSharp e os plugins FragHub no build Windows.

- **Prós:** sem VM e sem WSL. É o menor overhead de memória e não depende de virtualização.
- **Contras:** dois instaladores para manter para sempre, e o de Windows sem CI. Cerca de 25 scripts para portar, mais `upgrade.sh`, `cs2-update-monitor.sh` e `teardown.sh`. Contraria a constituição de forma muito mais forte que o caminho A. Também não resolve a parte de rede: o túnel continua sendo necessário.
- **Custo:** o mesmo do caminho A em rede.
- **Trabalho:** **20 a 30 dias**, mais manutenção dobrada.

### Alternativa: VPS x86 em São Paulo

Uma VPS Ubuntu x86 com IP público roda o `install.sh` como está. Os jogadores usam `connect ip:27015` direto.

- **Prós:** zero código novo. Fica no ar 24/7 sem depender do PC do amigo. Latência boa e previsível para quem está no Brasil. Não pesa nada na máquina dele.
- **Contras:** custa **R$ 50 a 100 por mês**. Uma VPS barata de CPU compartilhada pode dar "lag" de tick num servidor de 10 jogadores, então é preciso escolher bem o plano. Também não atende o pedido de rodar na máquina dele.
- **Trabalho:** cerca de **1 dia**, entre provisionar, rodar o instalador e testar.

### Comparativo

| | A: WSL2 | B: nativo | VPS SP |
|---|---|---|---|
| Código novo | PowerShell fino + flags no `install.sh` | Instalador inteiro em PowerShell | Nenhum |
| Trabalho | 8 a 10 dias | 20 a 30 dias | cerca de 1 dia |
| Custo por mês | R$ 0 a 35 | R$ 0 a 35 | R$ 50 a 100 |
| Peso no PC (mix desligado) | cerca de 0,7 a 1 GB de RAM | cerca de 0,4 GB | 0 |
| Porta no roteador | Não | Não | Não (IP público) |
| Manutenção | Baixa (um instalador só) | Alta (dois) | Baixa |
| Depende do PC ligado | Sim | Sim | Não |

### Recomendação

**Caminho A**, com estas escolhas:

1. **Portal:** Cloudflare Tunnel **nomeado**, num subdomínio de uma zona no Cloudflare.
2. **Jogo, primeira opção:** relay de UDP próprio (WireGuard num VPS pequeno ou na VM OCI). O jogador só digita `connect`, sem instalar nada.
3. **Jogo, opção sem custo:** Tailscale, com o servidor compartilhado para os jogadores.
4. **playit.gg só como experimento.** A própria playit lista o CS2 como jogo que **não funciona bem**: "Steam sees the server information, but cannot connect" ([playit: games that don't work well](https://playit.gg/support/playit-unsupported/)). Não dá para basear o desenho nele sem um teste que prove o contrário.

Se o amigo topar pagar R$ 50 a 100 por mês e não fizer questão de hospedar em casa, a VPS vence: é 1 dia contra 8 a 10. Esta é a primeira pergunta em aberto (seção 11).

---

## 3. Arquitetura do caminho recomendado

### 3.1 Visão geral

```
                      Internet
   Jogadores ──UDP 27015──► [Relay SP: WireGuard + DNAT]  (VPS pequena ou VM OCI)
       │                            ▲
       │ HTTPS                      │ túnel WireGuard (saída do PC, UDP 51820)
       ▼                            │
 [Cloudflare edge] ◄── cloudflared (conexão de saída) ──┐
                                                          │
 ┌──────────── PC Windows do amigo ──────────────────────┼─────────┐
 │  Agendador de Tarefas: "FragHub keepalive" (ao logon) │         │
 │  Atalhos: "Ligar mix" / "Desligar mix"                │         │
 │  %UserProfile%\.wslconfig (RAM/CPU/rede)              │         │
 │                                                        │         │
 │  ┌──── WSL2, distro "FragHub" (Ubuntu 24.04, systemd) ┴───────┐ │
 │  │ cloudflared.service ─► http://localhost:80 (Nginx)         │ │
 │  │ nginx :80 ─► portal (dist) + /api ─► fraghub-api :3001     │ │
 │  │ mariadb (127.0.0.1:3306)                                   │ │
 │  │ wg-quick@fraghub (cliente do relay)                        │ │
 │  │ fraghub-cs2.service (LinuxGSM)  ◄ desligado por padrão     │ │
 │  │ fraghub-cs2-monitor.timer                                  │ │
 │  └────────────────────────────────────────────────────────────┘ │
 └──────────────────────────────────────────────────────────────────┘
```

Ponto central do desenho: **todos os agentes de túnel rodam dentro do WSL e só fazem conexões de saída.** Nada precisa entrar pelo Windows, então não é preciso regra de firewall de entrada nem `netsh portproxy`.

### 3.2 Rede do WSL: NAT ou espelhado

- **Espelhado** (`networkingMode=mirrored`) exige Windows 11 22H2 ou mais novo ([Microsoft: configuração do WSL](https://learn.microsoft.com/en-us/windows/wsl/wsl-config)). Ele compartilha as interfaces e o `127.0.0.1` com o Windows, **inclusive UDP**. Assim o próprio amigo joga com `connect 127.0.0.1:27015`, e jogadores na mesma rede de casa entram pelo IP do PC. O firewall do Hyper-V filtra a entrada e vem ligado por padrão ([Microsoft: rede no WSL](https://learn.microsoft.com/en-us/windows/wsl/networking)). Isso é bom aqui: ninguém da LAN alcança as portas do WSL sem uma regra explícita.
- **NAT** (padrão) funciona no Windows 10. O `localhostForwarding` do Windows para o WSL é confiável para TCP. Para UDP, **é preciso confirmar no teste**. Se não funcionar, o amigo entra pelo relay como todo mundo.
- **Decisão:** usar espelhado quando o Windows permitir e NAT como fallback. O instalador detecta o build do Windows.
- **Risco conhecido do espelhado:** GPO que desliga IPv6 impede o modo espelhado de funcionar ([WSL issue #11090](https://github.com/microsoft/WSL/issues/11090)). O instalador valida o modo depois do boot e volta para NAT se falhar.

### 3.3 Como o tráfego do jogo sai de casa

| Opção | Jogador instala algo? | Latência | Custo | Situação |
|---|---|---|---|---|
| **Relay WireGuard próprio em SP** | Não | Casa→SP + SP→jogador; para quem está no Sudeste, estimo 5 a 20 ms a mais (medir) | R$ 0 (OCI, se a região servir) ou cerca de R$ 20 a 35 por mês | **Recomendado** |
| **Tailscale** | Sim (cliente Tailscale) | Quase nada a mais quando a conexão P2P direta funciona. Muito mais se cair no relay DERP | R$ 0 | Plano pessoal grátis com até 6 usuários ([Tailscale, abr/2026](https://tailscale.com/blog/pricing-v4)). Um mix tem 9 convidados, então é preciso compartilhar o nó com outras tailnets ([verificar regras de "sharing"](https://tailscale.com/docs/reference/faq/pricing)) |
| **ZeroTier** | Sim | Parecida com a do Tailscale | R$ 0 no plano grátis | Conferir o limite atual de dispositivos do plano grátis |
| **playit.gg** | Não | No grátis, rota "Global Anycast" sem garantia de região. A região América do Sul (SP e Chile) é só no Premium, a partir de US$ 3 por mês ([playit: lower ping](https://playit.gg/support/how-to-lower-ping/), [Premium](https://playit.gg/support/playit-premium/)) | R$ 0 a cerca de R$ 18 | **CS2 listado como não suportado** ([playit](https://playit.gg/support/playit-unsupported/)). Há também uma nota da playit dizendo que túnel TCP+UDP exige Premium. Só como experimento |

**Como funciona o relay:** um servidor Linux com IP público (pode ser ARM, porque só repassa pacotes) roda WireGuard. A distro FragHub conecta nele como cliente, por saída UDP 51820, o que funciona atrás de CGNAT com `PersistentKeepalive`. O relay faz DNAT de `UDP 27015` (e `27020`, se usar GOTV) para o IP do PC no túnel. Para o CS2 ver o IP real de cada jogador, a resposta precisa voltar pelo túnel: usar policy routing no lado do PC (tabela própria para pacotes vindos de `wg0`) em vez de SNAT. Com SNAT, que é mais simples, todos os jogadores aparecem com o mesmo IP. Isso atrapalha ban por IP e limites por IP. Começar com SNAT e trocar se incomodar.

### 3.4 Portal pelo Cloudflare Tunnel

- **Túnel nomeado, não "quick tunnel".** O quick tunnel (`trycloudflare.com`) não precisa de conta, mas gera um endereço aleatório a cada execução, não tem garantia de disponibilidade e limita 200 requisições simultâneas ([Cloudflare: quick tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)). O endereço aleatório quebra `STEAM_RETURN_URL` e o OAuth. O túnel nomeado usa um hostname numa zona da conta Cloudflare e mantém o endereço estável.
- **Precisa de um domínio no Cloudflare.** Pode ser um subdomínio de uma zona que o Guilherme já tem ou um domínio do amigo (pergunta em aberto). O instalador pede o **token do túnel**, criado no painel Zero Trust, e roda `cloudflared service install <token>` dentro do WSL.
- **Ingress fechado:** só `mix.<dominio> → http://localhost:80` e uma regra final `http_status:404`. Detalhes na seção 7.
- O instalador passa a gravar `FRAGHUB_DOMAIN`, `FRAGHUB_FRONTEND_URL=https://mix.<dominio>`, `FRAGHUB_STEAM_RETURN_URL=https://mix.<dominio>/api/auth/steam/callback` e o equivalente do Google. Os valores atuais apontam para `127.0.0.1`.

### 3.5 Arquivos do lado Windows

```
C:\ProgramData\FragHub\
  FragHub.ps1              # instalar / -Start / -Stop / -Update / -Uninstall / -Status
  answers.env              # respostas (ACL só do usuário + SYSTEM); apagado após uso
  wslconfig.backup         # cópia do .wslconfig original, se existia
  logs\install-*.log
  backups\                 # dumps do banco exportados antes de update/uninstall
Área de trabalho:  "Ligar mix", "Desligar mix", "Portal FragHub"
Agendador:         \FragHub\Keepalive (ao logon do usuário)
```

`.wslconfig` proposto. Ele é **global** para todas as distros, então o instalador faz merge e guarda o original:

```ini
[wsl2]
memory=6GB            # teto, não reserva
processors=4
swap=2GB
networkingMode=mirrored   # só Win11 22H2+; senão omitido (NAT)
guiApplications=false     # sem WSLg = menos RAM
gpuSupport=false          # o servidor não usa GPU

[general]
instanceIdleTimeout=-1    # distro não desliga sozinha

[experimental]
autoMemoryReclaim=gradual
sparseVhd=true
```

Todas as chaves acima estão na [documentação do `.wslconfig`](https://learn.microsoft.com/en-us/windows/wsl/wsl-config). `vmIdleTimeout` e `networkingMode` só valem no Windows 11. O padrão de `memory` é 50% da RAM do Windows. Os valores 6 GB e 4 CPUs são o ponto de partida: o instalador ajusta pela RAM total (ver seção 6).

---

## 4. Fluxo do instalador (visão do usuário)

O amigo recebe um link e cola isto num PowerShell **como administrador**:

```powershell
irm https://raw.githubusercontent.com/ghcordeiro/FragHub/<tag>/scripts/windows/FragHub.ps1 -OutFile $env:TEMP\FragHub.ps1
powershell -ExecutionPolicy Bypass -File $env:TEMP\FragHub.ps1
```

O link aponta para uma **tag fixa**, nunca para `main`. O script confere o próprio hash antes de rodar.

1. **Checagem do Windows (cerca de 10 s).** Versão e build (10 ou 11, 22H2 ou mais), virtualização ativa, RAM total, **espaço livre real no `C:`** (mínimo de cerca de 80 GB com CS2 sem CS:GO; confirmar o número no spike) e se já existe uma distro "FragHub". Se algo faltar, mostra uma mensagem clara: por exemplo, "Ative a virtualização na BIOS: ...".
2. **Perguntas (cerca de 1 min).** São só estas:
   - nome do servidor;
   - e-mail e senha do admin do portal;
   - Steam Web API Key, com link de onde gerar;
   - GSLT (opcional, ver seção 5);
   - token do Cloudflare Tunnel e hostname;
   - como os jogadores vão entrar: `relay` (pede o arquivo `relay.conf` que o Guilherme gera), `tailscale` ou `nenhum por enquanto`.
   
   O resto é gerado automaticamente: senhas do banco e do RCON, `sv_password` do mix e segredos JWT e webhook.
3. **Ativar o WSL.** `wsl --install --no-distribution`. Se o Windows pedir reboot, o script registra uma retomada (tarefa única ao logon) e avisa: "Reinicie; a instalação continua sozinha quando você entrar."
4. **Criar a distro dedicada.** `wsl --install Ubuntu-24.04 --name FragHub`. Se o `--name` não existir na versão do WSL, usar `wsl --import FragHub` com o rootfs oficial do Ubuntu para WSL. Depois liga `systemd=true` em `/etc/wsl.conf`, cria o usuário `fraghub-admin` com sudo e aplica o `.wslconfig`.
5. **Rodar o FragHub (20 a 60 min, a maior parte é o download do CS2).** Clona o repositório na tag e roda `install.sh --config /tmp/answers.env` com `FRAGHUB_ENABLE_GAME_STACK=1`, `FRAGHUB_ENABLE_CSGO=0`, `FRAGHUB_CS2_AUTOSTART=0`, `FRAGHUB_PLATFORM=wsl` e `MIN_RAM_GB` ajustado. A barra de progresso mostra as linhas `==> ...` do `install.sh`. Se cair, rodar o mesmo comando retoma de onde parou, porque o estado em `state.sh` já é idempotente.
6. **Túneis.** Instala o `cloudflared` como serviço com o token e o ingress fechado. Instala e sobe o `wg-quick@fraghub` com o `relay.conf`, ou o Tailscale.
7. **Integração com o Windows.** Cria a tarefa de keepalive (seção 10), os atalhos "Ligar mix", "Desligar mix" e "Portal" e apaga o `answers.env`.
8. **Verificação final.** `curl https://mix.<dominio>/api/health`, consulta A2S ao servidor de CS2 pelo endereço do relay (ligando o CS2 por 2 min só para o teste) e checagem de que `https://mix.<dominio>:8080` e caminhos não mapeados dão 404.
9. **Tela final:**
   ```
   Portal:   https://mix.<dominio>
   Jogar:    connect <relay-ip>:27015; password <sv_password>
   Ligar o mix:   atalho "Ligar mix" (ou: FragHub.ps1 -Start)
   Desligar:      atalho "Desligar mix"
   ```

"Ligar mix" roda `wsl -d FragHub -u root systemctl start fraghub-cs2`. "Desligar" roda `stop`. Os dois mostram uma notificação quando terminam.

---

## 5. Como os jogadores se conectam

### Comandos (console do CS2)

| Rota | Comando |
|---|---|
| Relay | `connect 203.0.113.10:27015; password <senha>`. Também deve aceitar um hostname como `jogo.<dominio>` (registro DNS A **sem** proxy do Cloudflare, porque o proxy não passa UDP). Confirmar no teste que o `connect` do CS2 resolve nome. |
| Tailscale | Instalar o Tailscale, aceitar o convite do nó compartilhado e rodar `connect 100.x.y.z:27015; password <senha>` |
| playit (experimento) | `connect <nome>.gl.ply.gg:<porta>` |
| O próprio amigo | Modo espelhado: `connect 127.0.0.1:27015`. Modo NAT: pela rota do relay. |
| Mesma rede de casa | Modo espelhado com regra de entrada no Hyper-V para 27015/udp: `connect 192.168.x.y:27015` |

O portal (`https://mix.<dominio>`) mostra o comando pronto, com botão de copiar, na página da partida ou da fila. Isso é uma melhoria pequena no `fraghub-web`, que lê o endereço público de uma configuração.

### Latência esperada

Valores estimados, a medir na fase de teste:

- **Relay em SP:** RTT do jogador até SP + RTT de SP até a casa do amigo. Para jogadores e anfitrião no Sudeste ou Sul, o adicional estimado é de 5 a 20 ms em relação a uma conexão direta. É aceitável para mix.
- **Tailscale direto (P2P):** praticamente igual a uma conexão direta. Se o NAT de algum dos lados impedir o P2P, o tráfego passa por um relay DERP e o ping pode subir bastante. É preciso confirmar se existe DERP no Brasil, porque não achei fonte.
- **playit grátis:** imprevisível. A própria playit diz que a rota anycast pode mandar um jogador da América do Norte por Singapura.
- **Upload da casa do amigo:** cada jogador consome algo como 30 a 100 kbit/s de upload num servidor de 64 tick (estimativa). Com 10 jogadores, menos de 1 Mbit/s. O gargalo real é o **bufferbloat** quando alguém na casa faz upload pesado.

### Lista de servidores da Steam

- **O servidor não deve aparecer na aba "Internet", e isso é o desejado num mix privado.** Para listar publicamente, a Steam exige GSLT (token de servidor, gerado em steamcommunity.com/dev/managegameservers para o app 730). Além disso, o servidor se registra com o IP que a Steam enxerga na saída, que é o IP da casa e é inalcançável. O resultado seria um servidor listado que ninguém consegue entrar.
- **Recomendação:** `sv_password` sempre ligado e GSLT opcional. Confirmar no spike se o CS2 aceita conexões de fora sem GSLT; se não aceitar, a GSLT vira obrigatória. Não forçar listagem pública.
- **Favoritos:** o jogador pode adicionar `<relay-ip>:27015` em Favoritos. As consultas A2S passam pelo relay porque são UDP 27015, então aparecem nome, mapa e ping.
- **Aba LAN:** funciona só para quem está na mesma rede de casa, no modo espelhado.

---

## 6. Peso na máquina

Valores estimados. A fase de teste mede com `free -m` e `top` dentro do WSL e com o Gerenciador de Tarefas (processo `vmmem` ou `vmmemWSL`).

| Estado | RAM | CPU |
|---|---|---|
| Mix desligado (MariaDB, API, Nginx, cloudflared, WireGuard e VM do WSL) | cerca de 0,7 a 1 GB | quase 0 (picos curtos do timer de update) |
| Mix ligado, 10 jogadores, 64 tick | mais 1,5 a 3 GB (total de cerca de 2,5 a 4 GB) | 1 a 2 núcleos |
| Update do CS2 (SteamCMD) | mais 0,5 a 1 GB | 1 núcleo + disco + banda |

Regras para não pesar:

- **CS2 desligado por padrão.** É a nova flag `FRAGHUB_CS2_AUTOSTART=0` no `game-services.sh`: sem `systemctl enable fraghub-cs2`. O jogo só sobe pelo atalho.
- **`.wslconfig` como teto.** `memory` e `processors` não reservam recursos, só limitam. O instalador calcula `memory` como `min(6 GB, RAM total − 6 GB)` e se recusa a instalar com menos de 12 GB de RAM total. O motivo: o amigo provavelmente **joga CS2 no mesmo PC** (o cliente do CS2 usa de 4 a 8 GB). Isso é uma pergunta em aberto.
- **`autoMemoryReclaim=gradual`** devolve ao Windows o cache que o Linux não usa.
- **`fraghub-cs2-monitor.timer`:** hoje roda a cada 2 min. No WSL, subir para 30 a 60 min (`FRAGHUB_CS2_MONITOR_INTERVAL`) e **garantir que o monitor não ligue o CS2** quando ele estiver parado de propósito. É preciso ler o `cs2-update-monitor.sh` com esse cuidado: hoje ele faz update e reinstala plugins.
- **"Modo zero":** o atalho "Desligar tudo" roda `wsl --terminate FragHub`, que derruba portal e banco também. Serve para quando o amigo quer o PC inteiro para outra coisa.
- **Disco:** o CS2 dedicado ocupa algo como 35 a 60 GB dentro do VHDX. Com `sparseVhd=true` o arquivo não fica inflado depois de updates, mas encolher de verdade exige `wsl --manage FragHub --set-sparse` ou compactação manual. Documentar isso.

---

## 7. Segurança

### 7.1 Painel sysadmin: não pode vazar pelo túnel

O painel (`services/fraghub-sysadmin`) não tem autenticação e se apoia no allow-list do Nginx (`sysadmin-setup.sh`):

```nginx
allow 10.0.0.0/8; allow 172.16.0.0/12; allow 192.168.0.0/16; allow 127.0.0.1; deny all;
```

Esse allow-list **não protege** num cenário com túnel:

- O `cloudflared` roda na mesma máquina e conecta na origem por `localhost`. **Toda requisição vinda da internet chega ao Nginx com IP de origem `127.0.0.1`**, que está liberado.
- No modo NAT, conexões do Windows para o WSL chegam do gateway da vNIC, dentro de `172.16.0.0/12`, que também está liberado.

Regras do desenho:

1. **O instalador Windows não roda `sysadmin-setup.sh`.** Hoje o `install.sh` também não roda, mas é preciso deixar explícito que é proibido no modo WSL: o script aborta se `FRAGHUB_PLATFORM=wsl` e o painel não estiver em modo só-loopback.
2. **Ingress do `cloudflared` com lista fechada:** uma única regra `hostname: mix.<dominio> → service: http://localhost:80` e a regra final `service: http_status:404`. Nunca apontar para `:8080`, `:8081`, `:3001` ou `:3306`, e nunca usar curinga.
3. **O vhost do portal não pode servir o sysadmin.** Hoje o `:80 default_server` é só o portal mais `/api`. Adicionar um teste que garante que `/sysadmin` e outras rotas fora do portal não fazem proxy para `:8081`.
4. **Se um dia o painel for necessário no PC do amigo:** subir o Node só em `127.0.0.1:8081`, sem o vhost `:8080`, e acessar pelo Windows via `localhost` (espelhado ou `localhostForwarding`). Para acesso remoto, só por Cloudflare Access com login, num hostname separado. Isso fica fora do escopo da v1.
5. **Verificação automática no fim da instalação e no `-Status`:** `curl -s -o /dev/null -w '%{http_code}' https://mix.<dominio>:8080/` e um hostname aleatório no túnel devem dar 404 ou falha. Se não derem, o instalador para e avisa.

### 7.2 Outros pontos

- **MariaDB** escuta só em `127.0.0.1`. Confirmar no `database-baseline.sh` e adicionar a checagem na verificação final.
- **RCON (TCP 27015)** nunca passa pelo relay, que repassa só UDP 27015 e 27020. A senha do RCON é gerada automaticamente.
- **`sv_password`** é gerada e mostrada no portal só para jogadores logados.
- **Segredos no Windows:** `answers.env` com ACL restrita, apagado depois do uso. O token do túnel fica só dentro do WSL, no serviço `cloudflared`. O `input.env` dentro do WSL já tem permissão 600.
- **Relay:** abre só UDP 51820 (WireGuard) e UDP 27015 e 27020. SSH só por chave. Quem administra o relay é o Guilherme, então documentar quem tem a chave.
- **Script de instalação:** baixado de uma tag fixa com hash conferido. Nada de `irm ... | iex` apontando para `main`.
- **Login do portal:** continua com JWT, rate limit e senha forte do admin (regras atuais do `input.sh`). Opcional: Cloudflare Access na frente de `/admin`.

---

## 8. Atualização e desinstalação

### Atualização (`FragHub.ps1 -Update`)

1. Exporta o banco: `mysqldump` para `C:\ProgramData\FragHub\backups\` via `/mnt/c`. É uma cópia fora do VHDX, para o caso de a distro corromper.
2. Dentro do WSL: `git fetch --tags && git checkout <nova-tag>` e depois `bash scripts/upgrade.sh`, que já faz backup e rollback.
3. Atualiza o `cloudflared` e o próprio `FragHub.ps1`.
4. Roda a verificação da seção 4, passo 8.

Atualizações do jogo CS2 continuam com o `fraghub-cs2-monitor.timer`, que já existe, com o intervalo maior.

### Desinstalação (`FragHub.ps1 -Uninstall`)

1. Confirma em texto claro: "Isto apaga o banco do FragHub (ranking, partidas). Um backup será salvo em ...". Exige digitar `APAGAR`.
2. Exporta o backup final do banco.
3. Para os serviços e remove a tarefa `\FragHub\Keepalive` e os atalhos.
4. Opcional: apaga o túnel no Cloudflare (`cloudflared tunnel delete`) e o peer no relay.
5. `wsl --unregister FragHub` remove a distro inteira. **Não mexe em outras distros.**
6. Restaura o `.wslconfig` a partir de `wslconfig.backup`, ou remove só as chaves que o FragHub adicionou.
7. **Não desativa o recurso WSL do Windows**, porque o amigo pode usar para outra coisa. Mostra o comando caso ele queira desativar.

O `teardown.sh` atual não é necessário aqui, porque o `--unregister` já remove tudo. Ele continua valendo para o caminho Linux.

---

## 9. Fases e trabalho

| Fase | Entrega | Dias |
|---|---|---|
| **F0: Spike manual** | No PC do Guilherme, numa distro separada: WSL + `install.sh` + CS2. Medir RAM e CPU. Testar playit (só para registrar o resultado), relay e Tailscale com um jogador de fora. Responder as dúvidas marcadas "confirmar" neste documento. | 1 a 1,5 |
| **F1: Ajustes no `install.sh`** | Flags `FRAGHUB_PLATFORM=wsl` (pula UFW e Certbot, precheck de disco ou RAM tolerante), `FRAGHUB_ENABLE_CSGO=0`, `FRAGHUB_CS2_AUTOSTART=0`, URLs públicas no `api-setup.sh`, intervalo do monitor e garantia de não religar o CS2. Testes Bash nos testes existentes. ADR emendando a constituição: "Windows suportado via WSL2; nativo segue fora". | 1,5 a 2 |
| **F2: `FragHub.ps1` (instalação)** | Checagens, perguntas, WSL com retomada após reboot, distro dedicada, merge do `.wslconfig` e execução do `install.sh --config`. | 2 |
| **F3: Túneis** | `cloudflared` como serviço com ingress fechado. Relay: script de provisionamento do lado do relay + geração do `relay.conf` (`scripts/relay/`). Tailscale como alternativa. | 1,5 |
| **F4: Operação** | Keepalive, atalhos Ligar e Desligar, `-Status`, `-Update`, `-Uninstall`, comando de `connect` no portal. | 1,5 |
| **F5: Testes e docs** | Plano da seção 10 + `docs/windows.md` para o usuário final. | 1 a 1,5 |
| **Total** | | **8,5 a 10** |

---

## 10. Plano de teste

### 10.1 No PC Windows do Guilherme (já tem WSL2)

O PC do Guilherme já tem WSL2 em uso, então o teste não pode estragar o ambiente dele:

- Usar **distro dedicada** "FragHub-test". Nunca a Ubuntu dele.
- **Fazer backup do `.wslconfig` antes.** Ele é global, e limitar a memória para 6 GB afeta as outras distros dele. Considerar rodar o teste com um teto um pouco maior que o atual dele, para não reproduzir a queda por falta de memória.
- Rodar `wsl --shutdown` só com aviso, porque derruba tudo o que ele tem rodando.

Casos:

1. **Instalação do zero** com o `FragHub.ps1` (o reboot pode ser simulado se o WSL já estiver ativo).
2. **Idempotência:** rodar de novo e matar o processo no meio. Rodar de novo deve retomar.
3. **Reboot e logon:** depois de reiniciar, o portal volta sozinho sem nenhum terminal aberto (testa o keepalive e o `instanceIdleTimeout=-1`).
4. **Fechar todas as janelas do WSL e esperar 2 min:** o portal continua no ar.
5. **Ligar e desligar o mix pelos atalhos.** Com o mix desligado, conferir que o timer não religa o CS2.
6. **Jogador externo:** notebook no 4G do celular, ou um amigo em outra cidade. Testar `connect` pelo relay e pelo Tailscale e medir o ping (`net_graph`, ou o ping na tabela de placar) em comparação com o ping direto até SP (`ping` até o relay).
7. **Carga:** `bot_quota 10` com um mapa de mix por 30 min, medindo RAM e CPU do `vmmem` e o tick (`sv_showfps` ou equivalente no CS2).
8. **Jogar no mesmo PC:** o Guilherme roda o cliente do CS2 e o servidor ao mesmo tempo e observa travadas. Repetir com algo enchendo a VRAM, porque VRAM cheia deixou tudo lento no fim de semana dele.
9. **Segurança:** os 404 da seção 7.1. Um `nmap -sU -p 27015,27020` e um `nmap -p 27015` (TCP) no relay: o RCON não pode responder. O MariaDB não pode estar acessível fora do loopback.
10. **Update** de uma tag para outra, com restauração do backup.
11. **Uninstall:** a distro some, o `.wslconfig` volta ao original, a tarefa e os atalhos somem e a Ubuntu dele continua intacta.

### 10.2 Matriz mínima

- Windows 11 23H2 ou mais novo, modo espelhado (PC do Guilherme).
- Windows 11 em modo NAT (forçar `networkingMode=nat`).
- Windows 10 22H2, se o amigo usar Windows 10: precisa de VM com virtualização aninhada ou de outro PC. O Windows Sandbox não roda WSL.
- Por último, a máquina do amigo, com o Guilherme acompanhando em chamada.

---

## 11. Riscos

| # | Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|---|
| 1 | **Processo morre quando a sessão fecha.** Lição do fim de semana: o que foi lançado pelo SSH morreu junto com a sessão. Do mesmo jeito, o WSL desliga a distro quando nenhum cliente está conectado | Alta | Portal e jogo caem | Serviços via systemd dentro da distro + `instanceIdleTimeout=-1` + tarefa agendada **ao logon com `/IT`** (interativa) rodando `wsl -d FragHub --exec sleep infinity`. Não depender de SSH nem de terminal aberto |
| 2 | **Tudo depende do usuário estar logado.** A tarefa com `/IT` só roda com sessão interativa, e o WSL é por usuário | Alta | Servidor fora do ar com o PC na tela de login | Aceitar e documentar: o servidor fica no ar enquanto o amigo estiver logado. Rodar "sem logon" fica fora da v1 |
| 3 | **Falta de memória.** Lição: o WSL padrão (8 GB) caiu por falta de memória. O padrão é 50% da RAM e não protege o resto do PC | Média | WSL ou PC travam no meio do mix | `memory` calculado, `swap=2GB`, `autoMemoryReclaim`, CS:GO fora, CS2 desligado fora do mix e teste de carga com bots. O precheck passa a medir a RAM do Windows, não só a do Linux |
| 4 | **VRAM cheia deixa tudo lento.** Lição do Guilherme | Média | Travadas no cliente do CS2 do anfitrião | O servidor não usa GPU (`gpuSupport=false`, `guiApplications=false`). Avisar no `docs/windows.md` para não deixar outro app pesado de GPU aberto durante o mix |
| 5 | **Unidade do Google Drive (`G:`) invisível.** Lição: o `G:` não aparece na tarefa agendada sem montar com drvfs | Média | Backup "some" | Não usar unidade de rede ou nuvem para nada essencial. Backups vão para `C:\ProgramData\FragHub\backups`. Se o amigo quiser o Drive, montar explicitamente (`mount -t drvfs G: /mnt/g` ou entrada no `/etc/fstab`) e testar dentro da tarefa |
| 6 | **playit não funciona com CS2** (listado como não suportado) | Alta | Rota grátis sem instalar nada não existe | Relay próprio como padrão. playit só como experimento registrado no F0 |
| 7 | **Limite de usuários do Tailscale** (6 no plano pessoal) | Média | Jogadores não entram | Compartilhar o nó (confirmar regras) ou usar o relay |
| 8 | **Virtualização desligada na BIOS** ou Windows Home antigo | Média | WSL não instala | Checagem logo no passo 1, com instruções |
| 9 | **Modo espelhado falha** (GPO de IPv6, VPN corporativa, bugs abertos) | Baixa a média | O amigo não joga por `127.0.0.1` | Validar depois do boot e voltar para NAT. O amigo entra pelo relay |
| 10 | **Vazamento do sysadmin** pelo túnel (allow-list aceita `127.0.0.1`) | Baixa (se seguir a seção 7) | Alto: controle total sem senha | Não instalar o painel no WSL, ingress fechado e teste automático de 404 |
| 11 | **Relay depende do Guilherme** (VM dele ou VPS dele) | Média | Se o relay cair, o mix para | Documentar o dono. Script de relay reproduzível em qualquer VPS. Tailscale como plano B |
| 12 | **Conta Cloudflare e domínio** (de quem é a zona?) | Média | Bloqueia o portal | Decidir antes do F3 (pergunta em aberto) |
| 13 | **GSLT obrigatória** para aceitar conexões de fora (não confirmado) | Média | Jogadores não entram | Testar no F0. Se for obrigatória, vira pergunta do instalador |
| 14 | **Upload ou bufferbloat** da internet do amigo | Média | Lag para todos | Medir no teste. Recomendar QoS no roteador se houver |
| 15 | **Updates do Windows reiniciam o PC** em dia de mix | Média | Queda no meio do mix | Documentar "Horário ativo" do Windows Update. O keepalive volta sozinho depois do logon |
| 16 | **Escopo contraria a constituição** ("sem Windows") | Certa | Desalinhamento do projeto | ADR no F1 emendando para "Windows via WSL2; nativo fora" |

---

## 12. Perguntas em aberto

1. **Casa ou VPS?** O amigo aceita pagar R$ 50 a 100 por mês numa VPS em SP? Se sim, ela resolve em cerca de 1 dia e dispensa este instalador.
2. **Qual é o PC do amigo?** Windows 10 ou 11 (e o build, para o modo espelhado)? Quanta RAM e qual CPU? Ele joga no mesmo PC em que hospeda?
3. **Quantos jogadores e de onde?** Se todos estão no Sudeste ou Sul, o relay em SP basta.
4. **Relay:** pode usar a VM da OCI do Guilherme (qual região?) ou deve ser uma VPS separada, de quem? Quem paga e administra?
5. **Domínio do portal:** subdomínio de uma zona do Guilherme no Cloudflare ou domínio próprio do amigo? De quem é a conta do túnel?
6. **Os jogadores aceitam instalar um cliente** (Tailscale ou ZeroTier), se isso eliminar o relay?
7. **O portal precisa ficar no ar 24/7** ou só durante o mix (tudo desligado fora do mix)?
8. **Login Steam e Google** são necessários no portal do mix, ou basta e-mail e senha?
9. **CS:GO:** fora de vez no modo Windows? Proposta: sim.
10. **GSLT:** o amigo cria uma (é grátis)? Depende do resultado do F0.

---

## Fontes consultadas (30/11/2026)

- Microsoft Learn, configuração do WSL (`.wslconfig`, `wsl.conf`, `instanceIdleTimeout`, `networkingMode`, `memory`): https://learn.microsoft.com/en-us/windows/wsl/wsl-config
- Microsoft Learn, rede no WSL (modo espelhado, firewall do Hyper-V): https://learn.microsoft.com/en-us/windows/wsl/networking
- WSL issue #11090 (GPO de IPv6 x modo espelhado): https://github.com/microsoft/WSL/issues/11090
- playit.gg, jogos não suportados (CS2): https://playit.gg/support/playit-unsupported/
- playit.gg, como reduzir ping (Global Anycast, túnel regional só no Premium, região SA): https://playit.gg/support/how-to-lower-ping/
- playit.gg, Premium: https://playit.gg/support/playit-premium/ e preços: https://playit.gg/pricing
- Cloudflare, Quick Tunnels (sem conta, URL aleatória, sem garantia, 200 requisições simultâneas): https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/
- Tailscale, preços v4 (plano pessoal até 6 usuários): https://tailscale.com/blog/pricing-v4 e FAQ: https://tailscale.com/docs/reference/faq/pricing

Não confirmado em fonte, marcado "confirmar" no texto: localhost forwarding de UDP no modo NAT, DERP do Tailscale no Brasil, flag `--name` no `wsl --install`, CS2 aceitar conexão de fora sem GSLT, `connect` do CS2 com hostname e limite atual do ZeroTier grátis.

# Tela de loadout das skins - Especificacao da Feature

## Summary
A página `/skins` do portal (só no build com `VITE_ENABLE_SKINS=1`) mostra o loadout do jogador
por lado, TR ou CT, em vez de abas com selects. Um seletor lateral troca a skin de cada slot. Grava
pela API que já existe (`PATCH /api/skins/loadout`), sem migração.

## Requisitos

### LOADOUT-REQ-001 - Visão por lado
Alternância TR/CT no topo (radio). O lado ativo tinge a tela: TR no dourado do portal, CT no azul
secundário. A coluna da esquerda mostra o agente do lado em destaque e os slots de luvas, faca e
música MVP. À direita ficam as armas que aquele lado compra, em quatro grupos: pistola inicial,
pistolas e Zeus, SMGs e pesadas, rifles (`WEAPON_GROUPS` em `fraghub-web/src/pages/skins/loadout.ts`).

### LOADOUT-REQ-002 - Slot
Cada slot mostra a imagem da skin gravada para o lado (`wp_player_skins`) ou, sem skin, a imagem da
arma padrão do catálogo (paint 0) esmaecida, com o texto "Padrão". A faca junta o modelo de
`wp_player_knife` com a skin do defindex daquele modelo.

### LOADOUT-REQ-003 - Seletor
Clicar no slot abre um `<dialog>` lateral (foco preso, Esc fecha) com busca, filtro de modelo (faca
e luvas) e a grade de opções com imagem. Ajustes do WeaponPaints que a API aceita: desgaste (float),
seed, nametag e StatTrak (nametag e StatTrak só em armas e facas). O catálogo do WeaponPaints não traz
raridade, então a tela não mostra raridade.

### LOADOUT-REQ-004 - Dois lados
O seletor tem "Salvar também no lado X", que manda `team: 'both'` (a API grava nos dois lados).
Agente é por lado (o catálogo separa agentes de TR e CT), então o seletor de agente não oferece essa
opção.

### LOADOUT-REQ-005 - Estados
Carregando: esqueleto da grade. Erro: skins desligadas, Steam não vinculada (com link para o
perfil) ou falha genérica. Catálogo vazio: aviso para o admin conferir o WeaponPaints. Depois de
salvar, uma mensagem (`role="status"`) lembra de digitar `!wp` no chat do jogo.

### LOADOUT-REQ-006 - Stickers e chaveiro
Só armas (faca e luvas não têm; a API responde 400 `stickers_only_on_weapons`). No seletor da arma,
a seção "Stickers e chaveiro" tem 5 slots de sticker e 1 de chaveiro. Cada slot abre uma busca no
catálogo (`stickers_en.json`, `keychains_en.json`, com imagem). O sticker tem desgaste (0 = novo) e
botão de remover. A posição é a padrão do slot no jogo (sem editor de x/y). O card da arma mostra
miniaturas dos stickers e do chaveiro aplicados.

API: `stickers: [{ slot: 0-4, id, wear? }]` (até 5, slot sem repetir) e `keychain: { id } | null`.
O id precisa existir no catálogo (400 `unknown_sticker`/`unknown_keychain`). Campo ausente mantém o
que está gravado; `[]` e `null` tiram. Vale com `team: 'both'`. O `GET /loadout` devolve cada linha
de `wp_player_skins` com `stickers` e `keychain` já lidos.

Formato gravado, o que o WeaponPaints build-484 lê em `WeaponSynchronization.cs`:
- `weapon_sticker_N`: `id;schema;x;y;wear;scale;rotation`. Gravamos `id;0;0;0;wear;0;0`; slot vazio é
  `0;0;0;0;0;0;0`. Com x=y=0 o plugin não mexe no schema e o jogo usa a posição padrão do slot.
  O plugin numera o slot pela posição entre as colunas que conseguiu ler, então as 5 colunas são
  sempre gravadas válidas.
- `weapon_keychain`: `id;x;y;z;seed`. Gravamos `id;0;0;0;0`; vazio é `0;0;0;0;0`.

## Fora do escopo
- Remover uma skin (voltar ao padrão é escolher a opção "Padrão"). A API não apaga a linha da faca.
- Posição livre (x/y), escala e rotação de sticker; seed e offset do chaveiro; pins.
- Copiar o loadout inteiro de um lado para o outro.

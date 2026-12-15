# Tela de loadout das skins - Especificacao da Feature

## Summary
A página `/skins` do portal (só no build com `VITE_ENABLE_SKINS=1`) mostra o loadout do jogador
por lado, TR ou CT, em vez de abas com selects. Um seletor lateral troca a skin de cada slot. Grava
pela API que já existe (`PATCH /api/skins/loadout`): nenhum campo novo e nenhuma migração.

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

## Fora do escopo
- Remover uma skin (voltar ao padrão é escolher a opção "Padrão"). A API não apaga a linha da faca.
- Stickers, chaveiros e pins.
- Copiar o loadout inteiro de um lado para o outro.

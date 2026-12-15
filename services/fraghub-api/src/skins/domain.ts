import { z } from 'zod';

/** WeaponPaints usa `weapon_team`: 2 = T, 3 = CT (alinhado ao site PHP legacy). */
export const weaponTeamSchema = z.union([z.literal(2), z.literal(3)]);

export type WeaponTeam = z.infer<typeof weaponTeamSchema>;

export const skinsItemTypeSchema = z.enum(['weapon', 'knifes', 'gloves', 'agents', 'mvp']);

export type SkinsItemType = z.infer<typeof skinsItemTypeSchema>;

/** Normaliza nametag igual ao comportamento esperado pelo legacy quando vem `'false'` (string ou boolean). */
export const skinsNametagSchema = z
  .union([z.string().max(128), z.boolean()])
  .optional()
  .transform((v): string | null => {
    if (v === false || v === 'false') {
      return null;
    }
    if (typeof v === 'boolean') {
      return v ? String(v) : null;
    }
    return v ?? null;
  });

/** Modelo de agente como vem no catálogo (`tm_professional/tm_professional_varf5`). */
export const agentModelSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9_]+\/[a-z0-9_]+$/i);

/** Id de sticker/chaveiro do catálogo do WeaponPaints (`stickers_en.json`, `keychains_en.json`). */
const addonIdSchema = z.coerce.number().int().min(1).max(10_000_000);

/** Sticker num dos 5 slots da arma, na posição padrão do jogo; `wear` 0 = novo, 1 = raspado. */
export const stickerInputSchema = z.object({
  slot: z.number().int().min(0).max(4),
  id: addonIdSchema,
  wear: z.number().min(0).max(1).optional(),
});

export type StickerInput = z.infer<typeof stickerInputSchema>;

/**
 * Payload JSON nativo FragHub para atualização de loadout WeaponPaints.
 * Semântica espelha `servermix-cs2/website/htdocs/pages/update.php`:
 * `type`:
 * - `weapon` — linha base de `wp_player_skins`; se o defindex for de faca no catálogo (`weapon_knife_*`, `weapon_bayonet`), grava também o modelo em `wp_player_knife`.
 * - `knifes` — persiste nome da faca em `wp_player_knife`, depois faz upsert na skin da linha atual.
 * - `gloves` — `wp_player_gloves` + entrada placeholder em `wp_player_skins` com stickers default.
 * - `agents` — `wp_player_agents`; `index` é o modelo do agente; `index: 'default'` remove o lado.
 * - `mvp` — música em `wp_player_music`.
 *
 * Todos os campos têm limite: as colunas `wp_*` são VARCHAR(64/128) e INT, e o corpo vem do navegador.
 */
export const skinsLoadoutPatchSchema = z.object({
  /** Ausente comporta‑se como `weapon`. */
  type: skinsItemTypeSchema.optional(),
  /** `'both'` grava nos dois lados (2 e 3) de uma vez; agentes são sempre por lado. */
  team: z.union([weaponTeamSchema, z.literal('both')]),
  index: z.union([
    z.literal('default'),
    z.coerce.number().int().min(0).max(65535),
    agentModelSchema,
  ]),
  /** Paint id; nas luvas, `'ct'`/`'t'` apaga o lado. */
  paint: z.union([z.coerce.number().int().min(0).max(100000), z.enum(['ct', 't'])]).optional(),
  wear: z.coerce.number().min(0).max(1).optional(),
  seed: z.coerce.number().int().min(0).max(1000).optional(),
  nametag: skinsNametagSchema,
  stattrak: z.coerce.number().int().min(0).max(1).optional(),
  /** Só armas. Ausente mantém os stickers gravados; `[]` tira todos. */
  stickers: z
    .array(stickerInputSchema)
    .max(5)
    .refine((a) => new Set(a.map((x) => x.slot)).size === a.length, 'slot repetido')
    .optional(),
  /** Só armas. Ausente mantém o chaveiro gravado; `null` tira. */
  keychain: z.object({ id: addonIdSchema }).nullable().optional(),
  /** Nome técnico da faca (`weapon_knife_karambit`) quando `type` é `knifes`. */
  knifeName: z
    .string()
    .max(64)
    .regex(/^weapon_[a-z0-9_]+$/)
    .optional(),
});

export type SkinsLoadoutPatchBody = z.infer<typeof skinsLoadoutPatchSchema>;

export type SkinsStickerTuple = readonly [string, string, string, string, string];

export const DEFAULT_STICKER_SLOT = '0;0;0;0;0;0;0';

export const DEFAULT_KEYCHAIN_SLOT = '0;0;0;0;0';

export function defaultStickerTuple(): SkinsStickerTuple {
  const d = DEFAULT_STICKER_SLOT;
  return [d, d, d, d, d] as const;
}

/*
 * Formato lido pelo WeaponPaints build-484 (WeaponSynchronization.cs):
 * sticker `id;schema;x;y;wear;scale;rotation`, chaveiro `id;x;y;z;seed`. Com x=y=0 o plugin não
 * mexe no schema e o jogo usa a posição padrão do slot; scale 0 e rotation 0 como o site de
 * referência (LielXD) grava. Os 5 campos precisam ser válidos: o plugin numera o slot pela posição
 * na lista dos que conseguiu ler.
 */
const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** Colunas `weapon_sticker_0..4` para os stickers pedidos; slot sem sticker fica no padrão. */
export function stickerColumns(stickers: readonly StickerInput[]): Record<string, string> {
  const cols: Record<string, string> = {};
  defaultStickerTuple().forEach((d, slot) => (cols[`weapon_sticker_${slot}`] = d));
  for (const s of stickers) {
    cols[`weapon_sticker_${s.slot}`] = `${s.id};0;0;0;${num(s.wear ?? 0)};0;0`;
  }
  return cols;
}

export const keychainColumn = (k: { id: number } | null): string =>
  k ? `${k.id};0;0;0;0` : DEFAULT_KEYCHAIN_SLOT;

/** Stickers gravados na linha (id 0 = slot vazio). */
export function parseStickers(row: Record<string, unknown>): StickerInput[] {
  const out: StickerInput[] = [];
  for (let slot = 0; slot <= 4; slot++) {
    const p = String(row[`weapon_sticker_${slot}`] ?? '').split(';');
    const id = Number(p[0]);
    if (p.length === 7 && Number.isInteger(id) && id > 0) {
      out.push({ slot, id, wear: Number(p[4]) || 0 });
    }
  }
  return out;
}

export function parseKeychain(value: unknown): { id: number } | null {
  const p = String(value ?? '').split(';');
  const id = Number(p[0]);
  return p.length === 5 && Number.isInteger(id) && id > 0 ? { id } : null;
}

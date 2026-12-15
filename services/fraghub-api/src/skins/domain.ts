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

/** Slot de sticker (`id;schema;x;y;wear;scale;rotation`) ou chaveiro, como o WeaponPaints grava. */
const slotSchema = z
  .string()
  .max(128)
  .regex(/^[0-9.;-]+$/);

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
  stickers: z.array(slotSchema).length(5).optional(),
  keychains: z.array(slotSchema).min(1).max(5).optional(),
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

export function resolveStickers(rows?: readonly string[]): SkinsStickerTuple {
  const fallback = defaultStickerTuple();
  if (!rows || rows.length < 5) {
    return fallback;
  }
  return [rows[0]!, rows[1]!, rows[2]!, rows[3]!, rows[4]!];
}

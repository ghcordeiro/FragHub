import { describe, expect, it } from 'vitest';
import {
  keychainColumn,
  parseKeychain,
  parseStickers,
  skinsLoadoutPatchSchema,
  stickerColumns,
} from './domain';

describe('skins domain', () => {
  it('stickerColumns grava id;schema;x;y;wear;scale;rotation por slot', () => {
    expect(
      stickerColumns([
        { slot: 3, id: 4521, wear: 0.25 },
        { slot: 0, id: 7 },
      ]),
    ).toEqual({
      weapon_sticker_0: '7;0;0;0;0;0;0',
      weapon_sticker_1: '0;0;0;0;0;0;0',
      weapon_sticker_2: '0;0;0;0;0;0;0',
      weapon_sticker_3: '4521;0;0;0;0.25;0;0',
      weapon_sticker_4: '0;0;0;0;0;0;0',
    });
  });

  it('wear minúsculo não vira notação científica', () => {
    expect(stickerColumns([{ slot: 1, id: 2, wear: 0.0000001 }]).weapon_sticker_1).toBe(
      '2;0;0;0;0;0;0',
    );
  });

  it('keychainColumn grava id;x;y;z;seed', () => {
    expect(keychainColumn({ id: 12 })).toBe('12;0;0;0;0');
    expect(keychainColumn(null)).toBe('0;0;0;0;0');
  });

  it('parse lê o que o grava e ignora slot vazio ou fora do formato', () => {
    const row = { ...stickerColumns([{ slot: 3, id: 4521, wear: 0.5 }]), weapon_sticker_1: 'x;y' };
    expect(parseStickers(row)).toEqual([{ slot: 3, id: 4521, wear: 0.5 }]);
    expect(parseKeychain('12;0;0;0;0')).toEqual({ id: 12 });
    expect(parseKeychain('0;0;0;0;0')).toBeNull();
    expect(parseKeychain(undefined)).toBeNull();
  });

  it('schema recusa slot fora de 0..4, slot repetido, mais de 5 e wear fora de 0..1', () => {
    const base = { team: 2, index: 7, paint: 44 };
    for (const stickers of [
      [{ slot: 5, id: 1 }],
      [
        { slot: 1, id: 1 },
        { slot: 1, id: 2 },
      ],
      Array.from({ length: 6 }, (_, i) => ({ slot: i % 5, id: 1 })),
      [{ slot: 0, id: 1, wear: 2 }],
      [{ slot: 0, id: 0 }],
    ]) {
      expect(skinsLoadoutPatchSchema.safeParse({ ...base, stickers }).success).toBe(false);
    }
    expect(skinsLoadoutPatchSchema.safeParse({ ...base, keychain: { id: -1 } }).success).toBe(
      false,
    );
    expect(
      skinsLoadoutPatchSchema.safeParse({ ...base, stickers: [], keychain: null }).success,
    ).toBe(true);
  });

  it('skinsLoadoutPatchSchema normalizes nametag false', () => {
    const r = skinsLoadoutPatchSchema.parse({
      team: 2,
      index: 7,
      paint: 1425,
      nametag: 'false',
      wear: 0.001,
      seed: 123,
      stattrak: 0,
    });
    expect(r.nametag).toBe(null);
    expect(r.type).toBeUndefined();
  });
});

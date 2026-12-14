import { describe, expect, it } from 'vitest';
import { defaultStickerTuple, resolveStickers, skinsLoadoutPatchSchema } from './domain';

describe('skins domain', () => {
  it('resolveStickers pads to 5 slots', () => {
    expect(resolveStickers(['a', 'b'])).toEqual(defaultStickerTuple());
    expect(resolveStickers(['1', '2', '3', '4', '5'])).toEqual(['1', '2', '3', '4', '5']);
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

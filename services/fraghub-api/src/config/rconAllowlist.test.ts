import { describe, expect, it } from 'vitest';
import { validateRconCommand } from './rconAllowlist';

describe('validateRconCommand', () => {
  it.each(['status', 'mp_maxrounds 24', 'say gl hf', 'map de_mirage', 'exec matchzy.cfg'])(
    'allows %s',
    (cmd) => {
      expect(validateRconCommand(cmd)).toBe(true);
    },
  );

  it.each([
    'rcon_password hunter2',
    'sv_password x',
    'quit',
    'say hi; quit',
    'say hi && quit',
    'say hi | quit',
    'say `id`',
    'say $(id)',
    'say hi\nquit',
    'exec ../../etc/passwd',
    'map de_dust2 extra',
    'sv_gravity 100',
    '',
  ])('blocks %j', (cmd) => {
    expect(validateRconCommand(cmd)).toBe(false);
  });
});

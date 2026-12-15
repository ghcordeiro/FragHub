/**
 * Refaz o ELO de todos a partir das partidas gravadas (regra de eloService.computeMatchElo).
 * Uso na imagem da API: node dist/scripts/recalcularElo.js   (ou npm run elo:recalcular)
 * Reexecutável; não apaga nada. Rode sem partida ao vivo.
 */
import { db } from '../db';
import { recalculateAllElo } from '../services/eloService';
import { levelFromEloRating } from '../utils/elo';

async function main(): Promise<void> {
  const changes = await recalculateAllElo(db);
  const names = new Map(
    (
      await db('users')
        .whereIn(
          'id',
          changes.map((c) => c.userId),
        )
        .select('id', 'display_name')
    ).map((u: { id: number; display_name: string }) => [Number(u.id), u.display_name]),
  );
  console.log('jogador\tantes\tdepois\tnível');
  for (const c of changes.sort((a, b) => b.after - a.after)) {
    console.log(
      `${names.get(c.userId) ?? c.userId}\t${c.before}\t${c.after}\t${levelFromEloRating(c.after)}`,
    );
  }
  console.log(`${changes.length} jogadores recalculados`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => void db.destroy());

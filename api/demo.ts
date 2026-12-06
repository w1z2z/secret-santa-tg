import { mongo } from 'mongoose';
import { Games } from './games';

export async function seedDemo(db: mongo.Db) {
  const games = new Games(db);
  const names = ['Аня', 'Борис', 'Вера'];
  const date = new Date();
  const year =
    date.getUTCFullYear() + (date.getUTCMonth() === 11 && date.getUTCDate() > 25 ? 1 : 0);
  const actor = { id: 1, name: names[0] };
  const game = await games.create(actor, {
    request: '436dcf17-68a5-43d1-b156-dc0170cca748',
    name: 'Семейный обмен',
    date: year + '-12-25',
    budget: 1500,
    play: true,
    alias: actor.name,
  });
  if (game.phase === 'open') {
    for (const [index, name] of names.entries())
      await games.join(game.code, { id: index + 1, name }, name);
    await games.draw(game.code, actor);
  }
}

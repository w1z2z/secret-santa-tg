import { randomInt, randomUUID } from 'node:crypto';
import { mongo } from 'mongoose';

export class Problem extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
export interface Member {
  key: string;
  account: number | null;
  name: string;
  recipient: string | null;
  wants?: string[];
  avoids?: string[];
}
export interface Game {
  code: number;
  name: string;
  budget: number | null;
  date: string;
  owner: number | null;
  request: string;
  revision: number;
  phase: 'open' | 'drawn' | 'review';
  legacy: boolean;
  members: Member[];
}
export interface Actor {
  id: number;
  name: string;
}
export function label(value: unknown, max = 80) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new Problem(400, 'Проверьте длину и содержание названия или имени.');
  return value.trim();
}
export function collection(db: mongo.Db) {
  return db.collection<Game>('exchange_games');
}
export async function indexes(db: mongo.Db) {
  await collection(db).createIndex({ code: 1 }, { unique: true });
  await collection(db).createIndex({ owner: 1, request: 1 }, { unique: true });
  await collection(db).createIndex({ 'members.account': 1 });
}
export function shuffle<T>(values: T[]) {
  const shuffled = [...values];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
function wishes(value: unknown): string[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.length > 10 ||
    value.some((item) => typeof item !== 'string' || !item.trim() || item.trim().length > 160)
  )
    throw new Problem(400, 'В каждом списке может быть до 10 пожеланий по 160 символов.');
  return value.map((item: string) => item.trim());
}
function member(actor: Actor, name: string, input: Record<string, unknown>): Member {
  return {
    key: randomUUID(),
    account: actor.id,
    name,
    recipient: null,
    wants: wishes(input.wants),
    avoids: wishes(input.avoids),
  };
}
export function summary(game: Game, actor: Actor) {
  return {
    code: game.code,
    name: game.name,
    date: game.date,
    budget: game.budget,
    phase: game.phase,
    owner: game.owner === actor.id,
    joined: game.members.some((m) => m.account === actor.id),
    count: game.members.length,
    legacy: game.legacy,
  };
}
export function detail(game: Game, actor: Actor) {
  const view = summary(game, actor);
  if (!view.owner && !view.joined) throw new Problem(403, 'Эта игра доступна её участникам.');
  return {
    ...view,
    members: game.members.map((m) => ({
      name: m.name,
      joined: m.account !== null,
      self: m.account === actor.id,
    })),
    canDraw: view.owner && game.phase === 'open' && view.count >= 3,
  };
}
export function personal(game: Game, actor: Actor) {
  const mine = game.members.filter((m) => m.account === actor.id);
  if (mine.length !== 1) throw new Problem(403, 'Личный результат недоступен.');
  const recipient = game.members.find((m) => m.key === mine[0].recipient);
  return {
    name: recipient?.name ?? null,
    wants: recipient?.wants ?? [],
    avoids: recipient?.avoids ?? [],
  };
}
export class Games {
  constructor(private db: mongo.Db) {}
  async list(actor: Actor) {
    const games = await collection(this.db)
      .find({ $or: [{ owner: actor.id }, { 'members.account': actor.id }] })
      .sort({ _id: -1 })
      .toArray();
    return games.map((g) => summary(g, actor));
  }
  async get(code: number) {
    const game = await collection(this.db).findOne({ code });
    if (!game) throw new Problem(404, 'Игра с таким кодом не найдена.');
    return game;
  }
  async create(actor: Actor, input: Record<string, unknown>) {
    const request = String(input.request ?? '');
    if (!/^[\da-f-]{36}$/i.test(request)) throw new Problem(400, 'Обновите форму создания.');
    const selector = { owner: actor.id, request };
    const existing = await collection(this.db).findOne(selector);
    if (existing) return existing;
    const name = label(input.name);
    const budget = input.budget;
    if (
      budget !== null &&
      (typeof budget !== 'number' || !Number.isSafeInteger(budget) || budget <= 0)
    )
      throw new Problem(400, 'Бюджет должен быть целым положительным числом.');
    const date = String(input.date);
    const iso = new Date(date + 'T12:00:00Z');
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(
      new Date()
    );
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(iso.getTime()) ||
      iso.toISOString().slice(0, 10) !== date ||
      date < today
    )
      throw new Problem(400, 'Выберите сегодняшнюю или будущую дату обмена.');
    if (typeof input.play !== 'boolean') throw new Problem(400, 'Укажите, участвуете ли вы.');
    const members = input.play ? [member(actor, label(input.alias), input)] : [];
    for (let i = 0; i < 12; i++) {
      const game: Game = {
        code: randomInt(1000, 10000),
        name,
        budget,
        date,
        ...selector,
        revision: 0,
        phase: 'open',
        legacy: false,
        members,
      };
      if (
        await this.db.collection('santas').findOne({ code: game.code }, { projection: { _id: 1 } })
      )
        continue;
      try {
        await collection(this.db).insertOne(game);
        return game;
      } catch (err) {
        if (!(err instanceof mongo.MongoServerError) || err.code !== 11000) throw err;
        const saved = await collection(this.db).findOne(selector);
        if (saved) return saved;
      }
    }
    throw new Problem(503, 'Не удалось выделить код. Повторите попытку.');
  }
  async join(code: number, actor: Actor, alias: unknown, input: Record<string, unknown> = {}) {
    const entry = member(actor, label(alias), input);
    const game = await collection(this.db).findOneAndUpdate(
      {
        code,
        legacy: false,
        phase: 'open',
        'members.account': { $ne: actor.id },
      },
      { $push: { members: entry }, $inc: { revision: 1 } },
      { returnDocument: 'after' }
    );
    if (game) return game;
    const current = await this.get(code);
    if (current.members.some((m) => m.account === actor.id)) return current;
    throw new Problem(
      409,
      current.legacy
        ? 'Для старой игры попросите подтвердить ваше место у администратора.'
        : 'Набор участников завершён.'
    );
  }
  async draw(code: number, actor: Actor, expectedCount?: unknown, onDraw?: (game: Game) => void) {
    const game = await this.get(code);
    if (game.owner !== actor.id) throw new Problem(403, 'Жеребьёвку проводит организатор.');
    if (game.phase === 'drawn') return game;
    if (expectedCount !== undefined && expectedCount !== game.members.length)
      throw new Problem(
        409,
        'Состав изменился. Проверьте список и подтвердите жеребьёвку ещё раз.'
      );
    if (game.phase !== 'open' || game.members.length < 3)
      throw new Problem(409, 'Для жеребьёвки нужны три участника.');
    const order = shuffle(game.members);
    const pairs = new Map(order.map((m, i) => [m.key, order[(i + 1) % order.length].key]));
    const members = game.members.map((m) => ({ ...m, recipient: pairs.get(m.key)! }));
    const saved = await collection(this.db).findOneAndUpdate(
      { code, revision: game.revision, phase: 'open' },
      { $set: { members, phase: 'drawn' }, $inc: { revision: 1 } },
      { returnDocument: 'after' }
    );
    if (saved) {
      onDraw?.(saved);
      return saved;
    }
    const latest = await this.get(code);
    if (latest.phase === 'drawn') return latest;
    throw new Problem(409, 'Состав изменился. Проверьте участников и повторите жеребьёвку.');
  }
}

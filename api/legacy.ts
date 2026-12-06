import { mongo } from 'mongoose';
import { collection, Game, indexes, Member, shuffle } from './games';

type Id = mongo.ObjectId;
interface OldGame {
  _id: Id;
  code: number;
  name: string;
  giftPrice: string;
  deadline?: Date;
  participants: Id[];
}
interface OldMember {
  _id: Id;
  santa: Id;
  name: string;
  telegramAccount: number | null;
  recipient: Id | null;
  isGifted: boolean;
}

export function convert(old: OldGame, rows: OldMember[]): Game {
  const members: Member[] = rows.map((r) => ({
    key: String(r._id),
    name: r.name,
    account: r.telegramAccount ?? null,
    recipient: r.recipient ? String(r.recipient) : null,
  }));
  const keys = new Set(members.map((m) => m.key));
  const accounts = members.flatMap((m) => (m.account === null ? [] : [m.account]));
  const assigned = members.flatMap((m) => (m.recipient ? [m.recipient] : []));
  const reserved = new Set(assigned);
  const links = Array.isArray(old.participants) ? old.participants.map(String) : [];
  const valid =
    members.length >= 3 &&
    links.length === members.length &&
    new Set(links).size === links.length &&
    links.every((k) => keys.has(k)) &&
    new Set(accounts).size === accounts.length &&
    assigned.length === reserved.size &&
    members.every((m) => !m.recipient || (keys.has(m.recipient) && m.key !== m.recipient)) &&
    rows.every((r) => Boolean(r.isGifted) === reserved.has(String(r._id)));
  let complete = valid;
  if (valid) {
    const pending = members.filter((m) => !m.recipient);
    const targets = shuffle(members.filter((m) => !reserved.has(m.key)).map((m) => m.key));
    for (let i = 0; i < pending.length; i++) {
      if (targets[i] !== pending[i].key) continue;
      if (pending.length === 1) {
        complete = false;
        break;
      }
      const j = (i + 1) % pending.length;
      [targets[i], targets[j]] = [targets[j], targets[i]];
    }
    if (complete)
      pending.forEach((m, i) => {
        m.recipient = targets[i];
      });
  }
  return {
    code: old.code,
    name: old.name,
    budget: Number(old.giftPrice) || null,
    date:
      old.deadline instanceof Date && Number.isFinite(old.deadline.getTime())
        ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(old.deadline)
        : '',
    owner: null,
    request: 'legacy-' + old._id,
    revision: 0,
    legacy: true,
    phase: complete ? 'drawn' : 'review',
    members,
  };
}
export async function migrate(db: mongo.Db, apply: boolean) {
  const counts = { ready: 0, review: 0, existing: 0 };
  if (apply) await indexes(db);
  for await (const old of db.collection<OldGame>('santas').find()) {
    const existing = await collection(db).findOne(
      { code: old.code },
      { projection: { request: 1 } }
    );
    if (existing) {
      if (existing.request !== 'legacy-' + old._id) throw new Error('Конфликт кодов при переносе');
      counts.existing++;
      continue;
    }
    const rows = await db.collection<OldMember>('participants').find({ santa: old._id }).toArray();
    const game = convert(old, rows);
    if (game.phase === 'review') counts.review++;
    else counts.ready++;
    if (apply)
      await collection(db).updateOne(
        { code: old.code, request: game.request },
        { $setOnInsert: game },
        { upsert: true }
      );
  }
  return counts;
}

import mongoose from 'mongoose';
import config from '../config/config';
import { collection } from './games';
import { migrate } from './legacy';

async function main() {
  await mongoose.connect(config.MONGO_URI);
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error('Нет подключения к MongoDB');
    const [mode = 'audit', code, key, id] = process.argv.slice(2);
    if (mode === 'audit' || mode === 'apply') {
      console.log(await migrate(db, mode === 'apply'));
      return;
    }
    if (mode === 'review') {
      const records = await collection(db)
        .find(
          { legacy: true },
          {
            projection: {
              code: 1,
              phase: 1,
              'members.name': 1,
              'members.key': 1,
              'members.account': 1,
            },
          }
        )
        .toArray();
      console.log(JSON.stringify(records, null, 2));
      return;
    }
    if (
      mode !== 'bind' ||
      !/^[1-9]\d{5}$/.test(code || '') ||
      !key ||
      !/^[1-9]\d*$/.test(id || '') ||
      !Number.isSafeInteger(Number(id))
    )
      throw new Error('Команды: audit, apply, review, bind <код> <место> <Telegram ID>');
    const changed = await collection(db).updateOne(
      {
        code: Number(code),
        legacy: true,
        'members.account': { $ne: Number(id) },
        members: { $elemMatch: { key, account: null } },
      },
      { $set: { 'members.$.account': Number(id) }, $inc: { revision: 1 } }
    );
    if (!changed.modifiedCount)
      throw new Error('Место занято, отсутствует или аккаунт уже участвует.');
    console.log('Место привязано');
  } finally {
    await mongoose.disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Ошибка команды');
  process.exitCode = 1;
});

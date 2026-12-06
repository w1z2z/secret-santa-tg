const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHmac } = require('node:crypto');
const { once } = require('node:events');
const { mongo } = require('mongoose');
const config = require('../dist/config/config').default;
const { convert, migrate } = require('../dist/api/legacy');
const { application } = require('../dist/api/server');
const { authenticate } = require('../dist/api/auth');
const { indexes, collection } = require('../dist/api/games');
const { start } = require('../dist/handlers/start');
const token = 'integration-test-secret';
test('Telegram передаёт новый и старый код в Mini App', async () => {
  for (const code of ['1234', '123456']) {
    let url;
    await start(
      {
        chat: { type: 'private' },
        reply: async (_message, options) => {
          url = options.reply_markup.inline_keyboard?.[0][0].web_app.url;
        },
      },
      new URL('https://example.com'),
      'santa_test_bot',
      code
    );
    assert.equal(new URL(url).searchParams.get('join'), code);
  }
});
function login(id, time = Math.floor(Date.now() / 1000)) {
  const fields = new URLSearchParams({
    auth_date: String(time),
    query_id: 'test',
    user: JSON.stringify({ id, first_name: 'Участник ' + id }),
  });
  const data = Array.from(fields, ([k, v]) => k + '=' + v).join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  fields.set('hash', createHmac('sha256', key).update(data).digest('hex'));
  return fields.toString();
}
test('Проверка подписи и срока Telegram', () => {
  assert.equal(authenticate(login(11), token).id, 11);
  assert.throws(() => authenticate(login(11, 100), token));
  assert.throws(() => authenticate(login(11), 'different-token'));
});
function fixture() {
  const old = {
    _id: new mongo.ObjectId(),
    name: 'Декабрь',
    code: 874321,
    giftPrice: '500',
    deadline: null,
  };
  const rows = [1, 2, 3].map((id) => ({
    _id: new mongo.ObjectId(),
    santa: old._id,
    name: 'Участник ' + id,
    telegramAccount: id,
    recipient: null,
    isGifted: false,
  }));
  old.participants = rows.map((r) => r._id);
  rows[0].recipient = rows[1]._id;
  rows[1].isGifted = true;
  return { old, rows };
}
test('Старое назначение сохраняется; тупик требует проверки', () => {
  const { old, rows } = fixture();
  const result = convert(old, rows);
  assert.equal(result.phase, 'drawn');
  assert.equal(result.members[0].recipient, String(rows[1]._id));
  rows[1].recipient = rows[0]._id;
  rows[0].isGifted = true;
  const blocked = convert(old, rows);
  assert.equal(blocked.phase, 'review');
  assert.equal(blocked.members[2].recipient, null);
});
test('MongoDB и HTTP: обмен, повторы, права, совместимость', async (t) => {
  const uri = process.env.TEST_MONGO_URI || config.MONGO_URI;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(uri).hostname))
    throw new Error('Для тестов укажите локальную MongoDB.');
  const client = await mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: 4000 });
  const db = client.db('santa_test_' + randomUUID().replaceAll('-', ''));
  const notices = [];
  const server = application(db, token, () => 'santa_test_bot', false, async (id, game) => {
    notices.push({ id, game });
  });
  t.after(async () => {
    server.closeAllConnections();
    if (server.listening) await new Promise((r) => server.close(r));
    await db.dropDatabase();
    await client.close();
  });
  await indexes(db);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function req(id, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (id) headers.Authorization = 'tma ' + login(id);
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: JSON.stringify(body),
    });
    return { status: res.status, value: await res.json() };
  }
  assert.equal((await req(null, 'games')).status, 401);
  const input = {
    request: randomUUID(),
    name: 'Семья',
    budget: 1500,
    date: '2099-12-25',
    play: false,
  };
  const creates = await Promise.all([req(9, 'games', input), req(9, 'games', input)]);
  const code = creates[0].value.code,
    path = 'games/' + code;
  assert.match(String(code), /^[1-9]\d{3}$/);
  assert.equal((await req(1, path + '/preview')).value.code, code);
  assert.equal(creates[1].value.code, code);
  assert.equal(await collection(db).countDocuments(), 1);
  assert.equal((await req(9, path + '/draw', {})).status, 409);
  assert.equal((await req(1, path)).status, 403);
  assert.equal(
    (await req(4, path + '/join', { name: 'Лимит', wants: Array(11).fill('Книга') })).status,
    400
  );
  const joins = await Promise.all(
    [1, 1, 2, 3].map((id) =>
      req(id, path + '/join', {
        name: id === 3 ? 'Вера' : 'Саша',
        wants: ['Книга ' + id],
        avoids: ['Свеча ' + id],
      })
    )
  );
  assert.ok(joins.every((r) => r.status === 200));
  assert.equal((await req(9, path)).value.count, 3);
  assert.equal((await req(2, path + '/draw', {})).status, 403);
  assert.equal((await req(9, path + '/draw', { count: 2 })).status, 409);
  assert.deepEqual(notices, []);
  const draws = await Promise.all([req(9, path + '/draw', {}), req(9, path + '/draw', {})]);
  assert.ok(draws.every((r) => r.status === 200 && r.value.phase === 'drawn'));
  const first = await collection(db).findOne({ code });
  assert.equal(new Set(first.members.map((m) => m.recipient)).size, 3);
  assert.ok(first.members.every((m) => m.key !== m.recipient));
  assert.equal((await req(4, path + '/join', { name: 'Поздно' })).status, 409);
  assert.equal((await req(9, path + '/recipient')).status, 403);
  for (const id of [1, 2, 3]) {
    const view = await req(id, path);
    assert.equal(view.status, 200);
    assert.ok(
      view.value.members.every((m) => Object.keys(m).sort().join(',') === 'joined,name,self')
    );
    assert.equal(view.value.members.filter((m) => m.self).length, 1);
    const result = await req(id, path + '/recipient');
    const mine = first.members.find((member) => member.account === id);
    const recipient = first.members.find((member) => member.key === mine.recipient);
    assert.deepEqual(result.value, {
      name: recipient.name,
      wants: recipient.wants,
      avoids: recipient.avoids,
    });
  }
  await req(9, path + '/draw', {});
  assert.deepEqual((await collection(db).findOne({ code })).members, first.members);
  assert.deepEqual(
    notices.sort((a, b) => a.id - b.id),
    [1, 2, 3].map((id) => ({ id, game: { code, name: input.name } }))
  );
  const { old, rows } = fixture();
  await db.collection('santas').insertOne(old);
  await db.collection('participants').insertMany(rows);
  assert.equal((await migrate(db, false)).ready, 1);
  assert.equal(await collection(db).countDocuments(), 1);
  await migrate(db, true);
  assert.equal((await migrate(db, true)).existing, 1);
  assert.equal((await req(1, 'games/' + old.code + '/preview')).value.code, old.code);
  assert.deepEqual((await req(1, 'games/' + old.code + '/recipient')).value, {
    name: rows[1].name,
    wants: [],
    avoids: [],
  });
  assert.equal((await req(1, 'games')).value.length, 2);
});

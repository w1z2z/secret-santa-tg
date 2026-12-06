import { createServer, IncomingMessage } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { mongo } from 'mongoose';
import { authenticate } from './auth';
import { Actor, detail, Game, Games, personal, Problem, summary } from './games';

const assets: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/app.css': ['app.css', 'text/css'],
};
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (req.method !== 'POST') return {};
  if (!req.headers['content-type']?.startsWith('application/json'))
    throw new Problem(415, 'Требуется JSON.');
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw new Problem(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString());
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error();
    return data;
  } catch {
    throw new Problem(400, 'Некорректный запрос.');
  }
}
export function application(
  db: mongo.Db,
  token: string,
  username: () => string,
  demo = false,
  sendDrawNotice?: (account: number, game: Pick<Game, 'code' | 'name'>) => Promise<void>
) {
  const games = new Games(db);
  const attempts = new Map<number, { count: number; until: number }>();
  async function notifyParticipants(game: Game) {
    if (demo || !sendDrawNotice) return;
    const accounts = new Set(game.members.map((member) => member.account));
    for (const account of accounts) {
      if (account === null) continue;
      try {
        await sendDrawNotice(account, { code: game.code, name: game.name });
      } catch (error) {
        console.error(
          'Не доставлено уведомление о жеребьёвке',
          { game: game.code, error: error instanceof Error ? error.name : 'unknown' }
        );
      }
    }
  }
  function limit(id: number) {
    const now = Date.now();
    const old = attempts.get(id);
    if (old && old.until > now) {
      if (++old.count > 30)
        throw new Problem(429, 'Слишком много попыток. Попробуйте через минуту.');
    } else {
      for (const [key, v] of attempts) if (v.until <= now) attempts.delete(key);
      attempts.set(id, { count: 1, until: now + 60000 });
    }
  }
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const path = url.pathname;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (demo) {
        const origin = req.headers.origin;
        if (
          !['127.0.0.1:5181', 'localhost:5181'].includes(req.headers.host || '') ||
          (origin && !['http://127.0.0.1:5173', 'http://localhost:5173'].includes(origin))
        )
          throw new Problem(403, 'Локальный режим.');
        if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Demo-User');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        if (req.method === 'OPTIONS') {
          res.writeHead(204).end();
          return;
        }
      }
      if (req.method === 'GET' && Object.prototype.hasOwnProperty.call(assets, path)) {
        const [file, type] = assets[path];
        const content = await readFile(resolve('mini-app', file));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(content);
        return;
      }
      const json = (data: unknown) =>
        res
          .writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
          .end(JSON.stringify(data));
      if (path === '/api/info' && req.method === 'GET') {
        const bot = username();
        const app = process.env.MINI_APP_SHORT_NAME;
        const link = bot ? 'https://t.me/' + bot : '';
        json({
          username: bot,
          inviteBase: link
            ? app
              ? link + '/' + encodeURIComponent(app) + '?startapp='
              : process.env.MAIN_MINI_APP === '1'
                ? link + '?startapp='
                : link + '?start='
            : '',
        });
        return;
      }
      if (!path.startsWith('/api/')) throw new Problem(404, 'Страница не найдена.');
      let actor: Actor;
      if (demo) {
        const names = ['Аня', 'Борис', 'Вера'];
        const n = Number(req.headers['x-demo-user']);
        if (!Number.isInteger(n) || n < 1 || n > 3)
          throw new Problem(401, 'Выберите тестового участника.');
        actor = { id: n, name: names[n - 1] };
      } else
        actor = authenticate(String(req.headers.authorization || '').replace(/^tma /, ''), token);
      if (req.method === 'GET' && path === '/api/me') {
        json(actor);
        return;
      }
      if (path === '/api/games' && req.method === 'GET') {
        json(await games.list(actor));
        return;
      }
      const input = await body(req);
      if (path === '/api/games' && req.method === 'POST') {
        json(detail(await games.create(actor, input), actor));
        return;
      }
      const match =
        /^\/api\/games\/([1-9](?:\d{3}|\d{5}))(?:\/(preview|join|draw|recipient))?$/.exec(path);
      if (!match) throw new Problem(404, 'Игра не найдена.');
      const code = Number(match[1]),
        action = match[2];
      if (action === 'preview' || action === 'join') limit(actor.id);
      if (req.method === 'GET') {
        const game = await games.get(code);
        if (action === 'preview') json(summary(game, actor));
        else if (action === 'recipient') json(personal(game, actor));
        else if (!action) json(detail(game, actor));
        else throw new Problem(405, 'Неверный метод.');
      } else if (req.method === 'POST' && action === 'join')
        json(detail(await games.join(code, actor, input.name, input), actor));
      else if (req.method === 'POST' && action === 'draw') {
        const game = await games.draw(code, actor, input.count, (drawn) => {
          void notifyParticipants(drawn);
        });
        json(detail(game, actor));
      } else throw new Problem(405, 'Неверный метод.');
    } catch (err) {
      if (!(err instanceof Problem))
        console.error('Ошибка API', err instanceof Error ? err.name : 'unknown');
      res
        .writeHead(err instanceof Problem ? err.status : 500, {
          'Content-Type': 'application/json; charset=utf-8',
        })
        .end(
          JSON.stringify({
            error: err instanceof Problem ? err.message : 'Ошибка сервера. Попробуйте ещё раз.',
          })
        );
    }
  });
}

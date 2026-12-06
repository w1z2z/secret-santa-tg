import { Server } from 'node:http';
import { Agent } from 'node:https';
import { SocksProxyAgent } from 'socks-proxy-agent';
import mongoose from 'mongoose';
import { Telegraf, Context, Markup, Telegram } from 'telegraf';
import config from '../config/config';
import { start } from '../handlers/start';
import { indexes } from './games';
import { migrate } from './legacy';
import { application } from './server';
import { seedDemo } from './demo';
import { startTunnel } from './tunnel';

async function listen(server: Server, port: number, host: string) {
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(port, host, ok);
  });
}
export async function run() {
  const dev = process.env.SANTA_DEV === '1' && process.env.NODE_ENV !== 'production';
  const pendingTunnel = dev && process.env.DEV_TUNNEL === '1' && !process.env.MINI_APP_URL;
  let url = process.env.MINI_APP_URL ? new URL(process.env.MINI_APP_URL) : undefined;
  if ((!url && !pendingTunnel) || (url && url.protocol !== 'https:') || !config.TG_TOKEN)
    throw new Error('Проверьте MINI_APP_URL и TG_TOKEN в .env');
  const autoTunnel =
    dev &&
    (process.env.DEV_TUNNEL === '1' ||
      (process.env.DEV_TUNNEL !== '0' && url?.hostname.endsWith('.app.lhr.life')));
  if (autoTunnel) url = undefined;
  const proxyUrl = process.env.TELEGRAM_PROXY_URL?.trim();
  if (proxyUrl && !/^socks5h?:\/\//i.test(proxyUrl)) {
    throw new Error('TELEGRAM_PROXY_URL должен начинаться с socks5h:// или socks5://');
  }
  const proxyAgent = proxyUrl ? new SocksProxyAgent(proxyUrl) : undefined;
  await mongoose.connect(config.MONGO_URI);
  const db = mongoose.connection.db;
  if (!db) throw new Error('Нет подключения к MongoDB');
  console.log('MongoDB подключена. Старые игры:', await migrate(db, true));
  const bot = new Telegraf(config.TG_TOKEN, proxyAgent ? { telegram: { agent: proxyAgent } } : {});
  let username = process.env.BOT_USERNAME || '';
  const api = application(db, config.TG_TOKEN, () => username, false, async (account, game) => {
    if (!url) throw new Error('Адрес Mini App ещё не доступен');
    const link = new URL(url);
    link.searchParams.set('join', String(game.code));
    await bot.telegram.sendMessage(account, `🎁 Жеребьёвка в игре «${game.name}» прошла!`, {
      ...Markup.inlineKeyboard([Markup.button.webApp('Посмотреть, кому дарить', link.href)]),
    });
  });
  await listen(api, Number(process.env.PORT || 5174), process.env.HTTP_HOST || '127.0.0.1');
  const servers = [api];
  if (dev) {
    const demo = mongoose.connection.getClient().db(db.databaseName + '_local_demo');
    await indexes(demo);
    await seedDemo(demo);
    const preview = application(demo, '', () => username, true);
    await listen(preview, 5181, '127.0.0.1');
    servers.push(preview);
  }
  const welcome = (ctx: Context, code?: string) => start(ctx, url, username, code);
  bot.start((ctx) => welcome(ctx, ctx.startPayload));
  bot.on('callback_query', async (ctx) => {
    await ctx.answerCbQuery('Игра переехала в приложение');
    await welcome(ctx);
  });
  bot.on('message', (ctx) => (ctx.chat.type === 'private' ? welcome(ctx) : undefined));
  bot.catch((err) =>
    console.error('Ошибка обработки сообщения', err instanceof Error ? err.name : 'unknown')
  );
  const settings = proxyAgent
    ? bot.telegram
    : new Telegram(config.TG_TOKEN, { agent: new Agent({ keepAlive: false }) });
  async function configureBot() {
    const name = 'Тайный Дед Мороз';
    const description =
      '🎄 Устрой обмен подарками с друзьями, семьёй или коллегами.\n\n' +
      '🎁 Создай игру или вступи по приглашению.\n' +
      '✨ Добавь пожелания и дождись жеребьёвки.\n' +
      '🤫 Кому ты даришь, увидишь только ты.\n\n' +
      'Чтобы начать, выбери /start.';
    const short =
      '🎁 Тайный Дед Мороз для друзей, семьи и коллег. Пожелания и секретная жеребьёвка.';
    await Promise.all([
      settings.setMyName(name),
      settings.setMyName(name, 'ru'),
      settings.setMyDescription(description),
      settings.setMyDescription(description, 'ru'),
      settings.setMyShortDescription(short),
      settings.setMyShortDescription(short, 'ru'),
      settings.setMyCommands([{ command: 'start', description: 'Начать игру' }]),
      settings.setChatMenuButton({ menuButton: { type: 'commands' } }),
    ]);
  }
  const closeTunnel = autoTunnel
    ? startTunnel(Number(process.env.PORT || 5174), async (address) => {
        url = address;
      })
    : undefined;
  let configured = false;
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    closeTunnel?.();
    try {
      bot.stop();
    } catch {
      /* polling may still be starting */
    }
    for (const s of servers) {
      s.close();
      s.closeAllConnections();
    }
    await mongoose.disconnect();
    process.exit(0);
  }
  process.once('SIGINT', () => void stop());
  process.once('SIGTERM', () => void stop());
  console.log('HTTP API готов. Подключение к Telegram:', proxyAgent ? 'SOCKS5' : 'напрямую');
  while (!stopping) {
    try {
      const info = await bot.telegram.getMe();
      username = info.username;
      bot.botInfo = info;
      if (!configured) {
        try {
          await configureBot();
          configured = true;
        } catch (error) {
          console.error(
            'Ошибка настройки профиля Telegram',
            error instanceof Error ? error.name : 'unknown'
          );
        }
      }
      await bot.launch();
    } catch (err) {
      if (!stopping)
        console.error(
          'Подключение Telegram будет повторено',
          err instanceof Error ? err.name : 'unknown'
        );
    }
    if (!stopping) await new Promise((ok) => setTimeout(ok, 5000));
  }
}

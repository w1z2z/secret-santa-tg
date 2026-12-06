import { Context, Markup } from 'telegraf';

export async function start(ctx: Context, url: URL | undefined, username: string, code?: string) {
  if (ctx.chat?.type !== 'private') {
    await ctx.reply(
      'Откройте игру в личном чате с ботом.',
      Markup.inlineKeyboard([Markup.button.url('Открыть бота', 'https://t.me/' + username)])
    );
    return;
  }
  if (!url) {
    await ctx.reply('Подключаем приложение. Попробуйте через несколько секунд.');
    return;
  }
  const link = new URL(url);
  const invited = code && /^[1-9](?:\d{3}|\d{5})$/.test(code);
  if (invited) link.searchParams.set('join', code);

  const welcome = invited
    ? '🎁 <b>Тебя позвали в игру «Тайный Дед Мороз»!</b>\n\n' +
      'Открой игру, подтверди имя и добавь пожелания. После жеребьёвки в игре появится имя твоего получателя.'
    : '🎄 <b>Добро пожаловать в игру «Тайный Дед Мороз»!</b>\n\n' +
      'Устрой обмен подарками с друзьями, семьёй или коллегами.\n\n' +
      '🎁 Создай игру или вступи по приглашению.\n' +
      '✨ Добавь пожелания, чтобы твоему Деду Морозу было проще выбрать подарок.\n' +
      '🤫 После жеребьёвки только ты увидишь, кому даришь.';
  await ctx.reply(welcome, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard([
      Markup.button.webApp(invited ? '🎁 Открыть приглашение' : '🎁 Открыть приложение', link.href),
    ]),
  });
}

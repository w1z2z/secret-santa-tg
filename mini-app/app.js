(() => {
  'use strict';
  const app = document.querySelector('#app');
  const header = app.querySelector('#app-header');
  const scroller = app.querySelector('.page');
  const keyboardDone = document.createElement('button');
  keyboardDone.type = 'button';
  keyboardDone.className = 'keyboard-done';
  keyboardDone.textContent = 'Готово';
  keyboardDone.hidden = true;
  scroller.after(keyboardDone);
  const dialog = document.querySelector('#modal');
  const announce = document.querySelector('#announce');
  const telegram = window.Telegram?.WebApp;
  const query = new URLSearchParams(location.search);
  const gameCodePattern = /^[1-9](?:\d{3}|\d{5})$/;
  const signed = telegram?.initData || '';
  const local =
    !signed && ['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '5173';
  const viewer = Number(getLocal('santa-demo-user', 1));
  const endpoint = local ? 'http://127.0.0.1:5181' : '';
  const today = () =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
  const money = new Intl.NumberFormat('ru-RU');
  let actor;
  let info;
  let games = [];
  let polling = false;
  let writeAccessRequested = false;
  const details = new Map();

  async function api(path, data) {
    const headers = local ? { 'X-Demo-User': String(viewer) } : { Authorization: 'tma ' + signed };
    const options = { headers, cache: 'no-store' };
    if (data !== undefined) {
      options.method = 'POST';
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }
    const response = await fetch(endpoint + '/api/' + path, options);
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || 'Не удалось выполнить запрос.');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function normalize(game) {
    return { ...game, id: String(game.code), code: String(game.code), members: game.members || [] };
  }

  async function loadGame(code) {
    const game = normalize(await api('games/' + code));
    if (game.joined && game.phase !== 'open') {
      try {
        game.recipient = await api('games/' + code + '/recipient');
      } catch (error) {
        if (error.status !== 403 || game.phase !== 'review') throw error;
      }
    }
    return game;
  }

  const paths = {
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8H8.5a2.5 2.5 0 1 1 2.4-3.1L12 8Zm0 0h3.5a2.5 2.5 0 1 0-2.4-3.1L12 8Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    left: '<path d="m14 5-7 7 7 7"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9m-3 0v3m-3-3v2"/>',
    snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M5 5l1 4-4 1m17 9-1-4 4-1M2 14l4 1-1 4M22 10l-4-1 1-4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 0 1 5.5.6c0 1.9-2.8 2.1-2.8 4.1m0 3.1h.01"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/>',
    wallet:
      '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 9V7a2 2 0 0 1 1.5-2l12-2m4.5 8h-5a2 2 0 0 0 0 4h5m-4.9-2h.01"/>',
    share: '<path d="M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    tag: '<path d="m4 10 6-6h8l2 2v8l-6 6a2 2 0 0 1-3 0l-7-7a2 2 0 0 1 0-3Z"/><circle cx="15.5" cy="8.5" r="1"/>',
  };

  function node(selector, root = app) {
    return root.querySelector(selector);
  }
  function escape(value) {
    return String(value ?? '').replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
    );
  }
  function icon(name) {
    return `<svg class="od-icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
  }
  // Telegram press kit, permitted for Telegram link and share buttons: https://telegram.org/press#telegram-logos
  function telegramIcon(action) {
    const gradient = `telegram-blue-${action}`;
    return `<svg class="od-icon" viewBox="0 0 1000 1000" aria-hidden="true">
      <defs><linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#2AABEE"/><stop offset="100%" stop-color="#229ED9"/>
      </linearGradient></defs>
      <g stroke="none">
        <circle cx="500" cy="500" r="500" fill="url(#${gradient})"/>
        <path fill="#fff" d="M226.328419,494.722069 C372.088573,431.216685 469.284839,389.350049 517.917216,369.122161 C656.772535,311.36743 685.625481,301.334815 704.431427,301.003532 C708.567621,300.93067 717.815839,301.955743 723.806446,306.816707 C728.864797,310.92121 730.256552,316.46581 730.922551,320.357329 C731.588551,324.248848 732.417879,333.113828 731.758626,340.040666 C724.234007,419.102486 691.675104,610.964674 675.110982,699.515267 C668.10208,736.984342 654.301336,749.547532 640.940618,750.777006 C611.904684,753.448938 589.856115,731.588035 561.733393,713.153237 C517.726886,684.306416 492.866009,666.349181 450.150074,638.200013 C400.78442,605.66878 432.786119,587.789048 460.919462,558.568563 C468.282091,550.921423 596.21508,434.556479 598.691227,424.000355 C599.00091,422.680135 599.288312,417.758981 596.36474,415.160431 C593.441168,412.561881 589.126229,413.450484 586.012448,414.157198 C581.598758,415.158943 511.297793,461.625274 375.109553,553.556189 C355.154858,567.258623 337.080515,573.934908 320.886524,573.585046 C303.033948,573.199351 268.692754,563.490928 243.163606,555.192408 C211.851067,545.013936 186.964484,539.632504 189.131547,522.346309 C190.260287,513.342589 202.659244,504.134509 226.328419,494.722069 Z"/>
      </g>
    </svg>`;
  }
  function tagSnow(positions) {
    const flakes = positions.map(([x, y, size, angle, tiltX, tiltY]) => {
      const opacity = 0.35 + size * 0.022;
      return `<span class="tag-snowflake" style="--x:${x}%;--y:${y}%;--flake-size:${size}px;--angle:${angle}deg;--tilt-x:${tiltX}deg;--tilt-y:${tiltY}deg;--flake-opacity:${opacity}">${icon('snow')}</span>`;
    });
    return `<span class="tag-snow" aria-hidden="true">${flakes.join('')}</span>`;
  }
  function snowfall() {
    const positions = [
      2, 3, 5, 7, 9, 12, 16, 20, 25, 31, 37, 43, 49, 55, 61, 67, 73, 79, 84, 88, 91, 93, 95, 97, 98,
      4, 8, 11, 15, 22, 29, 39, 47, 58, 66, 76, 83, 90, 94, 96,
    ];
    const flakes = positions.map((x, index) => {
      const duration = 16 + (index % 7) * 2;
      const delay = (index * 7.7) % duration;
      const size = index % 4 === 0 ? 3 : 2;
      const opacity = x < 12 || x > 88 ? 0.54 : 0.28;
      const drift = index % 2 === 0 ? 9 : -9;
      return `<i style="--x:${x}%;--y:${(index * 23) % 97}%;--snow-size:${size}px;--fall:${duration}s;--delay:-${delay}s;--flake-opacity:${opacity};--drift:${drift}px"></i>`;
    });
    return `<span class="ambient-snow" aria-hidden="true">${flakes.join('')}</span>`;
  }
  function getLocal(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function putLocal(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* The same state remains available in this tab. */
    }
  }
  let snowEnabled = getLocal('santa-snow', true) !== false;
  let page = { name: 'loading', top: 0 };
  let trail = [];
  let modalState = null;
  let handledResults = new Set(getLocal('santa-seen-results', []));
  let revision = 0;
  const copyResets = new WeakMap();
  const copyToast = document.createElement('p');
  copyToast.className = 'copy-toast';
  copyToast.hidden = true;
  copyToast.setAttribute('aria-hidden', 'true');
  document.body.append(copyToast);
  let copyToastTimer;
  const currentGame = () => details.get(page.id);
  const hasMember = (game) => game.joined;
  const canManage = (game) => game.owner;
  const draftKey = () => 'santa-paper-draft-' + (local ? 'demo-' : 'tg-') + actor.id;
  const freshDraft = () => ({
    request: crypto.randomUUID(),
    name: actor.name,
    title: '',
    date: '',
    budget: '1500',
    custom: '',
    participates: true,
    want: [],
    avoid: [],
    wishWant: '',
    wishAvoid: '',
    errors: {},
    busy: false,
  });
  function createDraft() {
    const old = getLocal('santa-draft-' + (local ? 'demo-' : 'tg-') + actor.id, null);
    const migrated = old && {
      request: old.request,
      title: old.name,
      date: old.date,
      participates: old.play,
      name: old.alias,
      want: old.wants || [],
      avoid: old.avoids || [],
      budget: old.price,
      custom: old.amount,
    };
    if (migrated && !['1000', '1500', '2000', 'custom', 'none'].includes(migrated.budget)) {
      migrated.custom = migrated.budget;
      migrated.budget = 'custom';
    }
    return { ...freshDraft(), ...(getLocal(draftKey(), migrated) || {}), busy: false, errors: {} };
  }
  function saveDraft() {
    if (page.name === 'create') putLocal(draftKey(), { ...page.draft, busy: false, errors: {} });
  }
  const formatMoney = (amount) => (amount === null ? 'Без лимита' : `${money.format(amount)} ₽`);
  const formatDate = (value) =>
    !value
      ? 'Не указана'
      : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
          new Date(`${value}T12:00:00Z`)
        );
  function status(game) {
    if (game.phase === 'review') return 'Нужна проверка';
    if (game.phase === 'drawn') return 'Жеребьёвка проведена';
    return canManage(game) ? 'Собираем участников' : 'Ждём жеребьёвку';
  }
  function say(message) {
    announce.textContent = message;
  }
  function applySnow() {
    app.dataset.snow = snowEnabled ? 'on' : 'off';
    const control = node('#snow-toggle');
    if (!control) return;
    control.setAttribute('aria-pressed', String(snowEnabled));
    control.title = snowEnabled ? 'Выключить снег' : 'Включить снег';
  }
  function updateKeyboardControls() {
    const active = document.activeElement;
    const editing =
      scroller.contains(active) && active.matches('.form input[data-draft]:not([type="date"])');
    keyboardDone.hidden = !editing && active !== keyboardDone;
    if (!editing) return;

    const viewport = window.visualViewport;
    const frame = scroller.getBoundingClientRect();
    const field = active.getBoundingClientRect();
    const viewportTop = viewport?.offsetTop ?? 0;
    const top = Math.max(frame.top, viewportTop) + 12;
    const bottom = Math.min(frame.bottom, viewportTop + (viewport?.height || window.innerHeight)) - 12;
    if (bottom <= top) return;
    if (field.bottom > bottom) scroller.scrollTop += field.bottom - bottom;
    else if (field.top < top) scroller.scrollTop -= top - field.top;
  }
  function applyViewport() {
    document.documentElement.style.setProperty(
      '--app-height',
      `${window.visualViewport?.height || window.innerHeight}px`
    );
    const safeTop =
      (telegram?.safeAreaInset?.top || 0) + (telegram?.contentSafeAreaInset?.top || 0);
    const safeBottom =
      (telegram?.safeAreaInset?.bottom || 0) + (telegram?.contentSafeAreaInset?.bottom || 0);
    document.documentElement.style.setProperty('--tg-safe-top', `${safeTop}px`);
    document.documentElement.style.setProperty('--tg-safe-bottom', `${safeBottom}px`);
    updateKeyboardControls();
  }
  function go(name, extra = {}, replace = false) {
    if (!replace)
      trail.push({ ...page, top: scroller.scrollTop, focus: document.activeElement?.id });
    page = { name, top: 0, ...extra };
    revision++;
    render();
  }
  function back() {
    if (dialog.open) {
      dialog.close();
      return;
    }
    if (!trail.length && page.name === 'home') return;
    const previous = trail.pop() || { name: 'home', top: 0 };
    if (page.name === 'game' && previous.name !== 'game' && previous.name !== 'home') {
      while (trail.length && trail.at(-1).name !== 'home') trail.pop();
      page = trail.pop() || { name: 'home', top: 0 };
    } else page = previous;
    revision++;
    render();
  }
  function nav() {
    return `
      ${['home', 'loading', 'outside', 'error'].includes(page.name) ? '' : `<button type="button" class="back" data-act="back">${icon('left')}Назад</button>`}
      <div class="brand">${icon('gift')} Тайный Дед Мороз</div>
      <div class="top-end">
        <button type="button" class="icon-btn" data-act="snow" id="snow-toggle" aria-label="Снег">${icon('snow')}</button>
        <button type="button" class="icon-btn" data-act="help" id="help" title="Как играть" aria-label="Как играть"${page.name === 'help' ? ' aria-current="page"' : ''}>${icon('help')}</button>
      </div>`;
  }
  function button(label, act, style = 'primary', graphic = '', attrs = '') {
    return `<button type="button" class="btn ${style}" data-act="${act}" ${attrs}>${graphic ? icon(graphic) : ''}${label}</button>`;
  }
  function busyLabel(label) {
    return `<span class="spinner" aria-hidden="true"></span>${label}`;
  }
  function metadata(game) {
    return `<div class="meta">
      <div class="meta-item">${icon('wallet')}<div class="od-field"><small>Бюджет подарка</small><strong class="od-nowrap">${formatMoney(game.budget)}</strong></div></div>
      <div class="meta-item">${icon('calendar')}<div class="od-field"><small>Дата обмена</small><strong class="od-nowrap">${formatDate(game.date)}</strong></div></div>
    </div>`;
  }
  function heading(game, state = '') {
    return `<div class="heading"><h1 id="page-title" tabindex="-1">${escape(game.name)}</h1>${metadata(game)}
      ${state ? `<p class="status${game.phase === 'drawn' ? ' complete' : ''}">${state}</p>` : ''}</div>`;
  }
  function outsideLink() {
    if (!info?.username) return '';
    return `<a class="btn outline" href="https://t.me/${escape(info.username)}?start=welcome" target="_blank" rel="noopener">${telegramIcon('open')} Открыть в Telegram</a>`;
  }
  function home() {
    const ownGames = games.filter((game) => canManage(game) || hasMember(game));
    const label =
      ownGames.length === 1
        ? '1 игра'
        : ownGames.length >= 2 && ownGames.length <= 4
          ? `${ownGames.length} игры`
          : `${ownGames.length} игр`;
    return `<div class="home-heading"><h1 id="page-title" tabindex="-1">Мои игры</h1>
      ${ownGames.length ? `<span class="game-total">${label}</span>` : ''}</div>
      <div class="actions home-actions">
        <button type="button" class="create-hero" data-act="create" id="new-game">
          <span class="hero-art" aria-hidden="true">
            ${tagSnow([
              [8, 20, 20, -12, 28, -15],
              [18, 37, 8, 14, 16, 42],
              [28, 23, 12, 17, -32, 10],
              [41, 16, 16, 10, 33, 12],
              [52, 46, 19, -9, -18, 35],
              [65, 12, 9, 24, 16, -39],
              [92, 17, 17, 9, 35, -14],
            ])}
            <span class="hero-tag">
              <span class="tag-loop hero-loop"></span>
              <span class="hero-tag-paper"></span>
              <span class="hero-tag-eye"></span>
              ${icon('gift')}
              <span class="tag-loop hero-loop front"></span>
            </span>
          </span>
          <span class="create-label"><span class="round">${icon('plus')}</span><strong>Создать игру</strong></span>
        </button>
        ${button('Войти по коду', 'code', 'outline', 'key', 'id="open-code"')}
      </div>
      ${
        ownGames.length
          ? `<ul class="game-list" aria-label="Игры">${ownGames
              .map(
                (game) => `<li>
        <button type="button" class="game-row" data-act="game" data-id="${escape(game.id)}" id="open-${escape(game.id)}">
          <span class="tile-icon ${game.phase === 'drawn' ? 'alt' : ''}">${icon(game.phase === 'drawn' ? 'gift' : 'tag')}</span>
          <span class="od-field"><span class="game-name">${escape(game.name)}</span><span class="game-state">${status(game)}</span>
            <span class="row-meta">${formatMoney(game.budget)} · ${formatDate(game.date)}${canManage(game) ? ' · Ты организатор' : ''}</span></span>
          ${icon('right')}
        </button></li>`
              )
              .join('')}</ul>`
          : '<p class="empty">Пока нет игр</p>'
      }
      ${
        local
          ? `<footer class="demo"><label>Локальная проверка
      <select id="identity">${['Аня', 'Борис', 'Вера']
        .map(
          (name, index) =>
            `<option value="${index + 1}" ${viewer === index + 1 ? 'selected' : ''}>${name}</option>`
        )
        .join('')}</select>
      </label></footer>`
          : ''
      }`;
  }
  function help() {
    return `<h1 id="page-title" tabindex="-1">Как играть</h1>
      <p class="intro">Каждый участник дарит подарок одному человеку и получает подарок от другого.</p>
      <ol class="steps">
        <li><div><h3>Создай игру</h3><p class="muted">Укажи название, бюджет и день вручения подарков. Включи «Я участвую», если хочешь участвовать в обмене. Свои пожелания можно добавить сразу.</p></div></li>
        <li><div><h3>Пригласи друзей</h3><p class="muted">Отправь ссылку или код. Друзья откроют игру по ссылке или введут код через «Войти по коду». При вступлении можно добавить пожелания.</p></div></li>
        <li><div><h3>Проведи жеребьёвку</h3><p class="muted">Когда все, кого ты ждёшь, вступят, нажми «Распределить подарки» и подтверди. Нужно минимум три участника. Игра назначит каждому получателя и закроет вступление.</p></div></li>
        <li><div><h3>Открой результат</h3><p class="muted">После жеребьёвки открой игру. В карточке сразу видно, кому ты даришь подарок. Если получатель оставил пожелания, они будут под его именем.</p></div></li>
      </ol>`;
  }
  function inputField(id, label, value, options = '', helper = '') {
    return `<div class="field">
      <label for="${id}">${label}</label>
      <input id="${id}" data-draft="${id}" value="${escape(value)}" aria-describedby="${id}-message" ${options}>
      <div id="${id}-message">
        ${helper ? `<p class="helper">${helper}</p>` : ''}
        <p id="${id}-error" class="error" hidden></p>
      </div>
    </div>`;
  }
  function wishRows(list, kind) {
    return list
      .map(
        (item, index) => `<li><span>${escape(item)}</span>
      <button type="button" class="icon-btn" data-act="remove-wish" data-kind="${kind}" data-index="${index}" aria-label="Удалить: ${escape(item)}">${icon('close')}</button></li>`
      )
      .join('');
  }
  function wishEditor(draft, kind, title) {
    const id = kind === 'want' ? 'wishWant' : 'wishAvoid';
    const list = draft[kind];
    return `<section class="wish-editor" data-wishes="${kind}">
      <div class="wish-head"><h3>${title}</h3><small data-count>${list.length} из 10</small></div>
      <p class="helper" data-empty ${list.length ? 'hidden' : ''}>Пока ничего не добавлено.</p>
      <ul class="wish-list" data-items>${wishRows(list, kind)}</ul>
      <div class="wish-add" ${list.length >= 10 ? 'hidden' : ''}>
        <div class="field"><label class="visually-hidden" for="${id}">${title} — новый пункт</label>
        <input id="${id}" data-draft="${id}" maxlength="120" value="${escape(draft[id])}" placeholder="Добавь пожелание" aria-describedby="${id}-error"></div>
        ${button('Добавить', 'add-wish', 'outline', '', `data-kind="${kind}"`)}
      </div>
      <p class="error" id="${id}-error" hidden>Введи пожелание.</p>
      <p class="helper" data-limit tabindex="-1" ${list.length < 10 ? 'hidden' : ''}>Добавлено 10 пунктов. Удали один, чтобы добавить новый.</p>
    </section>`;
  }
  function personal(draft, hidden = false) {
    return `<div class="person-form" id="personal" ${hidden ? 'hidden' : ''}>
      ${inputField('name', 'Твоё имя', draft.name, 'autocomplete="name" maxlength="80" required')}
      ${wishEditor(draft, 'want', 'Хочу получить')}
      ${wishEditor(draft, 'avoid', 'Не хочу получить')}
    </div>`;
  }
  function create() {
    const draft = page.draft;
    const choices = [
      ['1000', '1 000 ₽'],
      ['1500', '1 500 ₽'],
      ['2000', '2 000 ₽'],
      ['custom', 'Своя сумма'],
      ['none', 'Без лимита'],
    ];
    return `<div class="heading"><h1 id="page-title" tabindex="-1">Создать игру</h1></div>
      <form class="form" novalidate>
        <p class="error" id="form-error" tabindex="-1" hidden></p>
        ${inputField('title', 'Название игры', draft.title, 'maxlength="80" placeholder="Например, Семейный обмен" required')}
        <fieldset><legend>Бюджет подарка</legend><div class="choices">
        ${choices.map(([value, label]) => `<label class="choice"><input type="radio" name="budget" value="${value}" ${draft.budget === value ? 'checked' : ''}>${label}</label>`).join('')}
        </div><div class="custom" id="custom-box" ${draft.budget === 'custom' ? '' : 'hidden'}>
          ${inputField('custom', 'Сумма в рублях', draft.custom, 'inputmode="numeric" maxlength="6" placeholder="1 500"')}
        </div></fieldset>
        ${inputField('date', 'Дата обмена', draft.date, `type="date" min="${today()}" required`, 'День вручения подарков.')}
        <label class="switch-line" for="participates">Я участвую<input id="participates" class="switch" type="checkbox" role="switch" ${draft.participates ? 'checked' : ''}></label>
        ${personal(draft, !draft.participates)}
        <div class="actions">${button(draft.busy ? busyLabel('Создаём игру…') : 'Создать игру', 'submit', 'primary', '', draft.busy ? 'disabled' : '')}
        ${button('Отменить', 'back', 'text')}</div>
      </form>`;
  }
  function codeEntry() {
    return `<h1 id="page-title" tabindex="-1">Войти по коду</h1>
      <p class="intro">Код можно найти в приглашении организатора.</p>
      <form class="form" novalidate>
        ${inputField('code', 'Код игры', page.draft.code, 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="1234" required')}
        <div class="actions">${button(page.draft.busy ? busyLabel('Ищем игру…') : 'Найти игру', 'submit', 'primary', '', page.draft.busy ? 'disabled' : '')}</div>
      </form>`;
  }
  function entry(game, direct = false) {
    if (!game) return go('missing', {}, direct);
    if (hasMember(game) || canManage(game)) return openGame(game.id, direct);
    if (game.phase !== 'open') return go('closed', { id: game.id }, direct);
    go('join', { id: game.id, draft: freshDraft(game) }, direct);
  }
  async function openGame(code, replace = false) {
    const ticket = revision;
    try {
      const game = await loadGame(code);
      if (ticket !== revision) return;
      details.set(game.id, game);
      go('game', { id: game.id }, replace);
    } catch (error) {
      if (ticket === revision) sayError(error.message);
    }
  }
  function sayError(message) {
    const element = node('#request-error');
    if (element) {
      element.textContent = message;
      element.hidden = false;
    }
    say(message);
  }
  function join(game, self = false) {
    return `${heading(game)}
      <form class="form" novalidate>
        <p class="error" id="form-error" tabindex="-1" hidden></p>
        ${personal(page.draft)}
        <div class="actions">${button(page.draft.busy ? busyLabel('Вступаем…') : self ? 'Участвовать' : 'Вступить', 'submit', 'primary', '', page.draft.busy ? 'disabled' : '')}</div>
      </form>`;
  }
  function people(game) {
    return game.members.length
      ? `<ul class="people">${game.members
          .map(
            (member) => `<li class="person">
      <span class="avatar" aria-hidden="true">${escape(Array.from(member.name)[0]?.toLocaleUpperCase('ru') || '·')}</span>
      <span class="person-name">${escape(member.name)}</span>${member.self ? '<small>Это ты</small>' : member.joined ? '' : '<small>Ждём</small>'}
    </li>`
          )
          .join('')}</ul>`
      : '<p class="remark">Пока никто не вступил.</p>';
  }
  function members(game) {
    return `<section class="section" aria-label="Список участников">
      <div class="section-head"><h2>Участники</h2><small>${game.members.length}</small></div>
      ${people(game)}</section>`;
  }
  function gameTag(title, value, variant, first = false) {
    const isCode = variant === 'code';
    const snow = isCode
      ? [
          [63, 17, 11, 12, 34, -8],
          [73, 11, 8, -14, -32, 19],
          [83, 22, 14, 23, 20, -37],
          [93, 14, 10, 11, -18, 27],
          [75, 87, 9, 16, 30, 19],
          [93, 89, 12, -9, -22, 35],
        ]
      : [
          [66, 19, 16, 12, 34, -8],
          [76, 12, 8, -14, -32, 19],
          [83, 22, 12, 23, 20, -37],
          [93, 24, 22, 11, -18, 27],
          [84, 53, 14, 17, 40, -12],
          [92, 73, 11, -9, -22, 35],
          [74, 76, 8, 16, 30, 19],
        ];
    const artwork = `
      <span class="tag-loop game-tag-loop" aria-hidden="true"></span>
      <span class="game-tag-paper" aria-hidden="true"></span>
      <span class="game-tag-eye" aria-hidden="true"></span>
      <span class="tag-loop game-tag-loop front" aria-hidden="true"></span>
      ${tagSnow(snow)}`;
    if (isCode) {
      const code = String(value);
      const displayedCode = code.length === 6 ? `${code.slice(0, 3)}\u2009${code.slice(3)}` : code;
      const copyLabel = `Скопировать код приглашения ${Array.from(code).join(' ')}`;
      return `<button type="button" class="game-tag code-tag" data-act="copy" aria-label="${escape(copyLabel)}">
        ${artwork}
        <span class="kicker">${title}</span>
        <strong class="game-tag-value od-nowrap">${escape(displayedCode)}</strong>
        <span class="code-copy-action">
          ${icon('copy')}
          <span data-copy-label>Скопировать</span>
        </span>
      </button>`;
    }
    return `<div class="game-tag result-tag${first ? ' first' : ''}">
      ${artwork}
      <h2 class="kicker">${title}</h2>
      <strong class="game-tag-value recipient">${escape(value)}</strong>
    </div>`;
  }
  function invitationTag(game) {
    return `<div class="invite-tag">
      ${gameTag('Код приглашения', game.code, 'code')}
    </div>`;
  }
  function controls(game) {
    const host = canManage(game);
    return `<div class="game-actions">
      <div class="actions">
        ${game.canDraw ? button('Распределить подарки', 'confirm', 'outline', 'gift', 'id="draw"') : ''}
        ${button('Поделиться приглашением', 'share', host ? 'primary' : 'outline', 'share', 'id="share"')}
      </div>
      ${host ? invitationTag(game) : ''}
      ${host && !hasMember(game) ? `<div class="actions inline-invite">${button('Я тоже участвую', 'self', 'text', '', 'id="self"')}</div>` : ''}
      ${host && !game.canDraw ? '<p class="remark">Для жеребьёвки нужно минимум три человека</p>' : ''}
      <p class="error" id="game-error" aria-live="polite" hidden></p>
    </div>`;
  }
  function openGameContent(game) {
    return canManage(game) ? `${controls(game)}${members(game)}` : `${members(game)}${controls(game)}`;
  }
  function result(game) {
    const member = game.recipient;
    if (!member?.name) return '';
    const key = `${game.id}:${actor.id}`;
    const first = !handledResults.has(key);
    handledResults.add(key);
    if (first) putLocal('santa-seen-results', [...handledResults]);
    const lists = [
      [member.wants, 'Хочет получить'],
      [member.avoids, 'Не хочет получить'],
    ];
    return `<section aria-label="Личный результат">
      ${gameTag('Твой получатель', member.name, 'result', first)}
      <div class="result-wishes">${
        lists.some(([items]) => items.length)
          ? lists
              .filter(([items]) => items.length)
              .map(
                ([items, title]) =>
                  `<div><h3>${title}</h3><ul class="result-list">${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul></div>`
              )
              .join('')
          : '<p class="muted">Пожеланий пока нет</p>'
      }</div>
    </section>`;
  }
  function gameScreen(game) {
    if (game.phase !== 'open')
      return `${heading(game, status(game))}${result(game)}${members(game)}`;
    return `${heading(game, status(game))}<div id="game-live">${openGameContent(game)}</div>`;
  }
  function notice(title, text, action = '') {
    return `<h1 id="page-title" tabindex="-1">${title}</h1><p class="intro">${text}</p>${action}`;
  }
  function pageContent() {
    const game = currentGame();
    switch (page.name) {
      case 'loading':
        return notice('Тайный Дед Мороз', 'Открываем игры…');
      case 'error':
        return notice(
          'Не удалось открыть приложение',
          'Проверь соединение и попробуй снова.',
          button('Повторить', 'retry')
        );
      case 'home':
        return home();
      case 'help':
        return help();
      case 'create':
        return create();
      case 'code':
        return codeEntry();
      case 'join':
        return join(game);
      case 'self':
        return join(game, true);
      case 'game':
        return gameScreen(game);
      case 'closed':
        return `${heading(game, 'Вступление закрыто')}<p class="intro">${game.legacy ? 'Для старой игры попроси администратора подтвердить твоё место.' : 'Организатор уже распределил подарки.'}</p>${button('К моим играм', 'home')}`;
      case 'outside':
        return notice(
          'Тайный Дед Мороз',
          'Открой мини-приложение из чата с ботом или по ссылке-приглашению.',
          outsideLink()
        );
      default:
        return notice(
          'Игра не найдена',
          'Попроси организатора прислать новое приглашение.',
          button('Войти по коду', 'code')
        );
    }
  }
  function render() {
    header.innerHTML = nav();
    scroller.innerHTML = '<p class="error" id="request-error" hidden></p>' + pageContent();
    if (page.draft?.errors) {
      for (const [id, message] of Object.entries(page.draft.errors)) showError(id, message);
    }
    scroller.scrollTop = page.top || 0;
    (page.focus
      ? document.getElementById(page.focus) || node('#page-title')
      : node('#page-title')
    )?.focus({ preventScroll: true });
    applySnow();
    if (['loading', 'outside', 'error', 'home'].includes(page.name)) telegram?.BackButton?.hide();
    else telegram?.BackButton?.show();
    if (page.name === 'home') void tick();
  }
  function refreshGame() {
    const game = currentGame();
    if (!game || page.name !== 'game') return;
    const live = node('#game-live');
    if (!live || game.phase !== 'open') {
      page.top = 0;
      render();
      if (game.phase === 'drawn') say('Жеребьёвка проведена');
      return;
    }
    const active = document.activeElement;
    const focusedId = active?.id;
    const action = active?.dataset.act;
    live.innerHTML = openGameContent(game);
    if (live.contains(document.activeElement) || dialog.open || !action) return;
    (focusedId ? document.getElementById(focusedId) : node(`[data-act="${action}"]`, live))?.focus({
      preventScroll: true,
    });
  }
  function showError(id, message = '') {
    const error = document.getElementById(`${id}-error`);
    const input = document.getElementById(id);
    if (error) {
      error.textContent = message;
      error.hidden = !message;
    }
    if (input) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    if (page.draft?.errors) {
      if (message) page.draft.errors[id] = message;
      else delete page.draft.errors[id];
    }
  }
  function validate(id) {
    const draft = page.draft;
    if (id === 'title' && !draft.title.trim()) return 'Введи название игры.';
    if (id === 'date' && !draft.date) return 'Выбери дату обмена.';
    if (id === 'date' && draft.date < today()) return 'Выбери сегодняшнюю или будущую дату.';
    if (
      id === 'custom' &&
      draft.budget === 'custom' &&
      !/^[1-9]\d{0,5}$/.test(draft.custom.replace(/\s/g, ''))
    )
      return 'Введи сумму от 1 до 999 999 ₽.';
    if (id === 'name' && !draft.name.trim()) return 'Введи своё имя.';
    if (id === 'code' && !gameCodePattern.test(draft.code))
      return 'Введи четырёхзначный код или код из старого приглашения.';
    return '';
  }
  function updateWish(kind, focusIndex) {
    const draft = page.draft;
    const area = node(`[data-wishes="${kind}"]`);
    const list = draft[kind];
    const id = kind === 'want' ? 'wishWant' : 'wishAvoid';
    const input = document.getElementById(id);
    node('[data-items]', area).innerHTML = wishRows(list, kind);
    node('[data-count]', area).textContent = `${list.length} из 10`;
    node('[data-empty]', area).hidden = list.length > 0;
    node('.wish-add', area).hidden = list.length >= 10;
    const limit = node('[data-limit]', area);
    limit.hidden = list.length < 10;
    input.value = draft[id];
    showError(id);
    const focusTarget =
      list.length >= 10
        ? limit
        : focusIndex === undefined || !list.length
          ? input
          : node(`[data-index="${Math.min(focusIndex, list.length - 1)}"]`, area);
    focusTarget?.focus({ preventScroll: true });
  }
  function addWish(kind) {
    const draft = page.draft;
    const id = kind === 'want' ? 'wishWant' : 'wishAvoid';
    const value = draft[id].trim();
    if (draft[kind].length >= 10) return;
    if (!value) {
      showError(id, 'Введи пожелание.');
      document.getElementById(id).focus();
      return;
    }
    draft[kind].push(value);
    draft[id] = '';
    updateWish(kind);
    saveDraft();
    say(`Пункт добавлен. ${draft[kind].length} из 10.`);
  }
  function toggleBusy(draft, busy, label) {
    draft.busy = busy;
    const control = node('[data-act="submit"]');
    if (!control) return;
    control.disabled = busy;
    control.innerHTML = busy ? busyLabel(label) : label;
    control.setAttribute('aria-busy', String(busy));
  }
  async function preview(code) {
    const game = normalize(await api('games/' + code + '/preview'));
    details.set(game.id, game);
    return game;
  }
  function wishPayload(draft) {
    const list = (items, pending) =>
      pending.trim() && items.length < 10 ? [...items, pending.trim()] : items;
    return { wants: list(draft.want, draft.wishWant), avoids: list(draft.avoid, draft.wishAvoid) };
  }
  function commitCreate(draft) {
    const budget =
      draft.budget === 'none'
        ? null
        : Number(draft.budget === 'custom' ? draft.custom.replace(/\s/g, '') : draft.budget);
    return api('games', {
      request: draft.request,
      name: draft.title,
      date: draft.date,
      budget,
      play: draft.participates,
      alias: draft.name,
      ...wishPayload(draft),
    });
  }
  function commitJoin(game, draft) {
    return api('games/' + game.code + '/join', { name: draft.name, ...wishPayload(draft) });
  }
  function requestDrawNotifications() {
    if (
      local ||
      writeAccessRequested ||
      telegram?.initDataUnsafe?.user?.allows_write_to_pm ||
      !telegram?.isVersionAtLeast?.('6.9')
    ) return;
    writeAccessRequested = true;
    telegram.requestWriteAccess?.();
  }
  async function submit() {
    const draft = page.draft;
    if (!draft || draft.busy) return;
    const mode = page.name;
    const fields =
      mode === 'code'
        ? ['code']
        : mode === 'create'
          ? [
              'title',
              'date',
              ...(draft.budget === 'custom' ? ['custom'] : []),
              ...(draft.participates ? ['name'] : []),
            ]
          : ['name'];
    const errors = fields.filter((id) => {
      const message = validate(id);
      showError(id, message);
      return message;
    });
    const summary = node('#form-error');
    if (summary) {
      summary.hidden = errors.length < 2;
      if (errors.length > 1) {
        const labels = {
          title: 'Название игры',
          date: 'Дата обмена',
          custom: 'Сумма в рублях',
          name: 'Твоё имя',
        };
        summary.innerHTML = `Проверь поля: ${errors.map((id) => `<a href="#${id}" data-act="field" data-id="${id}">${labels[id]}</a>`).join(', ')}.`;
      }
    }
    if (errors.length) {
      document.getElementById(errors[0]).focus();
      return;
    }
    const ticket = revision;
    const submitted = structuredClone(draft);
    toggleBusy(
      draft,
      true,
      mode === 'code' ? 'Ищем игру…' : mode === 'create' ? 'Создаём игру…' : 'Вступаем…'
    );
    try {
      if (mode === 'code') {
        const game = await preview(submitted.code);
        if (ticket === revision && draft.code === submitted.code) await entry(game);
        return;
      }
      const game = normalize(
        await (mode === 'create' ? commitCreate(submitted) : commitJoin(currentGame(), submitted))
      );
      if (mode === 'create') {
        putLocal(draftKey(), null);
        putLocal('santa-draft-' + (local ? 'demo-' : 'tg-') + actor.id, null);
      }
      if (ticket === revision) {
        details.set(game.id, game);
        await openGame(game.id, true);
        if (game.joined && game.phase === 'open') requestDrawNotifications();
      }
    } catch (error) {
      if (ticket !== revision) return;
      if (mode === 'code' && error.status === 404) {
        showError('code', 'Игра не найдена. Проверь код и попробуй снова.');
        node('#code').focus();
      } else {
        const summary = node('#form-error');
        if (summary) {
          summary.textContent = error.message;
          summary.hidden = false;
        } else sayError(error.message);
      }
    } finally {
      if (ticket === revision)
        toggleBusy(
          draft,
          false,
          mode === 'code'
            ? 'Найти игру'
            : mode === 'create'
              ? 'Создать игру'
              : mode === 'self'
                ? 'Участвовать'
                : 'Вступить'
        );
      else draft.busy = false;
    }
  }
  function invitationURL(game) {
    return local
      ? location.origin + '/?join=' + game.code
      : info.inviteBase
        ? info.inviteBase + game.code
        : '';
  }
  function showModal(content, state, trigger) {
    modalState = { ...state, triggerId: trigger?.id || '', triggerAction: trigger?.dataset.act };
    dialog.innerHTML = content;
    dialog.showModal();
  }
  function share(game, trigger) {
    const url = invitationURL(game);
    if (!url) {
      sayError('Ссылка пока недоступна. Скопируй код игры.');
      return;
    }
    const message = `Вступай в игру «${game.name}». Код приглашения: ${game.code}.`;
    const target = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(message)}`;
    showModal(
      `
      <h2 id="modal-title">Приглашение</h2>
      <p class="muted small">Отправь ссылку или код тем, кого ждёшь в игре.</p>
      ${invitationTag(game)}
      <div class="actions">
        <a class="btn primary" href="${escape(target)}" target="_blank" rel="noopener" data-act="telegram-link">${telegramIcon('share')}Отправить в Telegram</a>
        ${button('Скопировать ссылку', 'copy-link', 'outline', 'copy')}
        <a class="btn text" href="${escape(url)}" target="_blank" rel="noopener">Открыть приглашение</a>
        ${button('Закрыть', 'close', 'text')}
      </div>
      <p class="error" id="share-error" hidden></p>`,
      { kind: 'share', gameId: game.id },
      trigger
    );
    dialog.dataset.url = url;
  }
  function signature(game) {
    return JSON.stringify(game.members);
  }
  function confirmContent(game, changed = false, pending = false) {
    return `<h2 id="modal-title">Все присоединились?</h2>
      <p>Участников в игре — ${game.members.length}.</p>
      <p>После жеребьёвки к игре больше нельзя будет присоединиться.</p>
      ${changed ? `<p class="error" role="status">Состав изменился. Проверь список и подтверди заново.</p>${people(game)}` : ''}
      <p class="error" id="draw-error" hidden></p>
      <div class="actions">
        ${button('Распределить подарки', 'draw', 'primary', '', `id="confirm-draw" ${!game.canDraw || pending ? 'disabled' : ''}`)}
        ${button('Отмена', 'close', 'text', '', 'autofocus')}
      </div>`;
  }
  function confirm(game, trigger) {
    if (!game.canDraw) return;
    showModal(
      confirmContent(game),
      { kind: 'draw', gameId: game.id, signature: signature(game) },
      trigger
    );
  }
  async function executeDraw() {
    const game = currentGame();
    const confirmation = modalState;
    if (
      !game?.canDraw ||
      confirmation?.kind !== 'draw' ||
      confirmation.gameId !== game.id ||
      confirmation.pending
    ) return;
    if (confirmation.signature !== signature(game)) {
      refreshModal();
      return;
    }
    confirmation.pending = true;
    const control = node('#confirm-draw', dialog);
    control.disabled = true;
    control.innerHTML = busyLabel('Распределяем…');
    try {
      await api('games/' + game.code + '/draw', { count: game.members.length });
      if (modalState === confirmation && dialog.open) {
        confirmation.success = true;
        dialog.close();
      }
      await refreshCurrentGame();
    } catch (error) {
      if (modalState !== confirmation) return;
      if (error.status === 409) await refreshCurrentGame().catch(() => undefined);
      if (modalState === confirmation && dialog.open) {
        const label = node('#draw-error', dialog);
        if (label) {
          label.textContent = error.message;
          label.hidden = false;
        }
      }
    } finally {
      confirmation.pending = false;
      if (modalState === confirmation) {
        const button = node('#confirm-draw', dialog);
        if (button) {
          button.disabled = !currentGame()?.canDraw;
          button.textContent = 'Распределить подарки';
        }
      }
    }
  }
  async function writeClipboard(value, container) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return;
      } catch {
        // Some Telegram clients expose the clipboard API but reject writes.
      }
    }
    const focused = document.activeElement;
    const input = document.createElement('textarea');
    input.value = value;
    input.readOnly = true;
    input.className = 'visually-hidden';
    container.append(input);
    try {
      input.select();
      input.setSelectionRange(0, value.length);
      if (!document.execCommand('copy')) throw new Error('clipboard');
    } finally {
      input.remove();
      focused?.focus({ preventScroll: true });
    }
  }
  async function copy(value, target) {
    const modal = target.closest('dialog');
    const message = modal ? node('#share-error', modal) : node('#game-error');
    const done = target.dataset.act === 'copy-link' ? 'Ссылка скопирована' : 'Код скопирован';
    const feedbackDuration = 2400;
    try {
      await writeClipboard(value, modal || app);
      if (message) message.hidden = true;
      const feedback = node('[data-copy-label]', target) || target;
      const previous = copyResets.get(target);
      const label = previous?.label ?? feedback.innerHTML;
      feedback.textContent = done;
      target.dataset.copied = 'true';
      say(done);
      if (!modal) {
        copyToast.textContent = done;
        copyToast.hidden = false;
        clearTimeout(copyToastTimer);
        copyToastTimer = setTimeout(() => { copyToast.hidden = true; }, feedbackDuration);
      }
      clearTimeout(previous?.timer);
      const timer = setTimeout(() => {
        feedback.innerHTML = label;
        delete target.dataset.copied;
        copyResets.delete(target);
      }, feedbackDuration);
      copyResets.set(target, { label, timer });
    } catch {
      if (!message) return;
      message.hidden = false;
      message.textContent = `Не удалось скопировать. ${value}`;
      message.classList.add('invite-link');
    }
  }
  function onClick(event) {
    const target = event.target.closest('[data-act]');
    if (!target || target.disabled) return;
    const game = currentGame();
    const kind = target.dataset.kind;
    switch (target.dataset.act) {
      case 'home':
        trail = [];
        go('home', {}, true);
        void tick();
        break;
      case 'retry':
        location.reload();
        break;
      case 'back':
        back();
        break;
      case 'close':
        dialog.close();
        break;
      case 'help':
        if (page.name !== 'help') go('help');
        break;
      case 'snow':
        snowEnabled = !snowEnabled;
        putLocal('santa-snow', snowEnabled);
        applySnow();
        break;
      case 'create':
        go('create', { draft: createDraft() });
        break;
      case 'code':
        go('code', { draft: { code: '', errors: {}, busy: false } });
        break;
      case 'game':
        void openGame(target.dataset.id);
        break;
      case 'self':
        go('self', { id: game.id, draft: freshDraft(game) });
        break;
      case 'submit':
        void submit();
        break;
      case 'add-wish':
        addWish(kind);
        break;
      case 'remove-wish':
        page.draft[kind].splice(Number(target.dataset.index), 1);
        updateWish(kind, Number(target.dataset.index));
        saveDraft();
        say(`Пункт удалён. ${page.draft[kind].length} из 10.`);
        break;
      case 'share':
        if (game.phase === 'open') share(game, target);
        break;
      case 'telegram-link':
        if (telegram?.openTelegramLink && signed) {
          event.preventDefault();
          telegram.openTelegramLink(target.href);
        }
        break;
      case 'copy':
        copy(game.code, target);
        break;
      case 'copy-link':
        copy(dialog.dataset.url, target);
        break;
      case 'confirm':
        confirm(game, target);
        break;
      case 'draw':
        void executeDraw();
        break;
      case 'field':
        event.preventDefault();
        document.getElementById(target.dataset.id)?.focus();
        break;
    }
  }
  function refreshModal() {
    if (!modalState || !dialog.open) return;
    const game = currentGame();
    if (!game || game.phase === 'drawn') {
      dialog.close();
      return;
    }
    if (modalState.kind !== 'draw' || modalState.signature === signature(game)) return;
    modalState.signature = signature(game);
    dialog.innerHTML = confirmContent(game, true, modalState.pending);
    node('[autofocus]', dialog)?.focus({ preventScroll: true });
  }
  async function refreshCurrentGame() {
    const game = currentGame();
    if (page.name !== 'game' || !game) return;
    const ticket = revision;
    const updated = await loadGame(game.code);
    if (
      ticket !== revision ||
      currentGame() !== game ||
      JSON.stringify(game) === JSON.stringify(updated)
    )
      return;
    details.set(game.id, updated);
    refreshModal();
    refreshGame();
  }

  async function tick() {
    if (!actor || polling || document.hidden || !['home', 'game'].includes(page.name)) return;
    polling = true;
    const ticket = revision;
    try {
      if (page.name === 'home') {
        const updated = (await api('games')).map(normalize);
        if (ticket === revision && JSON.stringify(games) !== JSON.stringify(updated)) {
          games = updated;
          page.top = scroller.scrollTop;
          page.focus = document.activeElement?.id;
          render();
        }
      } else await refreshCurrentGame();
    } catch {
      // Keep the current screen visible and retry on the next poll.
    } finally {
      polling = false;
    }
  }

  app.addEventListener('click', onClick);
  dialog.addEventListener('click', onClick);
  dialog.addEventListener('close', () => {
    const state = modalState;
    modalState = null;
    if (!state || state.success) return;
    const trigger =
      (state.triggerId ? document.getElementById(state.triggerId) : null) ||
      (state.triggerAction ? node(`[data-act="${state.triggerAction}"]`) : null) ||
      node('#page-title');
    trigger?.focus({ preventScroll: true });
  });
  app.addEventListener('input', (event) => {
    const { target } = event;
    const key = target.dataset.draft;
    if (!page.draft || !key) return;
    if (key === 'code') target.value = target.value.replace(/\D/g, '').slice(0, 6);
    page.draft[key] = target.value;
    if (target.hasAttribute('aria-invalid')) showError(key);
    saveDraft();
  });
  app.addEventListener('change', (event) => {
    const { target } = event;
    if (target.id === 'identity' && local) {
      putLocal('santa-demo-user', Number(target.value));
      location.reload();
      return;
    }
    if (page.name !== 'create') return;
    if (target.name === 'budget') {
      page.draft.budget = target.value;
      node('#custom-box').hidden = target.value !== 'custom';
      if (target.value !== 'custom') showError('custom');
    }
    if (target.id === 'participates') {
      page.draft.participates = target.checked;
      node('#personal').hidden = !target.checked;
      if (!target.checked) showError('name');
    }
    saveDraft();
  });
  app.addEventListener('focusin', updateKeyboardControls);
  app.addEventListener('focusout', (event) => {
    requestAnimationFrame(updateKeyboardControls);
    const id = event.target.dataset.draft;
    if (!page.draft || !id || page.draft.busy) return;
    if (id === 'code' || id.startsWith('wish')) return;
    showError(id, validate(id));
  });
  keyboardDone.addEventListener('pointerdown', (event) => event.preventDefault());
  keyboardDone.addEventListener('click', () => {
    document.activeElement?.blur();
    keyboardDone.hidden = true;
  });
  app.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  app.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Enter' ||
      event.isComposing ||
      event.target.tagName !== 'INPUT' ||
      !event.target.dataset.draft
    )
      return;
    event.preventDefault();
    if (event.target.id === 'wishWant') addWish('want');
    else if (event.target.id === 'wishAvoid') addWish('avoid');
    else submit();
  });
  document.addEventListener('visibilitychange', () => void tick());
  window.addEventListener('resize', applyViewport);
  window.visualViewport?.addEventListener('resize', applyViewport);
  window.visualViewport?.addEventListener('scroll', updateKeyboardControls);
  telegram?.BackButton?.onClick(back);
  telegram?.onEvent?.('viewportChanged', applyViewport);
  telegram?.onEvent?.('safeAreaChanged', applyViewport);
  telegram?.onEvent?.('contentSafeAreaChanged', applyViewport);
  telegram?.ready?.();
  telegram?.expand?.();
  applyViewport();
  app.insertAdjacentHTML('afterbegin', snowfall());
  async function init() {
    render();
    if (!local && !signed) {
      info = await api('info');
      go('outside', {}, true);
      return;
    }
    const [appInfo, currentActor, availableGames] = await Promise.all([
      api('info'),
      api('me'),
      api('games'),
    ]);
    info = appInfo;
    actor = currentActor;
    games = availableGames.map(normalize);
    const code =
      query.get('join') ||
      query.get('invite') ||
      query.get('startapp') ||
      query.get('tgWebAppStartParam') ||
      telegram?.initDataUnsafe?.start_param;
    if (!code) {
      go('home', {}, true);
      return;
    }
    if (!gameCodePattern.test(code)) {
      go('missing', {}, true);
      return;
    }
    try {
      await entry(await preview(code), true);
    } catch (error) {
      if (error.status === 404) go('missing', {}, true);
      else throw error;
    }
  }
  void init().catch((error) => {
    go('error', {}, true);
    sayError(error.message);
  });
  setInterval(() => void tick(), 4000);
})();

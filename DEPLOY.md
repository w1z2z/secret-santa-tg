# Запуск в Dokploy

Создайте проект и в нём один ресурс **Docker Compose**. Compose соберёт `bot` (Telegram-бот, страница Mini App и HTTP API) и запустит `db` (MongoDB с постоянным томом `mongo_data`). Бот подключается к MongoDB по имени `db`. Имеющийся SOCKS5-прокси обслуживает исходящие запросы бота к Telegram.

1. Загрузите текущую версию проекта в свой Git-репозиторий, включая `api/`, `mini-app/`, Dockerfile и lock-файл. Секреты из локального `.env` вводятся в панели.
2. Для бесплатного адреса зарегистрируйте свободное имя в [Duck DNS](https://www.duckdns.org/) и укажите публичный IPv4 сервера. Для HTTPS через Dokploy откройте входящие TCP-порты 80 и 443.
3. В проекте Dokploy создайте ресурс **Docker Compose**, выберите репозиторий и ветку с загруженными файлами. Выберите режим **Docker Compose**, путь `./docker-compose.yml`. Файл `docker-compose.override.yml` используется при локальном запуске для доступа с компьютера.
4. В **Environment** заполните значения по образцу ниже. Для новой базы придумайте пароль. Compose сформирует строку подключения самостоятельно.

```dotenv
TG_TOKEN=<токен от BotFather>
MINI_APP_URL=https://<ваше-имя>.duckdns.org
TELEGRAM_PROXY_URL=socks5h://<логин>:<пароль>@<хост-прокси>:<порт>
MONGO_USERNAME=admin
MONGO_PASSWORD=<новый случайный пароль MongoDB>
MONGO_DATABASE=secret-santa
```

Для SOCKS5 без авторизации используйте `socks5h://хост:порт`. Спецсимволы в логине и пароле прокси указывайте в URL-кодировке, например `@` как `%40`. Значение `socks5h` передаёт разрешение имени Telegram прокси-серверу.

5. В **Domains → Add Domain** укажите полученный хост без `https://`, сервис `bot`, порт контейнера `5174` и путь `/`. Включите HTTPS и выберите Let’s Encrypt.
6. Если локально работает бот с тем же токеном, остановите его. Нажмите **Deploy**. В логах `bot` появятся строки «MongoDB подключена» и «HTTP API готов. Подключение к Telegram: SOCKS5». В Telegram отправьте `/start`, нажмите «Открыть приложение» и создайте игру.

Повторный Deploy использует тот же том с играми. Если переносите существующие данные, сначала сделайте резервную копию и проверьте перенос по инструкции в [руководстве проекта](readme.md#старые-игры).

## Ручной запуск на VPS через SSH

Для текущей Mini App в `.env` задайте `MINI_APP_URL` с постоянным HTTPS-доменом. Reverse proxy должен направлять и страницу, и `/api/` на `127.0.0.1:5174` (или APP_PORT). Перед первым переключением сохраните копию базы, проверьте `npm run legacy -- audit` на копии и остановите прежние процессы polling. Порядок переноса, проверки и отката описан в [руководстве проекта](readme.md).


## 📋 Быстрый деплой

### 1. Локально (на вашем компьютере)

```bash
# Проверить изменения
git status

# Добавить все изменения
git add .

# Закоммитить
git commit -m "Описание изменений"

# Запушить на сервер
git push
```

### 2. На VPS (через SSH)

```bash
# Перейти в директорию проекта
cd /bots/secret-santa-tg

# Получить обновления
git pull

# Пересобрать образ бота
docker compose build bot

# Перезапустить только контейнер бота (БД не трогаем!)
docker compose up -d bot

# Проверить статус
docker compose ps

# Смотреть логи в реальном времени
docker compose logs -f bot
```

### ⚡ Все в одной команде

```bash
cd /bots/secret-santa-tg && git pull && docker compose build bot && docker compose up -d bot && docker compose logs -f bot
```

---

## 🔄 Откат изменений (если что-то пошло не так)

```bash
# Найти предыдущий коммит
git log --oneline

# Откатиться на предыдущий коммит
git checkout <hash-коммита>

# Пересобрать и перезапустить
docker compose build bot
docker compose up -d bot
```

---

## ⚙️ Отличия локальной разработки и продакшена

### 🔧 Переменные окружения (.env)

#### Локальная разработка

```env
# Бот
TG_TOKEN=your_dev_bot_token_here

# MongoDB
MONGO_HOST=localhost
MONGO_PORT=27017
MONGO_USERNAME=your_username
MONGO_PASSWORD=your_password
MONGO_DATABASE=secret-santa
MONGO_URI=
```

#### Продакшен (VPS)

```env
# Бот
TG_TOKEN=your_production_bot_token_here

# MongoDB
MONGO_HOST=db
MONGO_PORT=27017
MONGO_USERNAME=your_username
MONGO_PASSWORD=your_password
MONGO_DATABASE=secret-santa
MONGO_URI=
```

### 📝 Ключевые отличия:

1. **`MONGO_HOST`**:
   - **Локально**: `localhost` (подключение к локальной БД)
   - **Продакшен**: `db` (имя сервиса в docker-compose, контейнеры общаются через внутреннюю сеть)

2. **`TG_TOKEN`**:
   - **Локально**: токен тестового бота (для разработки)
   - **Продакшен**: токен продакшен бота (для реальных пользователей)
   - ⚠️ **ВАЖНО**: Убедитесь что используете правильный токен для каждой среды!

3. **`MONGO_URI`**:
   - Оставьте пустым, чтобы приложение само подставило адрес, имя базы, логин и пароль.

### 🐳 Docker Compose

В продакшене используется `docker compose` (через пробел, без дефиса), где:
- Сервис `db` - MongoDB контейнер
- Сервис `bot` - контейнер с ботом
- Оба сервиса находятся в одной сети `secret-santa-network`
- Бот подключается к БД по имени сервиса `db`, а не по `localhost`

---

## 🛠️ Первоначальная настройка на VPS

### 1. Клонировать репозиторий

```bash
git clone <your-repo-url> /bots/secret-santa-tg
cd /bots/secret-santa-tg
```

### 2. Создать `.env` файл

```bash
cp .env.example .env  # или создать вручную
nano .env
```

### 3. Заполнить переменные окружения

Убедитесь что указаны:
- ✅ `TG_TOKEN` - токен продакшен бота
- ✅ `MONGO_HOST=db` (не localhost!)
- ✅ `MONGO_URI=` для встроенной базы Compose
- ✅ Остальные переменные для MongoDB

### 4. Запустить всё

```bash
# Запустить БД и бота
docker compose up -d

# Проверить что всё запустилось
docker compose ps

# Смотреть логи
docker compose logs -f
```

---

## 📊 Полезные команды

### Просмотр логов

```bash
# Все логи
docker compose logs -f

# Только бот
docker compose logs -f bot

# Только БД
docker compose logs -f db

# Последние 100 строк
docker compose logs --tail=100 bot
```

### Управление контейнерами

```bash
# Остановить всё
docker compose down

# Остановить только бота (БД продолжит работать)
docker compose stop bot

# Запустить только бота
docker compose start bot

# Перезапустить только бота
docker compose restart bot

# Статус контейнеров
docker compose ps
```

### Работа с БД

```bash
# Подключиться к MongoDB контейнеру
docker compose exec db mongosh -u $MONGO_USERNAME -p $MONGO_PASSWORD

# Бэкап БД
docker compose exec db mongodump --out /data/backup --username $MONGO_USERNAME --password $MONGO_PASSWORD

# Восстановление БД из бэкапа
docker compose exec db mongorestore /data/backup --username $MONGO_USERNAME --password $MONGO_PASSWORD
```

---

## ⚠️ Важные замечания

1. **Никогда не коммитьте `.env` файл** - он должен быть в `.gitignore`
2. **БД не трогается при деплое** - обновляется только контейнер бота
3. **Токены должны быть разные** для локальной разработки и продакшена
4. **Проверяйте логи** после каждого деплоя: `docker-compose logs -f bot`
5. **Мониторьте статус**: `docker compose ps` - все сервисы должны быть `Up`

---

## 🔍 Проверка после деплоя

После успешного деплоя проверьте:

1. ✅ Контейнеры запущены: `docker compose ps`
2. ✅ Нет ошибок в логах: `docker compose logs bot`
3. ✅ Бот отвечает на команды в Telegram
4. ✅ БД доступна и работает

---

## 📞 Если что-то пошло не так

1. Проверьте логи: `docker compose logs bot`
2. Проверьте переменные окружения в `.env`
3. Убедитесь что токен правильный
4. Проверьте что `MONGO_HOST=db` (не localhost!)
5. Попробуйте откатиться на предыдущий коммит


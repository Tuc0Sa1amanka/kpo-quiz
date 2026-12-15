<div align="center">

# Quiz App

### Интерактивная платформа для создания и проведения квизов в реальном времени

Создавайте собственные викторины, приглашайте участников по коду комнаты и наблюдайте за результатами в прямом эфире.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-black?logo=socketdotio&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

[Возможности](#-возможности) · [Архитектура](#-архитектура) · [Быстрый запуск](#-быстрый-запуск) · [API](#-http-api) · [Тесты](#-тестирование)

</div>

---

## О проекте

**Quiz App** — веб-приложение для совместного проведения викторин. Организатор собирает квиз из текстовых или иллюстрированных вопросов, настраивает правила и запускает игровую комнату. Участники подключаются к ней по короткому коду, отвечают на вопросы со своих устройств и видят промежуточные и итоговые результаты.

Проект решает три основные задачи:

- избавляет организатора от ручного сбора и подсчёта ответов;
- синхронизирует ход игры для всех участников в реальном времени;
- сохраняет историю запусков, ответы и результаты в PostgreSQL.

## Возможности

### Для организатора

- Регистрация и вход с ролью `ORGANIZER`.
- Создание, редактирование и удаление квизов.
- Добавление текстовых и иллюстрированных вопросов.
- Варианты ответа с режимами `SINGLE` и `MULTIPLE`.
- Настройка времени на ответ, перемешивания вопросов и вариантов, показа правильных ответов.
- Загрузка изображений вопросов: PNG, JPEG, WEBP и GIF, до 5 МБ.
- Импорт вопросов из [Open Trivia DB](https://opentdb.com/).
- Собственные категории вопросов.
- Запуск игровой сессии и управление комнатой.
- Просмотр истории запусков и итоговой таблицы участников.

### Для участника

- Регистрация и вход с ролью `PARTICIPANT`.
- Подключение к игровой комнате по коду.
- Выбор одного или нескольких вариантов ответа — в зависимости от типа вопроса.
- Отображение таймера и результатов после вопроса.
- Просмотр итоговой таблицы и личной истории прохождений.
- Просмотр подробностей прохождения: выбранные варианты, правильность ответа и начисленные баллы.

### Игровые правила

- Состояния сессии: `PENDING` → `ACTIVE` → `FINISHED`.
- Код комнаты состоит из 6 символов; похожие символы исключены для удобства ввода.
- Повторный ответ на один вопрос не засчитывается.
- Ответ принимается только для текущего вопроса и до окончания отведённого времени.
- За неправильный ответ начисляется 0 баллов. За правильный — от 500 до 1000 баллов в зависимости от скорости ответа: чем быстрее ответ, тем выше результат.
- Игровая логика активных комнат хранится в памяти серверного процесса, а сессии, участники и ответы дополнительно записываются в базу данных.

---

## 🧰 Технологический стек

| Слой | Технологии | Назначение |
|---|---|---|
| Frontend | React 18, Vite 5 | Интерфейс организатора и участника |
| HTTP API | Node.js 22, Express 4 | REST API, авторизация, работа с квизами |
| Real-time | Socket.IO 4 | Комнаты, события игры, результаты и таблица лидеров |
| Database | PostgreSQL 16 | Пользователи, квизы, вопросы, сессии и ответы |
| ORM | Prisma 5 | Модели данных, запросы и миграции |
| Authentication | bcryptjs, JSON Web Token | Хеширование паролей и авторизация по Bearer JWT |
| External API | Open Trivia DB | Получение категорий и импорт вопросов |
| Infrastructure | Docker, Docker Compose, Nginx | Контейнеризация и раздача собранного frontend |

---

## 🏗 Архитектура

### Общая схема

```mermaid
flowchart LR
    Organizer[Организатор]
    Participant[Участник]
    subgraph Browser[Браузер]
        React[React + Vite]
        SocketClient[Socket.IO Client]
    end
    subgraph Backend[Серверное приложение]
        Express[Express REST API]
        SocketServer[Socket.IO Server]
        Auth[JWT / Auth]
        Domain[Quiz и Game Logic]
        Prisma[Prisma ORM]
    end
    DB[(PostgreSQL)]
    Trivia[Open Trivia DB]
    Uploads[(Локальное хранилище изображений)]

    Organizer --> React
    Participant --> React
    React --> Express
    SocketClient <--> SocketServer
    Express --> Auth
    Express --> Domain
    SocketServer --> Auth
    SocketServer --> Domain
    Domain --> Prisma
    Prisma <--> DB
    Domain --> Trivia
    Express --> Uploads
```

Frontend использует HTTP для операций с аккаунтом, квизами и историей, а Socket.IO — для интерактивного игрового процесса. Сервер обращается к PostgreSQL через Prisma. Внешний каталог вопросов подключён отдельно; изображения, загруженные пользователями, сохраняются в каталоге `server/uploads` и раздаются через `/uploads`.

### Как проходит игровая сессия

```mermaid
sequenceDiagram
    autonumber
    actor O as Организатор
    actor P as Участник
    participant UI as React Client
    participant S as Express / Socket.IO
    participant DB as PostgreSQL

    O->>UI: Выбирает квиз и запускает комнату
    UI->>S: organizer:create_session
    S->>DB: Проверяет квиз и создаёт QuizSession
    DB-->>S: Новая сессия
    S-->>UI: Код комнаты
    P->>UI: Вводит код комнаты и имя
    UI->>S: participant:join
    S->>DB: Создаёт Participant
    S-->>UI: participants:update
    O->>S: organizer:start_quiz
    S->>DB: Переводит сессию в ACTIVE
    S-->>UI: question:show
    P->>S: participant:answer
    S->>DB: Сохраняет Answer и score
    S-->>UI: participants:update
    S-->>UI: question:results
    S-->>UI: quiz:finished
    S->>DB: Сохраняет финальный статус и очки
```

### Жизненный цикл игровой комнаты

```mermaid
stateDiagram-v2
    [*] --> PENDING: Создана комната
    PENDING --> ACTIVE: Организатор запускает квиз
    ACTIVE --> ACTIVE: Следующий вопрос
    ACTIVE --> FINISHED: Вопросы закончились
    FINISHED --> [*]
```

### Модель данных

Основные сущности и связи Prisma:

```mermaid
erDiagram
    User ||--o{ Quiz : owns
    User ||--o{ Category : creates
    User ||--o{ Participant : joins
    Quiz ||--o{ Question : contains
    Quiz ||--o{ QuizSession : launches
    Category o|--o{ Question : labels
    Question ||--o{ AnswerOption : offers
    Question ||--o{ Answer : receives
    QuizSession ||--o{ Participant : includes
    Participant ||--o{ Answer : submits

    User {
        string id PK
        string email UK
        string passwordHash
        Role role
    }
    Quiz {
        string id PK
        string ownerId FK
        string title
        boolean shuffleQuestions
        boolean shuffleAnswers
        boolean showCorrectAnswers
        int defaultTimeLimit
    }
    Question {
        string id PK
        string quizId FK
        string categoryId FK
        QuestionType type
        AnswerMode answerMode
        string text
        int timeLimit
        int order
    }
    AnswerOption {
        string id PK
        string questionId FK
        string text
        boolean isCorrect
    }
    QuizSession {
        string id PK
        string quizId FK
        string roomCode UK
        SessionStatus status
    }
    Participant {
        string id PK
        string sessionId FK
        string userId FK
        string nickname
        int score
    }
    Answer {
        string id PK
        string participantId FK
        string questionId FK
        StringArray selectedOptionIds
        boolean isCorrect
        int pointsEarned
    }
    Category {
        string id PK
        string ownerId FK
        string name
    }
```

У пары `Participant + Question` предусмотрена уникальность ответа. Код комнаты также уникален. Участник может быть связан с аккаунтом (`userId`), а история прохождений формируется из сохранённых сессий, участников и ответов.

---

## Структура проекта

```text
kpo-quiz/
├── docker-compose.yml
├── README.md
└── quiz-app/
    ├── client/                     # React-приложение
    │   ├── public/
    │   └── src/
    │       ├── lib/                # API, авторизация, Socket.IO client
    │       ├── views/              # Экраны организатора и участника
    │       ├── App.jsx
    │       └── App.css
    └── server/                     # Node.js / Express / Socket.IO
        ├── prisma/
        │   ├── migrations/         # Миграции БД
        │   ├── schema.prisma       # Модель данных
        │   └── seed.js             # Демо-данные
        ├── src/
        │   ├── routes/             # HTTP-маршруты
        │   ├── sockets/            # Socket.IO handlers
        │   ├── trivia/             # Open Trivia DB и маппинг вопросов
        │   ├── auth.js             # JWT и middleware авторизации
        │   ├── db.js               # Prisma Client
        │   ├── quizValidation.js   # Валидация вопросов и настроек
        │   ├── rooms.js             # Игровые комнаты и подсчёт очков
        │   └── index.js             # Точка входа сервера
        ├── test/                   # Unit-тесты сервера
        ├── uploads/                # Загруженные изображения
        ├── .env.example
        └── TESTING.md
```

---

## Быстрый запуск

### Вариант 1. Docker Compose — рекомендуемый

**Требования:** установленный Docker Engine и Docker Compose.

Из корневой папки проекта выполните:

```bash
docker compose up --build
```

Compose поднимет PostgreSQL, backend и frontend. При старте backend контейнер применит Prisma migrations.

| Сервис | Адрес |
|---|---|
| Web-приложение | http://localhost:8080 |
| Backend API | http://localhost:3001 |
| Health check | http://localhost:3001/api/health |
| PostgreSQL | `localhost:5432` |

Чтобы остановить приложение:

```bash
docker compose down
```

Чтобы остановить контейнеры и удалить локальный том с данными PostgreSQL:

```bash
docker compose down -v
```

> Команда с `-v` удаляет сохранённые данные базы. Не используйте её, если хотите сохранить квизы и историю.

### Демо-аккаунт

В проекте есть seed-скрипт с организатором, категориями и демонстрационным квизом. После запуска контейнеров выполните:

```bash
docker compose exec server npm run seed
```

Данные для входа:

| Поле | Значение |
|---|---|
| Email | `demo@quiz.app` |
| Пароль | `demo1234` |
| Роль | Организатор |

Участника можно зарегистрировать через интерфейс приложения.

### Вариант 2. Локальный запуск без Docker

**Требования:** Node.js 22+, npm и установленный PostgreSQL 16.

1. Создайте базу данных `quizapp` в PostgreSQL.
2. Настройте backend:

```bash
cd quiz-app/server
cp .env.example .env
```

Укажите в `.env` параметры подключения к своей базе данных и надёжный `JWT_SECRET`:

```dotenv
DATABASE_URL="postgresql://postgres:password@localhost:5432/quizapp?schema=public"
PORT=3001
CLIENT_ORIGIN="http://localhost:5173"
JWT_SECRET="replace-with-a-long-random-secret"
```

3. Установите зависимости, сгенерируйте Prisma Client и примените миграции:

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
```

4. При необходимости создайте демо-данные и запустите backend:

```bash
npm run seed
npm run dev
```

5. В отдельном терминале запустите frontend:

```bash
cd quiz-app/client
npm ci
npm run dev
```

Откройте http://localhost:5173. По умолчанию frontend обращается к `http://localhost:3001`. Для другого адреса API задайте переменную `VITE_SERVER_URL` до запуска Vite.

---

## Конфигурация и безопасность

| Переменная | Где используется | Назначение |
|---|---|---|
| `DATABASE_URL` | Backend / Prisma | Строка подключения к PostgreSQL |
| `PORT` | Backend | Порт HTTP и Socket.IO сервера; по умолчанию `3001` |
| `CLIENT_ORIGIN` | Backend | Разрешённые CORS origins; можно указать несколько через запятую |
| `JWT_SECRET` | Backend | Секрет подписи JWT |
| `VITE_SERVER_URL` | Frontend build | Базовый URL backend API и Socket.IO |

Пароли сохраняются в виде bcrypt-хеша. Защищённые HTTP-запросы используют заголовок `Authorization: Bearer <token>`. Для Socket.IO токен передаётся при подключении в `socket.handshake.auth.token`.

**Перед публикацией в интернете:** замените все локальные пароли и `JWT_SECRET`, не используйте демонстрационный аккаунт, ограничьте CORS доверенными доменами и настройте HTTPS. Значения из `docker-compose.yml` предназначены только для локального запуска.

---

## HTTP API

Все ответы API — JSON, если отдельно не указано иное. Стандартный формат ошибки: `{ "error": "Описание ошибки" }`.

### Авторизация — `/api/auth`

| Метод | Путь | Назначение | Доступ |
|---|---|---|---|
| `POST` | `/register` | Регистрация пользователя | Публичный |
| `POST` | `/login` | Вход и получение JWT | Публичный |
| `GET` | `/me` | Проверка токена и получение пользователя | Авторизованный |

Допустимые роли: `ORGANIZER` и `PARTICIPANT`.

### Квизы и вопросы — `/api/quizzes`

Маршруты этого раздела доступны организатору (`ORGANIZER`).

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/` | Список квизов текущего организатора |
| `POST` | `/` | Создать квиз |
| `GET` | `/:id` | Получить квиз с вопросами и вариантами |
| `PUT` | `/:id` | Изменить название и настройки квиза |
| `DELETE` | `/:id` | Удалить квиз |
| `POST` | `/upload-image` | Загрузить изображение вопроса (`multipart/form-data`, поле `image`) |
| `GET` | `/trivia/categories` | Получить категории Open Trivia DB |
| `POST` | `/:id/import` | Импортировать 1–10 вопросов из Open Trivia DB |
| `POST` | `/:id/questions` | Добавить вопрос |
| `PUT` | `/:quizId/questions/:questionId` | Обновить вопрос |
| `DELETE` | `/:quizId/questions/:questionId` | Удалить вопрос |
| `GET` | `/:id/sessions` | История запусков квиза |
| `GET` | `/:id/sessions/:sessionId` | Детали запуска и leaderboard |

### Категории — `/api/categories`

Доступны организатору. Поддерживают операции `GET /`, `POST /`, `PUT /:id` и `DELETE /:id`. Категории принадлежат конкретному организатору.

### Личная история — `/api/me`

Доступна любому авторизованному пользователю.

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/history` | Список прохождений пользователя |
| `GET` | `/history/:sessionId` | Детали прохождения с ответами по вопросам |

### Состояние сервера

`GET /api/health` проверяет подключение к PostgreSQL. При успешном соединении возвращает `status: "ok"` и `db: "connected"`.

---

## Socket.IO events

Socket.IO используется для игрового процесса. Подключение выполняется с JWT в `auth.token`.

| Событие клиента → сервера | Данные | Назначение |
|---|---|---|
| `organizer:create_session` | `{ quizId }` | Создать комнату для своего квиза; ответ приходит через acknowledgement callback |
| `organizer:start_quiz` | `{ roomCode }` | Запустить квиз; только создавший комнату организатор может начать игру |
| `participant:join` | `{ roomCode, nickname }` | Войти в комнату; имя обрезается до 20 символов |
| `participant:answer` | `{ roomCode, questionId, selectedOptionIds }` | Отправить ответ на текущий вопрос |

| Событие сервера → клиента | Назначение |
|---|---|
| `participants:update` | Список участников, очки и статус ответа на текущий вопрос |
| `question:show` | Данные текущего вопроса, варианты и лимит времени |
| `question:results` | Результаты вопроса и промежуточный leaderboard |
| `quiz:finished` | Финальный leaderboard после завершения квиза |

Сервер проверяет роль организатора и владельца квиза при создании комнаты, а также socket ID организатора при запуске. Для участника требуется авторизованный аккаунт. Повторные и просроченные ответы игнорируются игровой логикой.

---

## Тестирование

В backend используются встроенный тестовый раннер Node.js `node:test` и `node:assert/strict`. Тесты находятся в `quiz-app/server/test/`.

| Файл | Область покрытия | Сценариев |
|---|---|---:|
| `auth.test.js` | Хеширование паролей, JWT и middleware авторизации | 10 |
| `trivia.test.js` | HTML-декодирование, преобразование вопросов и Open Trivia DB | 11 |
| `quizValidation.test.js` | Валидация вопросов и настроек квиза | 23 |
| `rooms.test.js` | Комнаты, участники, ответы и начисление очков | 24 |
| `quizSocket.test.js` | Socket.IO события, роли и доступ к игровой комнате | 20 |
| **Всего** | | **88** |

Запуск из каталога backend:

```bash
cd quiz-app/server
npm ci
npm test
```

Тесты игровой логики используют подмены Prisma и Socket.IO; запросы к Open Trivia DB проверяются с подменённым `fetch`. Для запуска unit-тестов не требуется отдельная база PostgreSQL. Подробности — в [`quiz-app/server/TESTING.md`](quiz-app/server/TESTING.md).

---

## Нагрузочные ориентиры и ограничения

В исходных требованиях проекта заложен ориентир **до 10 000 пользователей в сутки**. Это проектная оценка, а не результат проведённого нагрузочного тестирования.

Текущая архитектура рассчитана на один backend-процесс: состояние активных игровых комнат хранится в памяти процесса. Поэтому перезапуск backend прерывает активные комнаты, а несколько независимых экземпляров сервера не смогут автоматически разделять состояние игровых комнат. При горизонтальном масштабировании потребуется общее хранилище состояния и согласование Socket.IO между экземплярами.

Сессии, участники, ответы и конфигурация квизов сохраняются в PostgreSQL. В требованиях указано хранение данных до 6 лет; отдельный механизм автоматической политики хранения/удаления данных в текущем коде не реализован.

Загруженные изображения сейчас хранятся локально в `quiz-app/server/uploads`. Для нескольких backend-инстансов или облачного развёртывания лучше использовать общее объектное хранилище.

---

## Возможные направления развития

- Вынести состояние игровых комнат в Redis или другое общее хранилище.
- Добавить интеграционные и end-to-end тесты для HTTP API и пользовательских сценариев.
- Настроить CI pipeline для автоматического запуска тестов и сборки frontend.
- Перенести пользовательские изображения в объектное хранилище.
- Добавить метрики, централизованные логи и нагрузочное тестирование.

---

## Лицензия

Лицензия проекта в репозитории пока не указана.

<div align="center">

**Quiz App — создавайте квизы, собирайте участников и играйте вместе.**

</div>

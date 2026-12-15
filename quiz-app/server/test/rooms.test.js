import test from "node:test";
import assert from "node:assert/strict";
import {
  createRoom,
  getRoom,
  addParticipant,
  getParticipantsList,
  removeParticipantBySocket,
  startQuiz,
  submitAnswer,
} from "../src/rooms.js";

const calls = {
  sessionsCreated: [],
  sessionsUpdated: [],
  participantsCreated: [],
  participantsUpdated: [],
  answersUpserted: [],
};
let failParticipantCreate = false;
let nextId = 1;

const prisma = {
  quizSession: {
    async create(args) {
      calls.sessionsCreated.push(args);
      return { id: `session-${nextId++}` };
    },
    async update(args) {
      calls.sessionsUpdated.push(args);
      return {};
    },
  },
  participant: {
    async create(args) {
      if (failParticipantCreate) throw new Error("database unavailable");
      calls.participantsCreated.push(args);
      return { id: `participant-${nextId++}` };
    },
    async update(args) {
      calls.participantsUpdated.push(args);
      return {};
    },
  },
  answer: {
    async upsert(args) {
      calls.answersUpserted.push(args);
      return {};
    },
  },
};

function makeQuiz(overrides = {}) {
  return {
    id: `quiz-${nextId++}`,
    title: "Test quiz",
    shuffleQuestions: false,
    shuffleAnswers: false,
    showCorrectAnswers: true,
    questions: [{
      id: `question-${nextId++}`,
      type: "TEXT",
      answerMode: "SINGLE",
      text: "Two plus two?",
      timeLimit: 60,
      options: [
        { id: "correct", text: "4", isCorrect: true },
        { id: "wrong", text: "5", isCorrect: false },
      ],
    }],
    ...overrides,
  };
}

function makeIo(events = []) {
  return {
    to(roomCode) {
      return {
        emit(event, payload) { events.push({ roomCode, event, payload }); },
      };
    },
  };
}

async function createTestRoom(overrides = {}) {
  const quiz = makeQuiz(overrides);
  const roomCode = await createRoom(quiz, "organizer-socket", prisma);
  return { quiz, roomCode, room: getRoom(roomCode) };
}

async function flushBackgroundWrites() {
  await new Promise((resolve) => setImmediate(resolve));
}

test("createRoom сохраняет сессию в БД и создаёт комнату в статусе PENDING", async () => {
  const { quiz, roomCode, room } = await createTestRoom();
  assert.match(roomCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
  assert.equal(room.status, "PENDING");
  assert.equal(room.organizerSocketId, "organizer-socket");
  assert.equal(room.currentQuestionIndex, -1);
  assert.equal(typeof room.dbSessionId, "string");
  assert.deepEqual(calls.sessionsCreated.at(-1).data, {
    quizId: quiz.id,
    roomCode,
    status: "PENDING",
  });
});

test("createRoom не изменяет исходные вопросы при включённом перемешивании", async () => {
  const quiz = makeQuiz({
    shuffleQuestions: true,
    shuffleAnswers: true,
    questions: [
      { id: "q1", options: [{ id: "a" }, { id: "b" }] },
      { id: "q2", options: [{ id: "c" }, { id: "d" }] },
    ],
  });
  const original = structuredClone(quiz);
  const roomCode = await createRoom(quiz, "organizer-socket", prisma);
  assert.deepEqual(quiz, original);
  const room = getRoom(roomCode);
  assert.deepEqual(room.quiz.questions.map((q) => q.id).sort(), ["q1", "q2"]);
  for (const question of room.quiz.questions) {
    const expected = question.id === "q1" ? ["a", "b"] : ["c", "d"];
    assert.deepEqual(question.options.map((o) => o.id).sort(), expected);
  }
});

test("getRoom возвращает undefined для неизвестного кода", () => {
  assert.equal(getRoom("missing-room"), undefined);
});

test("addParticipant сообщает об отсутствующей комнате", async () => {
  assert.deepEqual(await addParticipant("missing-room", "socket", "Player", undefined, prisma), {
    ok: false,
    error: "Комната с таким кодом не найдена",
  });
});

test("addParticipant добавляет участника и сохраняет его в БД", async () => {
  const { roomCode, room } = await createTestRoom();
  const result = await addParticipant(roomCode, "player-socket", "Alex", "user-1", prisma);
  assert.deepEqual(result, { ok: true });
  assert.equal(room.participants.get("player-socket").nickname, "Alex");
  assert.equal(room.participants.get("player-socket").score, 0);
  assert.equal(calls.participantsCreated.at(-1).data.nickname, "Alex");
  assert.equal(calls.participantsCreated.at(-1).data.userId, "user-1");
});

test("addParticipant сохраняет null вместо отсутствующего userId", async () => {
  const { roomCode } = await createTestRoom();
  await addParticipant(roomCode, "guest-socket", "Guest", undefined, prisma);
  assert.equal(calls.participantsCreated.at(-1).data.userId, null);
});

test("addParticipant запрещает повтор имени без учёта регистра", async () => {
  const { roomCode } = await createTestRoom();
  await addParticipant(roomCode, "socket-1", "Alex", undefined, prisma);
  assert.deepEqual(await addParticipant(roomCode, "socket-2", "aLeX", undefined, prisma), {
    ok: false,
    error: "Это имя уже занято в комнате",
  });
});

test("addParticipant запрещает вход в завершённую комнату", async () => {
  const { roomCode, room } = await createTestRoom();
  room.status = "FINISHED";
  assert.deepEqual(await addParticipant(roomCode, "socket", "Player", undefined, prisma), {
    ok: false,
    error: "Квиз уже завершён",
  });
});

test("addParticipant возвращает контролируемую ошибку при сбое БД", async (t) => {
  const { roomCode, room } = await createTestRoom();
  failParticipantCreate = true;
  const oldError = console.error;
  console.error = () => {};
  t.after(() => { console.error = oldError; failParticipantCreate = false; });
  assert.deepEqual(await addParticipant(roomCode, "socket", "Player", undefined, prisma), {
    ok: false,
    error: "Ошибка сервера, попробуйте ещё раз",
  });
  assert.equal(room.participants.size, 0);
});

test("getParticipantsList возвращает публичные данные без внутренних идентификаторов", async () => {
  const { roomCode } = await createTestRoom();
  await addParticipant(roomCode, "socket-1", "Alex", "user-1", prisma);
  assert.deepEqual(getParticipantsList(roomCode), [{
    nickname: "Alex",
    score: 0,
    answeredCurrent: false,
  }]);
  assert.deepEqual(getParticipantsList("unknown"), []);
});

test("removeParticipantBySocket удаляет игрока и возвращает код комнаты", async () => {
  const { roomCode } = await createTestRoom();
  await addParticipant(roomCode, "remove-test-socket", "Alex", undefined, prisma);
  assert.equal(removeParticipantBySocket("remove-test-socket"), roomCode);
  assert.deepEqual(getParticipantsList(roomCode), []);
});

test("removeParticipantBySocket возвращает null для неизвестного сокета", () => {
  assert.equal(removeParticipantBySocket("unknown-socket"), null);
});

test("startQuiz возвращает false для неизвестной комнаты", async () => {
  assert.equal(await startQuiz(makeIo(), "missing-room", prisma), false);
});

test("startQuiz не запускает квиз без вопросов", async () => {
  const { roomCode } = await createTestRoom({ questions: [] });
  assert.equal(await startQuiz(makeIo(), roomCode, prisma), false);
  assert.equal(getRoom(roomCode).status, "PENDING");
});

test("startQuiz запускает ожидающую комнату, обновляет БД и отправляет первый вопрос", async (t) => {
  const { roomCode, room, quiz } = await createTestRoom();
  const events = [];
  const started = await startQuiz(makeIo(events), roomCode, prisma);
  t.after(() => clearTimeout(room.currentQuestionTimer));
  assert.equal(started, true);
  assert.equal(room.status, "ACTIVE");
  assert.equal(room.currentQuestionIndex, 0);
  assert.equal(calls.sessionsUpdated.at(-1).data.status, "ACTIVE");
  assert.equal(events[0].event, "question:show");
  assert.deepEqual(events[0].payload, {
    questionId: quiz.questions[0].id,
    index: 0,
    total: 1,
    type: "TEXT",
    answerMode: "SINGLE",
    text: "Two plus two?",
    imageUrl: undefined,
    options: [{ id: "correct", text: "4" }, { id: "wrong", text: "5" }],
    timeLimit: 60,
  });
});

test("startQuiz нельзя запустить повторно после старта", async (t) => {
  const { roomCode, room } = await createTestRoom();
  assert.equal(await startQuiz(makeIo(), roomCode, prisma), true);
  t.after(() => clearTimeout(room.currentQuestionTimer));
  assert.equal(await startQuiz(makeIo(), roomCode, prisma), false);
});

test("submitAnswer начисляет максимум 1000 очков за быстрый правильный ответ", async () => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  clearTimeout(room.currentQuestionTimer);
  room.currentQuestionStartedAt = Date.now();
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["correct"], prisma);
  await flushBackgroundWrites();
  assert.equal(room.participants.get("player").score, 1000);
  assert.equal(room.participants.get("player").answeredCurrent, true);
  assert.equal(calls.answersUpserted.at(-1).create.isCorrect, true);
});

test("submitAnswer начисляет меньше очков за более медленный правильный ответ", async () => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  clearTimeout(room.currentQuestionTimer);
  room.currentQuestionStartedAt = Date.now() - 30_000;
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["correct"], prisma);
  await flushBackgroundWrites();
  assert.equal(room.participants.get("player").score, 750);
});

test("submitAnswer не начисляет очки за неправильный ответ", async () => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  clearTimeout(room.currentQuestionTimer);
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["wrong"], prisma);
  await flushBackgroundWrites();
  assert.equal(room.participants.get("player").score, 0);
  assert.equal(calls.answersUpserted.at(-1).create.isCorrect, false);
});

test("submitAnswer требует точного совпадения набора правильных вариантов", async () => {
  const multi = makeQuiz({
    questions: [{
      id: "multi-q", type: "TEXT", answerMode: "MULTIPLE", text: "Choose two", timeLimit: 60,
      options: [
        { id: "a", text: "A", isCorrect: true },
        { id: "b", text: "B", isCorrect: true },
        { id: "c", text: "C", isCorrect: false },
      ],
    }],
  });
  const roomCode = await createRoom(multi, "organizer", prisma);
  const room = getRoom(roomCode);
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  clearTimeout(room.currentQuestionTimer);
  submitAnswer(makeIo(), roomCode, "player", "multi-q", ["a"], prisma);
  await flushBackgroundWrites();
  assert.equal(room.participants.get("player").score, 0);
});

test("submitAnswer игнорирует повторный ответ на тот же вопрос", async () => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  clearTimeout(room.currentQuestionTimer);
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["correct"], prisma);
  await flushBackgroundWrites();
  const initialCalls = calls.answersUpserted.length;
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["wrong"], prisma);
  await flushBackgroundWrites();
  assert.equal(calls.answersUpserted.length, initialCalls);
  assert.equal(room.participants.get("player").score, 1000);
});

test("submitAnswer игнорирует неверный id вопроса и неизвестного участника", async (t) => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  t.after(() => clearTimeout(room.currentQuestionTimer));
  const before = calls.answersUpserted.length;
  submitAnswer(makeIo(), roomCode, "player", "wrong-question", ["correct"], prisma);
  submitAnswer(makeIo(), roomCode, "unknown-player", quiz.questions[0].id, ["correct"], prisma);
  await flushBackgroundWrites();
  assert.equal(calls.answersUpserted.length, before);
});

test("submitAnswer игнорирует ответ после окончания времени", async (t) => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  await startQuiz(makeIo(), roomCode, prisma);
  t.after(() => clearTimeout(room.currentQuestionTimer));
  room.currentQuestionStartedAt = Date.now() - 61_000;
  const before = calls.answersUpserted.length;
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["correct"], prisma);
  await flushBackgroundWrites();
  assert.equal(calls.answersUpserted.length, before);
  assert.equal(room.participants.get("player").answeredCurrent, false);
});

test("submitAnswer игнорирует ответы, когда комната не активна", async () => {
  const { roomCode, room, quiz } = await createTestRoom();
  await addParticipant(roomCode, "player", "Alex", undefined, prisma);
  const before = calls.answersUpserted.length;
  submitAnswer(makeIo(), roomCode, "player", quiz.questions[0].id, ["correct"], prisma);
  await flushBackgroundWrites();
  assert.equal(calls.answersUpserted.length, before);
});

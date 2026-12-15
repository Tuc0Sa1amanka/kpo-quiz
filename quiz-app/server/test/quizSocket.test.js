import test from "node:test";
import assert from "node:assert/strict";
import { registerQuizHandlers } from "../src/sockets/quizSocket.js";

const calls = {
  quizFindUnique: [],
  createRoom: [],
  addParticipant: [],
  startQuiz: [],
  submitAnswer: [],
  removeParticipant: [],
};
let quizToReturn = null;
let createRoomResult = "ROOM42";
let addParticipantResult = { ok: true };
let roomToReturn = null;
let startQuizResult = true;
let removedRoomCode = null;

const prisma = {
  quiz: {
    async findUnique(args) {
      calls.quizFindUnique.push(args);
      return quizToReturn;
    },
  },
};

const roomApi = {
  async createRoom(...args) {
    calls.createRoom.push(args);
    return createRoomResult;
  },
  getRoom(...args) {
    return roomToReturn;
  },
  async addParticipant(...args) {
    calls.addParticipant.push(args);
    return addParticipantResult;
  },
  getParticipantsList(roomCode) {
    return [{ nickname: "Alex", score: 0, answeredCurrent: false }];
  },
  removeParticipantBySocket(...args) {
    calls.removeParticipant.push(args);
    return removedRoomCode;
  },
  async startQuiz(...args) {
    calls.startQuiz.push(args);
    return startQuizResult;
  },
  submitAnswer(...args) {
    calls.submitAnswer.push(args);
  },
};

function makeSocket({ id = "socket-1", user = null } = {}) {
  const handlers = new Map();
  const joined = [];
  return {
    id,
    data: { user },
    handlers,
    joined,
    on(event, handler) { handlers.set(event, handler); },
    join(roomCode) { joined.push(roomCode); },
  };
}

function makeIo() {
  const emitted = [];
  return {
    emitted,
    to(roomCode) {
      return { emit(event, payload) { emitted.push({ roomCode, event, payload }); } };
    },
  };
}

function register(options) {
  const socket = makeSocket(options);
  const io = makeIo();
  registerQuizHandlers(io, socket, { prisma, ...roomApi });
  return { socket, io };
}

async function invokeAck(handler, payload) {
  let ackValue;
  await handler(payload, (value) => { ackValue = value; });
  return ackValue;
}

test("registerQuizHandlers регистрирует основные события сокета", () => {
  const { socket } = register();
  for (const event of [
    "organizer:create_session",
    "participant:join",
    "organizer:start_quiz",
    "participant:answer",
    "disconnect",
  ]) {
    assert.equal(typeof socket.handlers.get(event), "function", `event ${event} should be registered`);
  }
});

test("создание сессии требует роль ORGANIZER", async () => {
  const { socket } = register({ user: { id: "u1", role: "PARTICIPANT" } });
  const result = await invokeAck(socket.handlers.get("organizer:create_session"), { quizId: "quiz-1" });
  assert.deepEqual(result, { ok: false, error: "Нужно войти как организатор" });
  assert.equal(calls.quizFindUnique.length, 0);
});

test("создание сессии возвращает ошибку, если квиз не найден", async () => {
  quizToReturn = null;
  const { socket } = register({ user: { id: "owner", role: "ORGANIZER" } });
  const result = await invokeAck(socket.handlers.get("organizer:create_session"), { quizId: "missing" });
  assert.deepEqual(result, { ok: false, error: "Квиз не найден" });
});

test("создание сессии запрещено не владельцу квиза", async () => {
  quizToReturn = { id: "quiz-1", ownerId: "another-user", questions: [{ id: "q1" }] };
  const { socket } = register({ user: { id: "user-1", role: "ORGANIZER" } });
  const result = await invokeAck(socket.handlers.get("organizer:create_session"), { quizId: "quiz-1" });
  assert.deepEqual(result, { ok: false, error: "Это не ваш квиз" });
});

test("создание сессии отклоняет квиз без вопросов", async () => {
  quizToReturn = { id: "quiz-1", ownerId: "owner", title: "Empty", questions: [] };
  const { socket } = register({ user: { id: "owner", role: "ORGANIZER" } });
  const result = await invokeAck(socket.handlers.get("organizer:create_session"), { quizId: "quiz-1" });
  assert.deepEqual(result, { ok: false, error: "В этом квизе пока нет вопросов" });
});

test("создание сессии создаёт комнату и присоединяет организатора", async () => {
  quizToReturn = {
    id: "quiz-1",
    ownerId: "owner",
    title: "General knowledge",
    questions: [{ id: "q1" }, { id: "q2" }],
  };
  createRoomResult = "ROOM42";
  const { socket } = register({ id: "organizer-socket", user: { id: "owner", role: "ORGANIZER" } });
  const result = await invokeAck(socket.handlers.get("organizer:create_session"), { quizId: "quiz-1" });
  assert.deepEqual(result, {
    ok: true,
    roomCode: "ROOM42",
    quizTitle: "General knowledge",
    questionsCount: 2,
  });
  assert.deepEqual(socket.joined, ["ROOM42"]);
  assert.equal(socket.data.roomCode, "ROOM42");
  assert.equal(socket.data.isOrganizer, true);
  assert.deepEqual(calls.createRoom.at(-1), [quizToReturn, "organizer-socket"]);
});

test("создание сессии обрабатывает исключение сервера", async (t) => {
  const original = console.error;
  console.error = () => {};
  t.after(() => { console.error = original; });
  prisma.quiz.findUnique = async () => { throw new Error("db failure"); };
  const { socket } = register({ user: { id: "owner", role: "ORGANIZER" } });
  const result = await invokeAck(socket.handlers.get("organizer:create_session"), { quizId: "quiz-1" });
  assert.deepEqual(result, { ok: false, error: "Ошибка сервера при создании сессии" });
  prisma.quiz.findUnique = async (args) => { calls.quizFindUnique.push(args); return quizToReturn; };
});

test("подключение участника требует авторизацию", async () => {
  const { socket } = register();
  const result = await invokeAck(socket.handlers.get("participant:join"), { roomCode: "ROOM42", nickname: "Alex" });
  assert.deepEqual(result, { ok: false, error: "Нужно войти в аккаунт" });
});

test("подключение участника требует непустое имя", async () => {
  const { socket } = register({ user: { id: "u1", role: "PARTICIPANT" } });
  const result = await invokeAck(socket.handlers.get("participant:join"), { roomCode: "ROOM42", nickname: "   " });
  assert.deepEqual(result, { ok: false, error: "Введи имя" });
});

test("подключение безопасно отклоняет имя нестрокового типа", async () => {
  const { socket } = register({ user: { id: "u1", role: "PARTICIPANT" } });
  const result = await invokeAck(socket.handlers.get("participant:join"), { roomCode: "ROOM42", nickname: 123 });
  assert.deepEqual(result, { ok: false, error: "Введи имя" });
});

test("подключение обрезает пробелы и ограничивает имя 20 символами", async () => {
  addParticipantResult = { ok: true };
  const { socket, io } = register({ id: "player-socket", user: { id: "player-1", role: "PARTICIPANT" } });
  const result = await invokeAck(socket.handlers.get("participant:join"), {
    roomCode: "ROOM42",
    nickname: "  Alex the Great with a very long nickname  ",
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls.addParticipant.at(-1), ["ROOM42", "player-socket", "Alex the Great with", "player-1"]);
  assert.deepEqual(socket.joined, ["ROOM42"]);
  assert.equal(socket.data.isOrganizer, false);
  assert.equal(io.emitted.at(-1).event, "participants:update");
});

test("подключение передаёт ошибку из addParticipant клиенту", async () => {
  addParticipantResult = { ok: false, error: "Комната закрыта" };
  const { socket, io } = register({ user: { id: "u1", role: "PARTICIPANT" } });
  const result = await invokeAck(socket.handlers.get("participant:join"), { roomCode: "ROOM42", nickname: "Alex" });
  assert.deepEqual(result, { ok: false, error: "Комната закрыта" });
  assert.equal(io.emitted.length, 0);
  addParticipantResult = { ok: true };
});

test("запустить квиз нельзя, если комната не найдена", async () => {
  roomToReturn = null;
  const { socket } = register({ id: "organizer" });
  const result = await invokeAck(socket.handlers.get("organizer:start_quiz"), { roomCode: "missing" });
  assert.deepEqual(result, { ok: false, error: "Комната не найдена" });
});

test("запустить квиз может только создавший комнату организатор", async () => {
  roomToReturn = { organizerSocketId: "owner-socket" };
  const { socket } = register({ id: "other-socket" });
  const result = await invokeAck(socket.handlers.get("organizer:start_quiz"), { roomCode: "ROOM42" });
  assert.deepEqual(result, { ok: false, error: "Запустить квиз может только организатор этой комнаты" });
});

test("организатор получает результат запуска квиза", async () => {
  roomToReturn = { organizerSocketId: "owner-socket" };
  startQuizResult = true;
  const { socket, io } = register({ id: "owner-socket" });
  const result = await invokeAck(socket.handlers.get("organizer:start_quiz"), { roomCode: "ROOM42" });
  assert.deepEqual(result, { ok: true, error: undefined });
  assert.deepEqual(calls.startQuiz.at(-1)[1], "ROOM42");
  assert.equal(calls.startQuiz.at(-1)[0], io);
});

test("организатор получает отказ, если startQuiz не смог запуститься", async () => {
  roomToReturn = { organizerSocketId: "owner-socket" };
  startQuizResult = false;
  const { socket } = register({ id: "owner-socket" });
  const result = await invokeAck(socket.handlers.get("organizer:start_quiz"), { roomCode: "ROOM42" });
  assert.deepEqual(result, { ok: false, error: "Не удалось запустить квиз" });
  startQuizResult = true;
});

test("ответ участника передаётся в submitAnswer и обновляет список участников", () => {
  const { socket, io } = register({ id: "player-socket" });
  socket.handlers.get("participant:answer")({
    roomCode: "ROOM42",
    questionId: "q1",
    selectedOptionIds: ["option-1"],
  });
  assert.deepEqual(calls.submitAnswer.at(-1), [io, "ROOM42", "player-socket", "q1", ["option-1"]]);
  assert.equal(io.emitted.at(-1).event, "participants:update");
});

test("ответ участника по умолчанию передаёт пустой массив вариантов", () => {
  const { socket, io } = register({ id: "player-socket" });
  socket.handlers.get("participant:answer")({ roomCode: "ROOM42", questionId: "q1" });
  assert.deepEqual(calls.submitAnswer.at(-1), [io, "ROOM42", "player-socket", "q1", []]);
});

test("disconnect удаляет участника и публикует обновлённый список", () => {
  removedRoomCode = "ROOM42";
  const { socket, io } = register({ id: "disconnected-player" });
  socket.handlers.get("disconnect")();
  assert.deepEqual(calls.removeParticipant.at(-1), ["disconnected-player"]);
  assert.deepEqual(io.emitted.at(-1), {
    roomCode: "ROOM42",
    event: "participants:update",
    payload: [{ nickname: "Alex", score: 0, answeredCurrent: false }],
  });
});

test("disconnect не отправляет обновление, если сокет не был участником", () => {
  removedRoomCode = null;
  const { socket, io } = register({ id: "spectator" });
  socket.handlers.get("disconnect")();
  assert.equal(io.emitted.length, 0);
});

// In-memory состояние активных сессий квизов + синхронизация с БД.
//
// Игровая логика (кто на каком вопросе, чей сейчас ход, тайминги) по-прежнему
// живёт в памяти процесса — так быстрее и проще для реалтайма. Но каждая
// сессия, участник и ответ дополнительно пишутся в БД, чтобы после того как
// комната отыграла (или сервер перезапустился), история осталась доступна
// для личных кабинетов организатора и участников.

import { prisma } from "./db.js";

const rooms = new Map(); // roomCode -> room

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // без похожих символов (0/O, 1/I)

function generateRoomCode() {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  // На случай коллизии (маловероятно, но всё же)
  return rooms.has(code) ? generateRoomCode() : code;
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Применяет настройки правил проведения квиза (shuffleQuestions/shuffleAnswers)
 * к конкретному запуску: порядок один раз фиксируется на всю сессию и одинаков
 * для всех участников комнаты.
 */
function applyQuizSettings(quiz) {
  let questions = quiz.questions;
  if (quiz.shuffleQuestions) questions = shuffleArray(questions);
  if (quiz.shuffleAnswers) {
    questions = questions.map((q) => ({ ...q, options: shuffleArray(q.options) }));
  }
  return { ...quiz, questions };
}

/**
 * Создаёт новую комнату для квиза, загруженного из БД (с вопросами и вариантами),
 * и сразу заводит для неё запись QuizSession в БД (status: PENDING).
 * Возвращает код комнаты.
 */
export async function createRoom(quizFromDb, organizerSocketId) {
  const roomCode = generateRoomCode();
  const quiz = applyQuizSettings(quizFromDb);

  const dbSession = await prisma.quizSession.create({
    data: { quizId: quiz.id, roomCode, status: "PENDING" },
  });

  rooms.set(roomCode, {
    quiz,
    dbSessionId: dbSession.id,
    status: "PENDING", // PENDING -> ACTIVE -> FINISHED
    organizerSocketId,
    currentQuestionIndex: -1,
    currentQuestionStartedAt: null,
    currentQuestionTimer: null,
    participants: new Map(), // socketId -> { dbId, nickname, userId, score, answeredCurrent }
  });
  return roomCode;
}

export function getRoom(roomCode) {
  return rooms.get(roomCode);
}

/**
 * Добавляет участника в комнату и создаёт для него запись Participant в БД —
 * это делается сразу при входе, а не в конце квиза, чтобы участие фиксировалось
 * даже если человек отключится раньше времени.
 */
export async function addParticipant(roomCode, socketId, nickname, userId) {
  const room = rooms.get(roomCode);
  if (!room) return { ok: false, error: "Комната с таким кодом не найдена" };
  if (room.status === "FINISHED") return { ok: false, error: "Квиз уже завершён" };

  const nicknameTaken = [...room.participants.values()].some(
    (p) => p.nickname.toLowerCase() === nickname.toLowerCase()
  );
  if (nicknameTaken) return { ok: false, error: "Это имя уже занято в комнате" };

  let dbParticipant;
  try {
    dbParticipant = await prisma.participant.create({
      data: { sessionId: room.dbSessionId, userId: userId || null, nickname, score: 0 },
    });
  } catch (err) {
    console.error("[db] не удалось сохранить участника", err);
    return { ok: false, error: "Ошибка сервера, попробуйте ещё раз" };
  }

  room.participants.set(socketId, {
    dbId: dbParticipant.id,
    nickname,
    userId,
    score: 0,
    answeredCurrent: false,
  });
  return { ok: true };
}

export function getParticipantsList(roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return [];
  return [...room.participants.values()].map((p) => ({
    nickname: p.nickname,
    score: p.score,
    answeredCurrent: p.answeredCurrent,
  }));
}

export function removeParticipantBySocket(socketId) {
  for (const [roomCode, room] of rooms.entries()) {
    if (room.participants.has(socketId)) {
      room.participants.delete(socketId);
      return roomCode;
    }
  }
  return null;
}

function buildLeaderboard(room) {
  return [...room.participants.values()]
    .map((p) => ({ nickname: p.nickname, score: p.score }))
    .sort((a, b) => b.score - a.score);
}

function showNextQuestion(io, roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return;

  room.currentQuestionIndex++;

  if (room.currentQuestionIndex >= room.quiz.questions.length) {
    finishQuiz(io, roomCode);
    return;
  }

  const q = room.quiz.questions[room.currentQuestionIndex];
  room.currentQuestionStartedAt = Date.now();
  for (const p of room.participants.values()) p.answeredCurrent = false;

  io.to(roomCode).emit("question:show", {
    questionId: q.id,
    index: room.currentQuestionIndex,
    total: room.quiz.questions.length,
    type: q.type,
    answerMode: q.answerMode,
    text: q.text,
    imageUrl: q.imageUrl,
    options: q.options.map((o) => ({ id: o.id, text: o.text })),
    timeLimit: q.timeLimit,
  });

  room.currentQuestionTimer = setTimeout(() => {
    revealResults(io, roomCode);
  }, q.timeLimit * 1000);
}

function revealResults(io, roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return;
  clearTimeout(room.currentQuestionTimer);

  const q = room.quiz.questions[room.currentQuestionIndex];
  const correctOptionIds = room.quiz.showCorrectAnswers
    ? q.options.filter((o) => o.isCorrect).map((o) => o.id)
    : [];

  io.to(roomCode).emit("question:results", {
    questionId: q.id,
    correctOptionIds,
    leaderboard: buildLeaderboard(room),
  });

  // Небольшая пауза, чтобы все увидели результат, потом следующий вопрос
  setTimeout(() => showNextQuestion(io, roomCode), 5000);
}

function finishQuiz(io, roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return;
  room.status = "FINISHED";
  io.to(roomCode).emit("quiz:finished", { leaderboard: buildLeaderboard(room) });

  // Снимок участников на момент завершения — чтобы дозаписать финальные очки
  // в БД (на случай, если запись какого-то ответа ещё летит в фоне).
  const participantsSnapshot = [...room.participants.values()];

  prisma.quizSession
    .update({
      where: { id: room.dbSessionId },
      data: { status: "FINISHED", finishedAt: new Date() },
    })
    .then(() =>
      Promise.all(
        participantsSnapshot.map((p) =>
          prisma.participant.update({ where: { id: p.dbId }, data: { score: p.score } })
        )
      )
    )
    .catch((err) => console.error("[db] не удалось сохранить итоги сессии", err));
}

export async function startQuiz(io, roomCode) {
  const room = rooms.get(roomCode);
  if (!room || room.status !== "PENDING") return false;
  if (room.quiz.questions.length === 0) return false;
  room.status = "ACTIVE";

  await prisma.quizSession
    .update({
      where: { id: room.dbSessionId },
      data: { status: "ACTIVE", startedAt: new Date() },
    })
    .catch((err) => console.error("[db] не удалось обновить статус сессии на ACTIVE", err));

  showNextQuestion(io, roomCode);
  return true;
}

/**
 * Приём ответа от участника. Засчитывается только если:
 * - комната активна и вопрос совпадает с текущим
 * - участник ещё не отвечал на этот вопрос
 * - время не истекло
 * Очки зависят от скорости ответа (как в Kahoot): чем быстрее, тем больше.
 *
 * Начисление очков считается синхронно (в памяти) — игрок сразу видит эффект.
 * Запись ответа и итогового счёта в БД уходит в фоне и не блокирует игровой цикл.
 */
export function submitAnswer(io, roomCode, socketId, questionId, selectedOptionIds) {
  const room = rooms.get(roomCode);
  if (!room || room.status !== "ACTIVE") return;

  const q = room.quiz.questions[room.currentQuestionIndex];
  if (!q || q.id !== questionId) return; // вопрос уже сменился

  const participant = room.participants.get(socketId);
  if (!participant || participant.answeredCurrent) return;

  const elapsedMs = Date.now() - room.currentQuestionStartedAt;
  if (elapsedMs > q.timeLimit * 1000) return; // время вышло

  participant.answeredCurrent = true;

  const correctIds = q.options.filter((o) => o.isCorrect).map((o) => o.id).sort();
  const selectedSorted = [...selectedOptionIds].sort();
  const isCorrect = JSON.stringify(correctIds) === JSON.stringify(selectedSorted);

  let points = 0;
  if (isCorrect) {
    const remainingFraction = Math.max(0, 1 - elapsedMs / (q.timeLimit * 1000));
    points = Math.round(500 + 500 * remainingFraction);
    participant.score += points;
  }

  const dbPoints = points;
  const dbScore = participant.score;
  const dbParticipantId = participant.dbId;

  prisma.answer
    .upsert({
      where: {
        participantId_questionId: { participantId: dbParticipantId, questionId: q.id },
      },
      update: { selectedOptionIds, isCorrect, pointsEarned: dbPoints },
      create: {
        participantId: dbParticipantId,
        questionId: q.id,
        selectedOptionIds,
        isCorrect,
        pointsEarned: dbPoints,
      },
    })
    .then(() =>
      prisma.participant.update({
        where: { id: dbParticipantId },
        data: { score: dbScore },
      })
    )
    .catch((err) => console.error("[db] не удалось сохранить ответ участника", err));
}

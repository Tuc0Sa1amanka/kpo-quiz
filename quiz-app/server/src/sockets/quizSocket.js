import {
  createRoom,
  getRoom,
  addParticipant,
  getParticipantsList,
  removeParticipantBySocket,
  startQuiz,
  submitAnswer,
} from "../rooms.js";
import { prisma } from "../db.js";

/**
 * Навешивает на сокет все события, связанные с логикой квиз-комнаты.
 * Вызывается один раз на каждое новое подключение.
 */
export function registerQuizHandlers(io, socket) {
  // Организатор выбирает квиз из БД и создаёт для него живую сессию
  socket.on("organizer:create_session", async ({ quizId }, ack) => {
    try {
      const user = socket.data.user;
      if (!user || user.role !== "ORGANIZER") {
        return ack?.({ ok: false, error: "Нужно войти как организатор" });
      }

      const quiz = await prisma.quiz.findUnique({
        where: { id: quizId },
        include: {
          questions: {
            orderBy: { order: "asc" },
            include: { options: true },
          },
        },
      });

      if (!quiz) return ack?.({ ok: false, error: "Квиз не найден" });
      if (quiz.ownerId !== user.id) return ack?.({ ok: false, error: "Это не ваш квиз" });
      if (quiz.questions.length === 0) {
        return ack?.({ ok: false, error: "В этом квизе пока нет вопросов" });
      }

      const roomCode = await createRoom(quiz, socket.id);
      socket.join(roomCode);
      socket.data.roomCode = roomCode;
      socket.data.isOrganizer = true;

      ack?.({ ok: true, roomCode, quizTitle: quiz.title, questionsCount: quiz.questions.length });
    } catch (err) {
      console.error("[organizer:create_session]", err);
      ack?.({ ok: false, error: "Ошибка сервера при создании сессии" });
    }
  });

  // Участник подключается к комнате по коду
  socket.on("participant:join", async ({ roomCode, nickname }, ack) => {
    if (!socket.data.user) {
      return ack?.({ ok: false, error: "Нужно войти в аккаунт" });
    }

    const trimmedNickname = (nickname || "").trim().slice(0, 20);
    if (!trimmedNickname) return ack?.({ ok: false, error: "Введи имя" });

    const result = await addParticipant(roomCode, socket.id, trimmedNickname, socket.data.user.id);
    if (!result.ok) return ack?.(result);

    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.data.isOrganizer = false;

    io.to(roomCode).emit("participants:update", getParticipantsList(roomCode));
    ack?.({ ok: true });
  });

  // Организатор стартует квиз в своей комнате
  socket.on("organizer:start_quiz", async ({ roomCode }, ack) => {
    const room = getRoom(roomCode);
    if (!room) return ack?.({ ok: false, error: "Комната не найдена" });
    if (room.organizerSocketId !== socket.id) {
      return ack?.({ ok: false, error: "Запустить квиз может только организатор этой комнаты" });
    }

    const started = await startQuiz(io, roomCode);
    ack?.({ ok: started, error: started ? undefined : "Не удалось запустить квиз" });
  });

  // Участник отправляет ответ на текущий вопрос
  socket.on("participant:answer", ({ roomCode, questionId, selectedOptionIds }) => {
    submitAnswer(io, roomCode, socket.id, questionId, selectedOptionIds || []);
    io.to(roomCode).emit("participants:update", getParticipantsList(roomCode));
  });

  socket.on("disconnect", () => {
    const roomCode = removeParticipantBySocket(socket.id);
    if (roomCode) {
      io.to(roomCode).emit("participants:update", getParticipantsList(roomCode));
    }
  });
}

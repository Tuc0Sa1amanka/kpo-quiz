import { Router } from "express";
import { prisma } from "../db.js";

export const meRouter = Router();

// Список всех квизов, в которых участвовал текущий пользователь (личный кабинет участника).
// Работает для любой роли аккаунта: организатор тоже может зайти в чужой квиз как участник.
meRouter.get("/history", async (req, res) => {
  try {
    const participations = await prisma.participant.findMany({
      where: { userId: req.user.id },
      orderBy: { joinedAt: "desc" },
      include: {
        session: { include: { quiz: { select: { title: true } } } },
      },
    });

    const history = await Promise.all(
      participations.map(async (p) => {
        const rivals = await prisma.participant.findMany({
          where: { sessionId: p.sessionId },
          select: { score: true },
          orderBy: { score: "desc" },
        });
        const rank = rivals.findIndex((r) => r.score === p.score) + 1;

        return {
          sessionId: p.sessionId,
          roomCode: p.session.roomCode,
          quizTitle: p.session.quiz.title,
          status: p.session.status,
          score: p.score,
          rank,
          totalParticipants: rivals.length,
          joinedAt: p.joinedAt,
          finishedAt: p.session.finishedAt,
        };
      })
    );

    res.json(history);
  } catch (err) {
    console.error("[GET /api/me/history]", err);
    res.status(500).json({ error: "Не удалось загрузить историю участия" });
  }
});

// Детали одного прохождения: ответ пользователя на каждый вопрос квиза
// (в т.ч. вопросы, на которые он не успел ответить — answered: false)
meRouter.get("/history/:sessionId", async (req, res) => {
  try {
    const participant = await prisma.participant.findFirst({
      where: { sessionId: req.params.sessionId, userId: req.user.id },
      include: {
        session: { include: { quiz: { select: { title: true } } } },
        answers: true,
      },
    });
    if (!participant) return res.status(404).json({ error: "Прохождение не найдено" });

    const questions = await prisma.question.findMany({
      where: { quizId: participant.session.quizId },
      orderBy: { order: "asc" },
      include: { options: true },
    });

    const answersByQuestion = new Map(participant.answers.map((a) => [a.questionId, a]));

    const breakdown = questions.map((q) => {
      const answer = answersByQuestion.get(q.id);
      return {
        questionId: q.id,
        text: q.text,
        imageUrl: q.imageUrl,
        order: q.order,
        options: q.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect })),
        selectedOptionIds: answer?.selectedOptionIds ?? [],
        isCorrect: answer?.isCorrect ?? false,
        pointsEarned: answer?.pointsEarned ?? 0,
        answered: !!answer,
      };
    });

    res.json({
      sessionId: participant.sessionId,
      roomCode: participant.session.roomCode,
      quizTitle: participant.session.quiz.title,
      status: participant.session.status,
      score: participant.score,
      finishedAt: participant.session.finishedAt,
      breakdown,
    });
  } catch (err) {
    console.error("[GET /api/me/history/:sessionId]", err);
    res.status(500).json({ error: "Не удалось загрузить детали прохождения" });
  }
});

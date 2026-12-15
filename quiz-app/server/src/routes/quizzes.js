import { Router } from "express";
import { prisma } from "../db.js";
import { uploadImage } from "../upload.js";
import { fetchTriviaCategories, fetchTriviaQuestions } from "../trivia/opentdb.js";

export const quizzesRouter = Router();

const QUESTION_TYPES = ["TEXT", "IMAGE"];
const ANSWER_MODES = ["SINGLE", "MULTIPLE"];

/**
 * Проверяет payload вопроса (используется и при создании, и при обновлении).
 * Возвращает строку с ошибкой или null, если всё ок.
 */
function validateQuestionPayload(body) {
  const { type, answerMode, text, options } = body;

  if (!QUESTION_TYPES.includes(type)) {
    return `type должен быть одним из: ${QUESTION_TYPES.join(", ")}`;
  }
  if (!ANSWER_MODES.includes(answerMode)) {
    return `answerMode должен быть одним из: ${ANSWER_MODES.join(", ")}`;
  }
  if (!text || !text.trim()) {
    return "Текст вопроса обязателен";
  }
  if (type === "IMAGE" && !body.imageUrl?.trim()) {
    return "Для вопроса типа IMAGE нужно указать imageUrl";
  }
  if (!Array.isArray(options) || options.length < 2) {
    return "Нужно минимум 2 варианта ответа";
  }
  if (options.some((o) => !o.text || !o.text.trim())) {
    return "У каждого варианта ответа должен быть текст";
  }
  if (body.categoryId !== undefined && body.categoryId !== null && typeof body.categoryId !== "string") {
    return "categoryId должен быть строкой или null";
  }

  const correctCount = options.filter((o) => o.isCorrect).length;
  if (correctCount === 0) {
    return "Нужно отметить хотя бы один правильный вариант";
  }
  if (answerMode === "SINGLE" && correctCount > 1) {
    return "Для режима SINGLE может быть только один правильный вариант";
  }

  return null;
}

// ---------- Загрузка изображений ----------

// Загрузка картинки для вопроса типа IMAGE. Возвращает публичный URL,
// который потом передаётся как imageUrl при создании/обновлении вопроса.
quizzesRouter.post("/upload-image", (req, res) => {
  uploadImage.single("image")(req, res, (err) => {
    if (err) {
      const message =
        err.code === "LIMIT_FILE_SIZE" ? "Файл слишком большой (максимум 5 МБ)" : err.message;
      return res.status(400).json({ error: message });
    }
    if (!req.file) return res.status(400).json({ error: "Файл не был передан" });

    const url = `${req.protocol}://${req.get("host")}/uploads/${req.file.filename}`;
    res.status(201).json({ url });
  });
});

// ---------- Квизы ----------

// Список квизов текущего организатора (личный кабинет / список для запуска)
quizzesRouter.get("/", async (req, res) => {
  try {
    const ownerId = req.user.id;
    const quizzes = await prisma.quiz.findMany({
      where: { ownerId },
      select: {
        id: true,
        title: true,
        createdAt: true,
        _count: { select: { questions: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(
      quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        createdAt: q.createdAt,
        questionsCount: q._count.questions,
      }))
    );
  } catch (err) {
    console.error("[GET /api/quizzes]", err);
    res.status(500).json({ error: "Не удалось загрузить список квизов" });
  }
});

quizzesRouter.get("/trivia/categories", async (req, res) => {
  try {
    const categories = await fetchTriviaCategories();
    res.json(categories);
  } catch (err) {
    console.error("[GET /api/quizzes/trivia/categories]", err);
    res.status(502).json({ error: "Не удалось получить категории" });
  }
});

// Полная карточка квиза со всеми вопросами и вариантами (для редактора и для старта сессии)
quizzesRouter.get("/:id", async (req, res) => {
  try {
    const quiz = await prisma.quiz.findUnique({
      where: { id: req.params.id },
      include: {
        questions: {
          orderBy: { order: "asc" },
          include: { options: true, category: true },
        },
      },
    });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });
    res.json(quiz);
  } catch (err) {
    console.error("[GET /api/quizzes/:id]", err);
    res.status(500).json({ error: "Не удалось загрузить квиз" });
  }
});

// Извлекает и валидирует поля настроек квиза из тела запроса.
// Все поля необязательны — если не переданы, просто не попадают в data.
function pickQuizSettings(body) {
  const data = {};
  if (body.shuffleQuestions !== undefined) data.shuffleQuestions = !!body.shuffleQuestions;
  if (body.shuffleAnswers !== undefined) data.shuffleAnswers = !!body.shuffleAnswers;
  if (body.showCorrectAnswers !== undefined) data.showCorrectAnswers = !!body.showCorrectAnswers;
  if (body.defaultTimeLimit !== undefined) {
    const n = Number(body.defaultTimeLimit);
    data.defaultTimeLimit = n > 0 ? n : 20;
  }
  return data;
}

// Создать новый (пустой) квиз
quizzesRouter.post("/", async (req, res) => {
  try {
    const title = (req.body.title || "").trim();
    if (!title) return res.status(400).json({ error: "Название квиза обязательно" });

    const quiz = await prisma.quiz.create({
      data: { title, ownerId: req.user.id, ...pickQuizSettings(req.body) },
    });
    res.status(201).json(quiz);
  } catch (err) {
    console.error("[POST /api/quizzes]", err);
    res.status(500).json({ error: "Не удалось создать квиз" });
  }
});

// Переименовать квиз и/или обновить его настройки (категории вопросов,
// перемешивание, показ правильного ответа, время по умолчанию)
quizzesRouter.put("/:id", async (req, res) => {
  try {
    const title = (req.body.title || "").trim();
    if (!title) return res.status(400).json({ error: "Название квиза обязательно" });

    const existing = await prisma.quiz.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: "Квиз не найден" });
    if (existing.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const quiz = await prisma.quiz.update({
      where: { id: req.params.id },
      data: { title, ...pickQuizSettings(req.body) },
    });
    res.json(quiz);
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "Квиз не найден" });
    console.error("[PUT /api/quizzes/:id]", err);
    res.status(500).json({ error: "Не удалось обновить квиз" });
  }
});

// Удалить квиз (каскадно вопросы/варианты — см. onDelete в схеме; пока схема без cascade,
// поэтому сначала чистим вопросы вручную)
quizzesRouter.delete("/:id", async (req, res) => {
  try {
    const quizId = req.params.id;

    const existing = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!existing) return res.status(404).json({ error: "Квиз не найден" });
    if (existing.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const questionIds = (
      await prisma.question.findMany({ where: { quizId }, select: { id: true } })
    ).map((q) => q.id);

    await prisma.$transaction([
      prisma.answerOption.deleteMany({ where: { questionId: { in: questionIds } } }),
      prisma.question.deleteMany({ where: { quizId } }),
      prisma.quiz.delete({ where: { id: quizId } }),
    ]);

    res.status(204).end();
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "Квиз не найден" });
    console.error("[DELETE /api/quizzes/:id]", err);
    res.status(500).json({ error: "Не удалось удалить квиз" });
  }
});

quizzesRouter.post("/:id/import", async (req, res) => {
  try {
    const quizId = req.params.id;
    const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const amount = Number(req.body.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 10) {
      return res.status(400).json({ error: "amount должен быть от 1 до 10" });
    }

    const mapped = await fetchTriviaQuestions({
      amount,
      category: req.body.category,
      timeLimit: quiz.defaultTimeLimit,
    });

    let order = await prisma.question.count({ where: { quizId } });
    const created = [];
    for (const question of mapped) {
      order += 1;
      created.push(
        await prisma.question.create({
          data: {
            quizId,
            type: question.type,
            answerMode: question.answerMode,
            text: question.text,
            timeLimit: question.timeLimit,
            order,
            options: { create: question.options },
          },
          include: { options: true },
        })
      );
    }
    res.status(201).json({ imported: created.length, questions: created });
  } catch (err) {
    console.error("[POST /api/quizzes/:id/import]", err);
    res.status(502).json({ error: err.message || "Не удалось импортировать вопросы" });
  }
});

// ---------- Вопросы ----------

// Добавить вопрос в квиз
quizzesRouter.post("/:id/questions", async (req, res) => {
  try {
    const quizId = req.params.id;
    const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const error = validateQuestionPayload(req.body);
    if (error) return res.status(400).json({ error });

    const { type, answerMode, text, imageUrl, timeLimit, options, categoryId } = req.body;

    if (categoryId) {
      const category = await prisma.category.findUnique({ where: { id: categoryId } });
      if (!category || category.ownerId !== req.user.id) {
        return res.status(400).json({ error: "Указанная категория не найдена" });
      }
    }

    const currentCount = await prisma.question.count({ where: { quizId } });

    const question = await prisma.question.create({
      data: {
        quizId,
        type,
        answerMode,
        text: text.trim(),
        imageUrl: type === "IMAGE" ? imageUrl.trim() : null,
        timeLimit: Number(timeLimit) > 0 ? Number(timeLimit) : 20,
        categoryId: categoryId || null,
        order: currentCount + 1,
        options: {
          create: options.map((o) => ({ text: o.text.trim(), isCorrect: !!o.isCorrect })),
        },
      },
      include: { options: true, category: true },
    });

    res.status(201).json(question);
  } catch (err) {
    console.error("[POST /api/quizzes/:id/questions]", err);
    res.status(500).json({ error: "Не удалось добавить вопрос" });
  }
});

// Обновить вопрос (текст/тип/варианты — варианты пересоздаются целиком, так проще и надёжнее)
quizzesRouter.put("/:quizId/questions/:questionId", async (req, res) => {
  try {
    const { quizId, questionId } = req.params;

    const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const existing = await prisma.question.findUnique({ where: { id: questionId } });
    if (!existing || existing.quizId !== quizId) {
      return res.status(404).json({ error: "Вопрос не найден" });
    }

    const error = validateQuestionPayload(req.body);
    if (error) return res.status(400).json({ error });

    const { type, answerMode, text, imageUrl, timeLimit, options, categoryId } = req.body;

    if (categoryId) {
      const category = await prisma.category.findUnique({ where: { id: categoryId } });
      if (!category || category.ownerId !== req.user.id) {
        return res.status(400).json({ error: "Указанная категория не найдена" });
      }
    }

    const [, question] = await prisma.$transaction([
      prisma.answerOption.deleteMany({ where: { questionId } }),
      prisma.question.update({
        where: { id: questionId },
        data: {
          type,
          answerMode,
          text: text.trim(),
          imageUrl: type === "IMAGE" ? imageUrl.trim() : null,
          timeLimit: Number(timeLimit) > 0 ? Number(timeLimit) : 20,
          categoryId: categoryId || null,
          options: {
            create: options.map((o) => ({ text: o.text.trim(), isCorrect: !!o.isCorrect })),
          },
        },
        include: { options: true, category: true },
      }),
    ]);

    res.json(question);
  } catch (err) {
    console.error("[PUT /api/quizzes/:quizId/questions/:questionId]", err);
    res.status(500).json({ error: "Не удалось обновить вопрос" });
  }
});

// Удалить вопрос
quizzesRouter.delete("/:quizId/questions/:questionId", async (req, res) => {
  try {
    const { quizId, questionId } = req.params;

    const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const existing = await prisma.question.findUnique({ where: { id: questionId } });
    if (!existing || existing.quizId !== quizId) {
      return res.status(404).json({ error: "Вопрос не найден" });
    }

    await prisma.$transaction([
      prisma.answerOption.deleteMany({ where: { questionId } }),
      prisma.question.delete({ where: { id: questionId } }),
    ]);

    res.status(204).end();
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "Вопрос не найден" });
    console.error("[DELETE /api/quizzes/:quizId/questions/:questionId]", err);
    res.status(500).json({ error: "Не удалось удалить вопрос" });
  }
});

// ---------- История запусков (личный кабинет организатора) ----------

// Список всех сессий (запусков) конкретного квиза — для истории у организатора
quizzesRouter.get("/:id/sessions", async (req, res) => {
  try {
    const quiz = await prisma.quiz.findUnique({ where: { id: req.params.id } });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const sessions = await prisma.quizSession.findMany({
      where: { quizId: quiz.id },
      orderBy: { createdAt: "desc" },
      include: { participants: { select: { score: true } } },
    });

    res.json(
      sessions.map((s) => {
        const scores = s.participants.map((p) => p.score).sort((a, b) => b - a);
        return {
          id: s.id,
          roomCode: s.roomCode,
          status: s.status,
          createdAt: s.createdAt,
          startedAt: s.startedAt,
          finishedAt: s.finishedAt,
          participantsCount: s.participants.length,
          topScore: scores[0] ?? null,
        };
      })
    );
  } catch (err) {
    console.error("[GET /api/quizzes/:id/sessions]", err);
    res.status(500).json({ error: "Не удалось загрузить историю запусков" });
  }
});

// Полная карточка одной сессии с лидербордом — для организатора
quizzesRouter.get("/:id/sessions/:sessionId", async (req, res) => {
  try {
    const { id: quizId, sessionId } = req.params;

    const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!quiz) return res.status(404).json({ error: "Квиз не найден" });
    if (quiz.ownerId !== req.user.id) return res.status(403).json({ error: "Это не ваш квиз" });

    const session = await prisma.quizSession.findUnique({
      where: { id: sessionId },
      include: {
        participants: {
          orderBy: { score: "desc" },
          select: { nickname: true, score: true },
        },
      },
    });
    if (!session || session.quizId !== quizId) {
      return res.status(404).json({ error: "Сессия не найдена" });
    }

    res.json({
      id: session.id,
      roomCode: session.roomCode,
      status: session.status,
      createdAt: session.createdAt,
      startedAt: session.startedAt,
      finishedAt: session.finishedAt,
      leaderboard: session.participants,
    });
  } catch (err) {
    console.error("[GET /api/quizzes/:id/sessions/:sessionId]", err);
    res.status(500).json({ error: "Не удалось загрузить сессию" });
  }
});

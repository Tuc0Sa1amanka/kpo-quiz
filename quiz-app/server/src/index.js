import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { prisma } from "./db.js";
import { registerQuizHandlers } from "./sockets/quizSocket.js";
import { quizzesRouter } from "./routes/quizzes.js";
import { authRouter } from "./routes/auth.js";
import { meRouter } from "./routes/me.js";
import { categoriesRouter } from "./routes/categories.js";
import { requireAuth, verifyToken } from "./auth.js";
import { UPLOADS_DIR } from "./upload.js";

const PORT = process.env.PORT || 3001;

// Убираем завершающий слэш(и) — некоторые UI (например, поле переменных в Railway)
// нормализуют введённый URL и сами дописывают "/", из-за чего строгое сравнение
// с заголовком Origin (который браузер всегда шлёт без слэша) ломает CORS.
// Плюс поддерживаем несколько разрешённых адресов через запятую (например,
// продакшен-домен Vercel + его preview-деплои).
const stripTrailingSlash = (url) => url.trim().replace(/\/+$/, "");

const ALLOWED_ORIGINS = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map(stripTrailingSlash)
  .filter(Boolean);

function isOriginAllowed(origin) {
  // Запросы без Origin (curl, health-check, серверные вызовы) — пропускаем
  if (!origin) return true;
  return ALLOWED_ORIGINS.includes(stripTrailingSlash(origin));
}

const corsOptionsDelegate = (origin, callback) => {
  if (isOriginAllowed(origin)) {
    callback(null, true);
  } else {
    console.warn(`[cors] отклонён запрос с origin: ${origin}`);
    callback(new Error("Not allowed by CORS"));
  }
};

const app = express();
app.use(cors({ origin: corsOptionsDelegate }));
app.use(express.json());

// Загруженные картинки вопросов — отдаём как обычные статические файлы
app.use("/uploads", express.static(UPLOADS_DIR));

// Простой health-check + проверка, что Prisma подключена к БД
app.get("/api/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "connected" });
  } catch (err) {
    res.status(500).json({ status: "ok", db: "not connected", error: err.message });
  }
});

// Регистрация и логин — открытые эндпоинты
app.use("/api/auth", authRouter);

// CRUD для квизов и вопросов — доступен только авторизованным организаторам
app.use("/api/quizzes", requireAuth("ORGANIZER"), quizzesRouter);

// CRUD для категорий вопросов — тоже только организатор, категории свои у каждого
app.use("/api/categories", requireAuth("ORGANIZER"), categoriesRouter);

// Личный кабинет: история участия в квизах — доступен любому авторизованному пользователю
app.use("/api/me", requireAuth(), meRouter);

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { origin: (origin, callback) => callback(null, isOriginAllowed(origin)) },
});

// Токен передаётся клиентом при подключении (socket.handshake.auth.token).
// И организатору, и участнику по ТЗ нужна авторизация — если токен невалиден,
// socket.data.user будет null, и это проверяется в обработчиках событий.
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  socket.data.user = token ? verifyToken(token) : null;
  next();
});

io.on("connection", (socket) => {
  console.log(`[socket] клиент подключился: ${socket.id}`);

  registerQuizHandlers(io, socket);

  socket.on("disconnect", () => {
    console.log(`[socket] клиент отключился: ${socket.id}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});

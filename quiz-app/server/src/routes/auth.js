import { Router } from "express";
import { prisma } from "../db.js";
import { hashPassword, verifyPassword, signToken, requireAuth } from "../auth.js";

export const authRouter = Router();

const ROLES = ["ORGANIZER", "PARTICIPANT"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

authRouter.post("/register", async (req, res) => {
  try {
    const email = (req.body.email || "").trim().toLowerCase();
    const password = req.body.password || "";
    const role = req.body.role;

    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Некорректный email" });
    if (password.length < 6) return res.status(400).json({ error: "Пароль должен быть от 6 символов" });
    if (!ROLES.includes(role)) return res.status(400).json({ error: `role должен быть одним из: ${ROLES.join(", ")}` });

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(409).json({ error: "Пользователь с таким email уже зарегистрирован" });

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({ data: { email, passwordHash, role } });

    const token = signToken(user);
    res.status(201).json({ token, user: publicUser(user) });
  } catch (err) {
    console.error("[POST /api/auth/register]", err);
    res.status(500).json({ error: "Не удалось зарегистрироваться" });
  }
});

authRouter.post("/login", async (req, res) => {
  try {
    const email = (req.body.email || "").trim().toLowerCase();
    const password = req.body.password || "";

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(401).json({ error: "Неверный email или пароль" });

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: "Неверный email или пароль" });

    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error("[POST /api/auth/login]", err);
    res.status(500).json({ error: "Не удалось войти" });
  }
});

// Проверка токена при перезагрузке страницы на клиенте — восстановить сессию
authRouter.get("/me", requireAuth(), async (req, res) => {
  res.json({ user: req.user });
});

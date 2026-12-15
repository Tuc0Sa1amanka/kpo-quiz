import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "change-me-later";
const TOKEN_TTL = "7d";

export function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export function signToken(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, {
    expiresIn: TOKEN_TTL,
  });
}

/** Декодирует токен, возвращает payload или null (не бросает исключение). */
export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * Express-мидлварь: требует валидный JWT в заголовке Authorization: Bearer <token>.
 * Если передан requiredRole — дополнительно проверяет роль пользователя.
 * Кладёт данные пользователя в req.user = { id, email, role }.
 */
export function requireAuth(requiredRole) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: "Требуется авторизация" });

    const payload = verifyToken(token);
    if (!payload) return res.status(401).json({ error: "Невалидный или истёкший токен" });

    if (requiredRole && payload.role !== requiredRole) {
      return res.status(403).json({ error: "Недостаточно прав" });
    }

    req.user = payload;
    next();
  };
}

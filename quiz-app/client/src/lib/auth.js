const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3001";
const STORAGE_KEY = "quizapp_auth";

async function authRequest(path, body) {
  const res = await fetch(`${SERVER_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Ошибка запроса");
  return data; // { token, user }
}

export function register(email, password, role) {
  return authRequest("/api/auth/register", { email, password, role });
}

export function login(email, password) {
  return authRequest("/api/auth/login", { email, password });
}

export function saveAuth({ token, user }) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
}

export function loadAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEY);
}

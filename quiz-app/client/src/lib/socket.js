import { io } from "socket.io-client";
import { loadAuth } from "./auth";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3001";

// autoConnect: false — подключаемся вручную из компонента,
// чтобы явно видеть жизненный цикл соединения.
export const socket = io(SERVER_URL, { autoConnect: false });

/** Перечитывает токен из localStorage и кладёт его в auth-параметры сокета перед connect(). */
export function refreshSocketAuth() {
  const auth = loadAuth();
  socket.auth = { token: auth?.token || null };
}

import { useState } from "react";
import { login, register } from "../lib/auth";

// Переключаемая форма логин/регистрация. При регистрации нужно выбрать роль —
// она фиксируется на аккаунте (организатор или участник).
export default function AuthView({ onAuthenticated }) {
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("PARTICIPANT");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = mode === "login" ? await login(email, password) : await register(email, password, role);
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 480, margin: "0 auto" }}>
      <div className="tabs">
        <button
          type="button"
          className={mode === "login" ? "active" : ""}
          onClick={() => {
            setMode("login");
            setError(null);
          }}
        >
          Вход
        </button>
        <button
          type="button"
          className={mode === "register" ? "active" : ""}
          onClick={() => {
            setMode("register");
            setError(null);
          }}
        >
          Регистрация
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="row">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
        </div>
        <div className="row">
          <input
            type="password"
            placeholder="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {mode === "register" && (
          <div className="row card-muted" style={{ borderRadius: 8, padding: "12px 14px", alignItems: "center" }}>
            <span className="muted" style={{ marginRight: 4 }}>Роль:</span>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <input
                type="radio"
                name="role"
                style={{ flex: "0 0 auto" }}
                checked={role === "ORGANIZER"}
                onChange={() => setRole("ORGANIZER")}
              />
              Организатор
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <input
                type="radio"
                name="role"
                style={{ flex: "0 0 auto" }}
                checked={role === "PARTICIPANT"}
                onChange={() => setRole("PARTICIPANT")}
              />
              Участник
            </label>
          </div>
        )}

        {error && <p className="error">{error}</p>}

        <div className="row">
          <button type="submit" disabled={loading || !email || !password}>
            {loading ? "Подождите..." : mode === "login" ? "Войти" : "Зарегистрироваться"}
          </button>
        </div>
      </form>

      {mode === "register" && (
        <p className="muted" style={{ textAlign: "center" }}>
          Роль фиксируется на аккаунте после регистрации
        </p>
      )}

      {mode === "login" && (
        <p className="muted" style={{ textAlign: "center" }}>
          Демо-организатор: demo@quiz.app / demo1234
        </p>
      )}
    </div>
  );
}

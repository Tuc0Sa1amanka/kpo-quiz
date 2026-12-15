import { useEffect, useState } from "react";
import { socket, refreshSocketAuth } from "./lib/socket";
import { loadAuth, saveAuth, clearAuth } from "./lib/auth";
import AuthView from "./views/AuthView";
import OrganizerView from "./views/OrganizerView";
import ParticipantView from "./views/ParticipantView";
import OrganizerHistory from "./views/OrganizerHistory";
import ParticipantHistory from "./views/ParticipantHistory";

export default function App() {
  const [connected, setConnected] = useState(false);
  const [auth, setAuth] = useState(() => loadAuth()); // { token, user } | null
  const [tab, setTab] = useState("main"); // "main" | "history"

  // Подключаем сокет только когда есть авторизация; при смене auth — переподключаемся
  // с актуальным токеном, чтобы сервер знал, кто это.
  useEffect(() => {
    if (!auth) {
      socket.disconnect();
      setConnected(false);
      return;
    }

    refreshSocketAuth();
    socket.connect();

    function onConnect() {
      setConnected(true);
    }
    function onDisconnect() {
      setConnected(false);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.disconnect();
    };
  }, [auth]);

  function handleAuthenticated(data) {
    saveAuth(data);
    setAuth(data);
  }

  function handleLogout() {
    clearAuth();
    setAuth(null);
    setTab("main");
  }

  return (
    <div className="page">
      <div className="topbar">
        <h1>Quiz App</h1>
        <div className="topbar-user">
          <div className="status-row">
            <span className={`dot ${connected ? "dot-on" : "dot-off"}`} />
            <span className="muted">{connected ? "Соединение установлено" : "Нет соединения"}</span>
          </div>
          {auth && (
            <>
              <span className="muted">
                {auth.user.email} · {auth.user.role === "ORGANIZER" ? "организатор" : "участник"}
              </span>
              <button onClick={handleLogout}>Выйти</button>
            </>
          )}
        </div>
      </div>

      {!auth && <AuthView onAuthenticated={handleAuthenticated} />}

      {auth && (
        <>
          {auth.user.role === "ORGANIZER" && (
            <>
              <div className="tabs">
                <button className={tab === "main" ? "active" : ""} onClick={() => setTab("main")}>
                  Мои квизы
                </button>
                <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
                  История запусков
                </button>
              </div>
              {tab === "main" ? <OrganizerView /> : <OrganizerHistory />}
            </>
          )}
          {auth.user.role === "PARTICIPANT" && (
            <>
              <div className="tabs">
                <button className={tab === "main" ? "active" : ""} onClick={() => setTab("main")}>
                  Играть
                </button>
                <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
                  Моя история
                </button>
              </div>
              {tab === "main" ? <ParticipantView /> : <ParticipantHistory />}
            </>
          )}
        </>
      )}
    </div>
  );
}

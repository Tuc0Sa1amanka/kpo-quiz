import { useEffect, useState } from "react";
import { fetchQuizzes, fetchQuizSessions, fetchQuizSession } from "../lib/api";
import Podium from "./Podium";

const STATUS_LABELS = {
  PENDING: "ожидает старта",
  ACTIVE: "идёт сейчас",
  FINISHED: "завершён",
};

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("ru-RU");
}

// Личный кабинет организатора: выбираем квиз -> видим все его запуски (сессии) ->
// открываем конкретный запуск и смотрим итоговый лидерборд.
export default function OrganizerHistory() {
  const [quizzes, setQuizzes] = useState([]);
  const [selectedQuizId, setSelectedQuizId] = useState("");
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchQuizzes()
      .then(setQuizzes)
      .catch((err) => setError(err.message));
  }, []);

  function openQuiz(quizId) {
    setSelectedQuizId(quizId);
    setSelectedSession(null);
    setError(null);
    setLoading(true);
    fetchQuizSessions(quizId)
      .then(setSessions)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  function openSession(sessionId) {
    setError(null);
    fetchQuizSession(selectedQuizId, sessionId)
      .then(setSelectedSession)
      .catch((err) => setError(err.message));
  }

  // Подробности конкретного запуска
  if (selectedSession) {
    return (
      <div>
        <button className="ghost" onClick={() => setSelectedSession(null)}>← Назад к списку запусков</button>
        <div className="card" style={{ marginTop: 12 }}>
          <h2>Запуск {selectedSession.roomCode}</h2>
          <p className="muted">
            {STATUS_LABELS[selectedSession.status] ?? selectedSession.status} · начат:{" "}
            {formatDate(selectedSession.startedAt)} · завершён: {formatDate(selectedSession.finishedAt)}
          </p>
          {selectedSession.leaderboard.length === 0 && <p className="muted">Никто не подключился.</p>}
          {selectedSession.leaderboard.length > 0 && <Podium list={selectedSession.leaderboard} />}
        </div>
      </div>
    );
  }

  // Список запусков выбранного квиза
  if (selectedQuizId) {
    return (
      <div>
        <button className="ghost" onClick={() => setSelectedQuizId("")}>← Назад к списку квизов</button>
        <h2 style={{ marginTop: 12 }}>История запусков</h2>
        {error && <p className="error">{error}</p>}
        {loading && <p className="muted">Загрузка...</p>}
        {!loading && sessions.length === 0 && <p className="muted">Этот квиз ещё ни разу не запускали.</p>}
        {sessions.map((s) => (
          <div className="item-card" key={s.id}>
            <span>
              <span className="item-title">
                {s.roomCode} · {STATUS_LABELS[s.status] ?? s.status}
              </span>
              <br />
              <span className="muted">
                {formatDate(s.createdAt)} · участников: {s.participantsCount}
                {s.topScore !== null ? ` · лучший результат: ${s.topScore}` : ""}
              </span>
            </span>
            <button className="ghost" onClick={() => openSession(s.id)}>Подробнее</button>
          </div>
        ))}
      </div>
    );
  }

  // Список квизов организатора — выбираем, для какого смотреть историю
  return (
    <div>
      <h2>История запусков</h2>
      {error && <p className="error">{error}</p>}
      {quizzes.length === 0 && <p className="muted">У тебя пока нет квизов.</p>}
      {quizzes.map((q) => (
        <div className="item-card" key={q.id}>
          <span className="item-title">{q.title}</span>
          <button className="ghost" onClick={() => openQuiz(q.id)}>Показать запуски</button>
        </div>
      ))}
    </div>
  );
}

import { useEffect, useState } from "react";
import { fetchMyHistory, fetchMyHistoryDetail } from "../lib/api";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("ru-RU");
}

// Личный кабинет участника: список квизов, в которых он участвовал,
// с местом в лидерборде, и разбор ответов по каждому вопросу.
export default function ParticipantHistory() {
  const [history, setHistory] = useState([]);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMyHistory()
      .then(setHistory)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  function openDetail(sessionId) {
    setError(null);
    fetchMyHistoryDetail(sessionId)
      .then(setDetail)
      .catch((err) => setError(err.message));
  }

  // Разбор одного прохождения по вопросам
  if (detail) {
    return (
      <div>
        <button className="ghost" onClick={() => setDetail(null)}>← Назад к истории</button>
        <div className="card" style={{ marginTop: 12 }}>
          <h2>{detail.quizTitle}</h2>
          <p className="muted">
            Итоговый счёт: {detail.score} · завершён: {formatDate(detail.finishedAt)}
          </p>
        </div>

        {detail.breakdown.map((q) => (
          <div className="card" key={q.questionId}>
            <strong>
              {q.order}. {q.text}
            </strong>
            {q.imageUrl && (
              <div>
                <img
                  src={q.imageUrl}
                  alt=""
                  style={{ maxWidth: "100%", maxHeight: 160, borderRadius: 8, margin: "6px 0" }}
                />
              </div>
            )}
            <div style={{ margin: "6px 0" }}>
              {!q.answered && <span className="muted">Ты не успел(а) ответить</span>}
              {q.answered && (
                <span className={q.isCorrect ? "success" : "error"}>
                  {q.isCorrect ? `Верно, +${q.pointsEarned}` : "Неверно"}
                </span>
              )}
            </div>
            <ul className="vote-list">
              {q.options.map((o) => (
                <li
                  key={o.id}
                  className={o.isCorrect ? "success" : q.selectedOptionIds.includes(o.id) ? "error" : ""}
                >
                  {o.text}
                  {o.isCorrect ? " ✅" : ""}
                  {!o.isCorrect && q.selectedOptionIds.includes(o.id) ? " (твой ответ)" : ""}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    );
  }

  // Список прохождений
  return (
    <div>
      <h2>Моя история</h2>
      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Загрузка...</p>}
      {!loading && history.length === 0 && <p className="muted">Ты пока не участвовал(а) ни в одном квизе.</p>}
      {history.map((h) => (
        <div className="item-card" key={h.sessionId}>
          <span>
            <span className="item-title">{h.quizTitle}</span>{" "}
            <span className="muted">({formatDate(h.joinedAt)})</span>
            <br />
            <span className="muted">
              счёт: {h.score} · место: {h.rank} из {h.totalParticipants}
            </span>
          </span>
          <button className="ghost" onClick={() => openDetail(h.sessionId)}>Подробнее</button>
        </div>
      ))}
    </div>
  );
}

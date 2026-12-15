import { useEffect, useState } from "react";
import { socket } from "../lib/socket";
import { fetchQuizzes, deleteQuiz } from "../lib/api";
import QuizEditor from "./QuizEditor";
import Podium from "./Podium";

// Экран для организатора:
// screen "list"  — список своих квизов: создать / редактировать / удалить / запустить
// screen "edit"  — редактор конкретного квиза (или создание нового)
// после запуска (roomCode !== null) — управление живой сессией квиза
export default function OrganizerView() {
  const [screen, setScreen] = useState("list"); // "list" | "edit"
  const [editingQuizId, setEditingQuizId] = useState(null); // null = создаём новый

  const [quizzes, setQuizzes] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [selectedQuizId, setSelectedQuizId] = useState("");

  const [roomCode, setRoomCode] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [quizStatus, setQuizStatus] = useState("PENDING"); // PENDING | ACTIVE | FINISHED
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [results, setResults] = useState(null);
  const [finalLeaderboard, setFinalLeaderboard] = useState(null);

  function reloadQuizzes() {
    fetchQuizzes()
      .then(setQuizzes)
      .catch((err) => setLoadError(err.message));
  }

  useEffect(() => {
    reloadQuizzes();
  }, []);

  useEffect(() => {
    function onParticipantsUpdate(list) {
      setParticipants(list);
    }
    function onQuestionShow(question) {
      setCurrentQuestion(question);
      setResults(null);
    }
    function onQuestionResults(data) {
      setResults(data);
    }
    function onQuizFinished(data) {
      setQuizStatus("FINISHED");
      setCurrentQuestion(null);
      setFinalLeaderboard(data.leaderboard);
    }

    socket.on("participants:update", onParticipantsUpdate);
    socket.on("question:show", onQuestionShow);
    socket.on("question:results", onQuestionResults);
    socket.on("quiz:finished", onQuizFinished);

    return () => {
      socket.off("participants:update", onParticipantsUpdate);
      socket.off("question:show", onQuestionShow);
      socket.off("question:results", onQuestionResults);
      socket.off("quiz:finished", onQuizFinished);
    };
  }, []);

  function handleCreateSession(quizId) {
    socket.emit("organizer:create_session", { quizId }, (res) => {
      if (res.ok) {
        setSelectedQuizId(quizId);
        setRoomCode(res.roomCode);
      } else {
        alert(res.error);
      }
    });
  }

  async function handleDeleteQuiz(quizId) {
    if (!confirm("Удалить этот квиз вместе со всеми вопросами?")) return;
    try {
      await deleteQuiz(quizId);
      reloadQuizzes();
    } catch (err) {
      alert(err.message);
    }
  }

  function handleStart() {
    socket.emit("organizer:start_quiz", { roomCode }, (res) => {
      if (res.ok) {
        setQuizStatus("ACTIVE");
      } else {
        alert(res.error);
      }
    });
  }

  // Экран редактора: создание нового квиза или правка существующего
  if (screen === "edit") {
    return (
      <QuizEditor
        quizId={editingQuizId}
        onBack={() => {
          setScreen("list");
          reloadQuizzes();
        }}
      />
    );
  }

  // Экран списка своих квизов, комната ещё не создана
  if (!roomCode) {
    return (
      <div>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>Мои квизы</h2>
          <button
            className="primary-action"
            onClick={() => {
              setEditingQuizId(null);
              setScreen("edit");
            }}
          >
            + Новый квиз
          </button>
        </div>

        {loadError && <p className="error">Ошибка загрузки: {loadError}</p>}
        {!loadError && quizzes.length === 0 && (
          <p className="muted">У тебя пока нет квизов — создай первый.</p>
        )}

        {quizzes.map((q) => (
          <div className="item-card" key={q.id}>
            <span className="item-title">
              {q.title}{" "}
              <span className="muted">· {q.questionsCount} вопросов</span>
            </span>
            <span className="item-actions">
              <button
                className="ghost"
                onClick={() => {
                  setEditingQuizId(q.id);
                  setScreen("edit");
                }}
              >
                Редактировать
              </button>
              <button
                className="primary-action"
                disabled={q.questionsCount === 0}
                onClick={() => handleCreateSession(q.id)}
              >
                Запустить
              </button>
              <button className="danger" onClick={() => handleDeleteQuiz(q.id)}>
                Удал.
              </button>
            </span>
          </div>
        ))}

        <div className="add-item-row">
          <button
            onClick={() => {
              setEditingQuizId(null);
              setScreen("edit");
            }}
          >
            + создать ещё один квиз
          </button>
        </div>
      </div>
    );
  }

  // Шаг 2: комната создана, ждём участников / показываем ход игры
  return (
    <div>
      {quizStatus === "PENDING" && (
        <>
          <div className="card" style={{ textAlign: "center" }}>
            <p className="muted">Код комнаты — сообщи участникам:</p>
            <div className="room-code-box">
              <span className="room-code">{roomCode}</span>
            </div>
            <p className="muted" style={{ marginTop: 8 }}>Участники вводят его для входа</p>
          </div>

          <div className="card">
            <h2>Участники ({participants.length})</h2>
            {participants.length === 0 && (
              <p className="muted">Ожидание подключения новых участников...</p>
            )}
            {participants.length > 0 && (
              <p style={{ lineHeight: 2 }}>
                {participants.map((p, i) => (
                  <span key={i} style={{ marginRight: 14 }}>
                    ● {p.nickname}
                  </span>
                ))}
              </p>
            )}
            <button className="primary-action" disabled={participants.length === 0} onClick={handleStart}>
              Начать квиз
            </button>
          </div>
        </>
      )}

      {quizStatus === "ACTIVE" && currentQuestion && !results && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <p className="muted" style={{ margin: 0 }}>
              Вопрос {currentQuestion.index + 1} из {currentQuestion.total}
            </p>
            <QuestionTimer timeLimit={currentQuestion.timeLimit} questionId={currentQuestion.questionId} />
          </div>
          <p className="question-text">{currentQuestion.text}</p>
          {currentQuestion.imageUrl && (
            <img
              src={currentQuestion.imageUrl}
              alt=""
              style={{ maxWidth: "100%", maxHeight: 260, borderRadius: 8, margin: "8px auto", display: "block" }}
            />
          )}
          <ul className="vote-list">
            {currentQuestion.options.map((o, i) => (
              <li key={o.id}>
                {String.fromCharCode(65 + i)}. {o.text}
              </li>
            ))}
          </ul>
          <p className="muted" style={{ textAlign: "center", marginTop: 12 }}>
            Ответили {participants.filter((p) => p.answeredCurrent).length} из {participants.length}
          </p>
        </div>
      )}

      {quizStatus === "ACTIVE" && results && (
        <div className="card">
          <h2>Результаты вопроса</h2>
          <Podium list={results.leaderboard} />
        </div>
      )}

      {quizStatus === "FINISHED" && finalLeaderboard && (
        <div className="card">
          <h2>Квиз завершён 🏁</h2>
          <Podium list={finalLeaderboard} />
          <div className="row" style={{ marginTop: 16 }}>
            <button onClick={() => setRoomCode(null)}>Завершить / В дашборд</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Локальный обратный отсчёт (сервер сам переключает вопрос по истечении timeLimit,
// здесь только визуальный таймер — держим его синхронным с началом вопроса).
function QuestionTimer({ timeLimit, questionId }) {
  const [secondsLeft, setSecondsLeft] = useState(timeLimit);

  useEffect(() => {
    setSecondsLeft(timeLimit);
    const interval = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [questionId, timeLimit]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  return <span className="timer-badge">{mm}:{ss}</span>;
}

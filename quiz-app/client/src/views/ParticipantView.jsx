import { useEffect, useState } from "react";
import { socket } from "../lib/socket";
import Podium from "./Podium";

// Экран для участника: ввести код комнаты и ник -> дождаться вопросов -> отвечать.
export default function ParticipantView() {
  const [joined, setJoined] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [joinError, setJoinError] = useState(null);

  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [answered, setAnswered] = useState(false);
  const [results, setResults] = useState(null);
  const [finalLeaderboard, setFinalLeaderboard] = useState(null);
  const [myNickname, setMyNickname] = useState("");

  useEffect(() => {
    function onQuestionShow(question) {
      setCurrentQuestion(question);
      setSelectedIds([]);
      setAnswered(false);
      setResults(null);
    }
    function onQuestionResults(data) {
      setResults(data);
    }
    function onQuizFinished(data) {
      setCurrentQuestion(null);
      setFinalLeaderboard(data.leaderboard);
    }

    socket.on("question:show", onQuestionShow);
    socket.on("question:results", onQuestionResults);
    socket.on("quiz:finished", onQuizFinished);

    return () => {
      socket.off("question:show", onQuestionShow);
      socket.off("question:results", onQuestionResults);
      socket.off("quiz:finished", onQuizFinished);
    };
  }, []);

  function handleJoin() {
    setJoinError(null);
    socket.emit("participant:join", { roomCode: roomCode.trim().toUpperCase(), nickname }, (res) => {
      if (res.ok) {
        setJoined(true);
        setMyNickname(nickname.trim().slice(0, 20));
      } else {
        setJoinError(res.error);
      }
    });
  }

  function toggleOption(optionId) {
    if (answered || !currentQuestion) return;
    if (currentQuestion.answerMode === "SINGLE") {
      setSelectedIds([optionId]);
    } else {
      setSelectedIds((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
      );
    }
  }

  function submitAnswer() {
    if (selectedIds.length === 0 || !currentQuestion) return;
    socket.emit("participant:answer", {
      roomCode: roomCode.trim().toUpperCase(),
      questionId: currentQuestion.questionId,
      selectedOptionIds: selectedIds,
    });
    setAnswered(true);
  }

  if (!joined) {
    return (
      <div className="card" style={{ maxWidth: 480, margin: "0 auto" }}>
        <h2>Присоединиться к квизу</h2>
        <div className="row">
          <input
            placeholder="Код комнаты"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
            style={{ textTransform: "uppercase" }}
          />
        </div>
        <div className="row">
          <input placeholder="Твоё имя" value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </div>
        <button className="primary-action" disabled={!roomCode || !nickname} onClick={handleJoin}>
          Войти
        </button>
        {joinError && <p className="error">{joinError}</p>}
      </div>
    );
  }

  if (finalLeaderboard) {
    const myRank = finalLeaderboard.findIndex((p) => p.nickname === myNickname);
    return (
      <div className="card">
        <h2>Квиз завершён 🏁</h2>
        {myRank >= 0 && (
          <p className="muted" style={{ textAlign: "center" }}>
            Твоё место: <strong style={{ color: "var(--text-dark)" }}>{myRank + 1}</strong> из{" "}
            {finalLeaderboard.length}
          </p>
        )}
        <Podium list={finalLeaderboard} me={myNickname} />
      </div>
    );
  }

  if (results) {
    const wasCorrect = results.correctOptionIds.every((id) => selectedIds.includes(id)) &&
      selectedIds.every((id) => results.correctOptionIds.includes(id));
    return (
      <div className="card">
        <h2>{wasCorrect ? "Верно! ✅" : "Неверно ❌"}</h2>
        <p className="muted">Ждём следующий вопрос...</p>
      </div>
    );
  }

  if (currentQuestion) {
    return (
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
        <div className="options">
          {currentQuestion.options.map((o, i) => (
            <button
              key={o.id}
              className={`option-btn opt-${i % 6} ${selectedIds.includes(o.id) ? "selected" : ""}`}
              disabled={answered}
              onClick={() => toggleOption(o.id)}
            >
              {o.text}
            </button>
          ))}
        </div>
        <div className="row" style={{ justifyContent: "center" }}>
          <button
            style={{ flex: "0 0 auto" }}
            disabled={answered || selectedIds.length === 0}
            onClick={submitAnswer}
          >
            {answered ? "Ответ отправлен" : "Ответить"}
          </button>
        </div>
        {answered && (
          <p className="muted" style={{ textAlign: "center" }}>
            Ответ принят — ждём остальных участников
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="card">
      <p className="muted" style={{ textAlign: "center" }}>
        Ты в комнате. Ждём, пока организатор начнёт квиз...
      </p>
    </div>
  );
}

// Такой же обратный отсчёт, как у организатора — визуальный, синхронизируется
// с началом вопроса (реальное истечение времени контролирует сервер).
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

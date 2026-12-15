import test from "node:test";
import assert from "node:assert/strict";

const enabled = process.env.RUN_INTEGRATION === "true";
const baseUrl = process.env.INTEGRATION_BASE_URL || "http://localhost:3001";
const timeoutMs = 25_000;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(path, { token, method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.ok(response.ok, `${method} ${path}: ${response.status} ${text}`);
  return data;
}

class SocketIoTestClient {
  constructor(token) {
    this.token = token;
    this.socket = null;
    this.nextAckId = 0;
    this.events = new Map();
    this.waiters = new Map();
  }

  async connect() {
    const wsUrl = `${baseUrl.replace(/^http/, "ws")}/socket.io/?EIO=4&transport=websocket`;
    this.socket = new WebSocket(wsUrl);
    this.socket.addEventListener("message", (message) => this.handleMessage(String(message.data)));

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Socket.IO handshake timeout")), timeoutMs);
      this.socket.addEventListener("message", (message) => {
        if (String(message.data).startsWith("0")) {
          this.socket.send(`40${JSON.stringify({ token: this.token })}`);
        }
        if (String(message.data).startsWith("40{")) {
          clearTimeout(timer);
          resolve();
        }
      });
      this.socket.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("WebSocket connection failed"));
      });
    });
  }

  handleMessage(packet) {
    if (packet.startsWith("42")) {
      const [eventName, payload] = JSON.parse(packet.slice(2));
      const queue = this.events.get(eventName) || [];
      queue.push(payload);
      this.events.set(eventName, queue);
      const waiters = this.waiters.get(eventName) || [];
      const waiter = waiters.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.resolve(payload);
      }
      return;
    }

    if (packet.startsWith("43")) {
      const match = packet.match(/^43(\d+)(.*)$/);
      if (!match) return;
      const waiter = this.waiters.get(`ack:${match[1]}`)?.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        const [result] = JSON.parse(match[2]);
        waiter.resolve(result);
      }
    }
  }

  waitForEvent(eventName, timeout = timeoutMs) {
    const queued = this.events.get(eventName) || [];
    if (queued.length) return Promise.resolve(queued.shift());
    return new Promise((resolve, reject) => {
      const waiters = this.waiters.get(eventName) || [];
      const waiter = {
        resolve,
        timer: setTimeout(() => reject(new Error(`Timeout waiting for ${eventName}`)), timeout),
      };
      waiters.push(waiter);
      this.waiters.set(eventName, waiters);
    });
  }

  emitWithAck(eventName, payload) {
    const id = this.nextAckId++;
    return new Promise((resolve, reject) => {
      const key = `ack:${id}`;
      const waiters = this.waiters.get(key) || [];
      const waiter = {
        resolve,
        timer: setTimeout(() => reject(new Error(`Timeout waiting for ack: ${eventName}`)), timeoutMs),
      };
      waiters.push(waiter);
      this.waiters.set(key, waiters);
      this.socket.send(`42${id}${JSON.stringify([eventName, payload])}`);
    });
  }

  emit(eventName, payload) {
    this.socket.send(`42${JSON.stringify([eventName, payload])}`);
  }

  close() {
    this.socket?.close();
  }
}

test(
  "интеграционный сценарий: организатор создаёт квиз, участник играет, ответ сохраняется",
  { skip: !enabled, timeout: 60_000 },
  async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const organizer = await request("/api/auth/register", {
      method: "POST",
      body: { email: `organizer-${suffix}@integration.test`, password: "testpass123", role: "ORGANIZER" },
    });
    const participant = await request("/api/auth/register", {
      method: "POST",
      body: { email: `participant-${suffix}@integration.test`, password: "testpass123", role: "PARTICIPANT" },
    });

    const quiz = await request("/api/quizzes", {
      method: "POST",
      token: organizer.token,
      body: { title: `Integration quiz ${suffix}`, showCorrectAnswers: true },
    });
    const question = await request(`/api/quizzes/${quiz.id}/questions`, {
      method: "POST",
      token: organizer.token,
      body: {
        type: "TEXT",
        answerMode: "SINGLE",
        text: "Интеграционный вопрос",
        timeLimit: 2,
        options: [
          { text: "Правильный вариант", isCorrect: true },
          { text: "Неправильный вариант", isCorrect: false },
        ],
      },
    });

    const organizerSocket = new SocketIoTestClient(organizer.token);
    const participantSocket = new SocketIoTestClient(participant.token);

    try {
      await Promise.all([organizerSocket.connect(), participantSocket.connect()]);
      const created = await organizerSocket.emitWithAck("organizer:create_session", { quizId: quiz.id });
      assert.equal(created.ok, true);

      const joined = await participantSocket.emitWithAck("participant:join", {
        roomCode: created.roomCode,
        nickname: `Player-${suffix.slice(-5)}`,
      });
      assert.equal(joined.ok, true);

      const questionShown = participantSocket.waitForEvent("question:show");
      const started = await organizerSocket.emitWithAck("organizer:start_quiz", { roomCode: created.roomCode });
      assert.equal(started.ok, true);
      const activeQuestion = await questionShown;
      assert.equal(activeQuestion.questionId, question.id);

      participantSocket.emit("participant:answer", {
        roomCode: created.roomCode,
        questionId: question.id,
        selectedOptionIds: [question.options.find((option) => option.isCorrect).id],
      });

      await participantSocket.waitForEvent("question:results", 10_000);
      await participantSocket.waitForEvent("quiz:finished", 15_000);

      let history = [];
      for (let attempt = 0; attempt < 20; attempt++) {
        history = await request("/api/me/history", { token: participant.token });
        if (history.some((entry) => entry.roomCode === created.roomCode && entry.score > 0)) break;
        await wait(250);
      }

      const completed = history.find((entry) => entry.roomCode === created.roomCode);
      assert.ok(completed, "participation should be stored in PostgreSQL");
      assert.ok(completed.score > 0, "correct answer should award points");

      const details = await request(`/api/me/history/${completed.sessionId}`, { token: participant.token });
      assert.equal(details.breakdown.length, 1);
      assert.equal(details.breakdown[0].answered, true);
      assert.equal(details.breakdown[0].isCorrect, true);
      assert.ok(details.breakdown[0].pointsEarned > 0);
    } finally {
      organizerSocket.close();
      participantSocket.close();
    }
  }
);

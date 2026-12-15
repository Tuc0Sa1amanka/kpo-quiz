const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3001";

// Общий помощник: делает запрос, подставляет Bearer-токен (если он есть в localStorage)
// и по умолчанию кидает ошибку с текстом из тела ответа, чтобы формы могли просто её показать.
async function request(path, options = {}) {
  const auth = JSON.parse(localStorage.getItem("quizapp_auth") || "null");
  const headers = { "Content-Type": "application/json" };
  if (auth?.token) headers.Authorization = `Bearer ${auth.token}`;

  const res = await fetch(`${SERVER_URL}${path}`, { headers, ...options });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Ошибка запроса (${res.status})`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export function fetchQuizzes() {
  return request("/api/quizzes");
}

export function fetchQuiz(quizId) {
  return request(`/api/quizzes/${quizId}`);
}

export function createQuiz(title) {
  return request("/api/quizzes", { method: "POST", body: JSON.stringify({ title }) });
}

export function renameQuiz(quizId, title) {
  return request(`/api/quizzes/${quizId}`, { method: "PUT", body: JSON.stringify({ title }) });
}

// title обязателен (сервер требует), settings — любой поднабор
// { shuffleQuestions, shuffleAnswers, showCorrectAnswers, defaultTimeLimit }
export function updateQuizSettings(quizId, title, settings) {
  return request(`/api/quizzes/${quizId}`, {
    method: "PUT",
    body: JSON.stringify({ title, ...settings }),
  });
}

// ---------- Категории вопросов ----------

export function fetchCategories() {
  return request("/api/categories");
}

export function createCategory(name) {
  return request("/api/categories", { method: "POST", body: JSON.stringify({ name }) });
}

export function deleteCategory(categoryId) {
  return request(`/api/categories/${categoryId}`, { method: "DELETE" });
}

export function deleteQuiz(quizId) {
  return request(`/api/quizzes/${quizId}`, { method: "DELETE" });
}

export function createQuestion(quizId, question) {
  return request(`/api/quizzes/${quizId}/questions`, {
    method: "POST",
    body: JSON.stringify(question),
  });
}

export function updateQuestion(quizId, questionId, question) {
  return request(`/api/quizzes/${quizId}/questions/${questionId}`, {
    method: "PUT",
    body: JSON.stringify(question),
  });
}

export function deleteQuestion(quizId, questionId) {
  return request(`/api/quizzes/${quizId}/questions/${questionId}`, { method: "DELETE" });
}

// Загрузка картинки для вопроса типа IMAGE. Возвращает { url } — этот url
// потом кладётся в поле imageUrl при создании/обновлении вопроса.
// Отдельная функция, а не через request(), потому что тут нужен
// multipart/form-data, а не JSON.
export async function uploadQuestionImage(file) {
  const auth = JSON.parse(localStorage.getItem("quizapp_auth") || "null");
  const headers = {};
  if (auth?.token) headers.Authorization = `Bearer ${auth.token}`;

  const formData = new FormData();
  formData.append("image", file);

  const res = await fetch(`${SERVER_URL}/api/quizzes/upload-image`, {
    method: "POST",
    headers,
    body: formData,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Ошибка запроса (${res.status})`);
  return body; // { url }
}

export function fetchTriviaCategories() {
  return request("/api/quizzes/trivia/categories");
}

export function importTriviaQuestions(quizId, payload) {
  return request(`/api/quizzes/${quizId}/import`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ---------- История (личные кабинеты) ----------

// Организатор: список запусков (сессий) конкретного квиза
export function fetchQuizSessions(quizId) {
  return request(`/api/quizzes/${quizId}/sessions`);
}

// Организатор: подробности одного запуска (лидерборд)
export function fetchQuizSession(quizId, sessionId) {
  return request(`/api/quizzes/${quizId}/sessions/${sessionId}`);
}

// Участник: список квизов, в которых он участвовал
export function fetchMyHistory() {
  return request("/api/me/history");
}

// Участник: подробности одного прохождения (ответы по каждому вопросу)
export function fetchMyHistoryDetail(sessionId) {
  return request(`/api/me/history/${sessionId}`);
}

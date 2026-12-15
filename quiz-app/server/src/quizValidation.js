const QUESTION_TYPES = ["TEXT", "IMAGE"];
const ANSWER_MODES = ["SINGLE", "MULTIPLE"];

export function validateQuestionPayload(body) {
  const data = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const { type, answerMode, text, options } = data;

  if (!QUESTION_TYPES.includes(type)) {
    return `type должен быть одним из: ${QUESTION_TYPES.join(", ")}`;
  }
  if (!ANSWER_MODES.includes(answerMode)) {
    return `answerMode должен быть одним из: ${ANSWER_MODES.join(", ")}`;
  }
  if (typeof text !== "string" || !text.trim()) {
    return "Текст вопроса обязателен";
  }
  if (type === "IMAGE" && (typeof data.imageUrl !== "string" || !data.imageUrl.trim())) {
    return "Для вопроса типа IMAGE нужно указать imageUrl";
  }
  if (!Array.isArray(options) || options.length < 2) {
    return "Нужно минимум 2 варианта ответа";
  }
  if (options.some((option) => !option || typeof option.text !== "string" || !option.text.trim())) {
    return "У каждого варианта ответа должен быть текст";
  }
  if (data.categoryId !== undefined && data.categoryId !== null && typeof data.categoryId !== "string") {
    return "categoryId должен быть строкой или null";
  }

  const correctCount = options.filter((option) => option.isCorrect).length;
  if (correctCount === 0) {
    return "Нужно отметить хотя бы один правильный вариант";
  }
  if (answerMode === "SINGLE" && correctCount > 1) {
    return "Для режима SINGLE может быть только один правильный вариант";
  }

  return null;
}

export function pickQuizSettings(body) {
  const data = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const settings = {};
  if (data.shuffleQuestions !== undefined) settings.shuffleQuestions = !!data.shuffleQuestions;
  if (data.shuffleAnswers !== undefined) settings.shuffleAnswers = !!data.shuffleAnswers;
  if (data.showCorrectAnswers !== undefined) settings.showCorrectAnswers = !!data.showCorrectAnswers;
  if (data.defaultTimeLimit !== undefined) {
    const timeLimit = Number(data.defaultTimeLimit);
    settings.defaultTimeLimit = timeLimit > 0 ? timeLimit : 20;
  }
  return settings;
}

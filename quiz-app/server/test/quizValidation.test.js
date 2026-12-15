import test from "node:test";
import assert from "node:assert/strict";
import { validateQuestionPayload, pickQuizSettings } from "../src/quizValidation.js";

const validSingleQuestion = () => ({
  type: "TEXT",
  answerMode: "SINGLE",
  text: "  What is 2 + 2?  ",
  options: [
    { text: " 4 ", isCorrect: true },
    { text: " 5 ", isCorrect: false },
  ],
});

test("принимает корректный текстовый вопрос с одним правильным ответом", () => {
  assert.equal(validateQuestionPayload(validSingleQuestion()), null);
});

test("принимает корректный вопрос с изображением", () => {
  const question = { ...validSingleQuestion(), type: "IMAGE", imageUrl: "/uploads/picture.png" };
  assert.equal(validateQuestionPayload(question), null);
});

test("принимает несколько правильных ответов в режиме MULTIPLE", () => {
  const question = {
    ...validSingleQuestion(),
    answerMode: "MULTIPLE",
    options: [
      { text: "A", isCorrect: true },
      { text: "B", isCorrect: true },
      { text: "C", isCorrect: false },
    ],
  };
  assert.equal(validateQuestionPayload(question), null);
});

test("отклоняет неизвестный тип вопроса", () => {
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), type: "VIDEO" }), /type должен быть/);
});

test("отклоняет неизвестный режим ответов", () => {
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), answerMode: "ANY" }), /answerMode должен быть/);
});

test("отклоняет отсутствующий текст вопроса", () => {
  assert.equal(validateQuestionPayload({ ...validSingleQuestion(), text: "" }), "Текст вопроса обязателен");
});

test("отклоняет текст вопроса, состоящий из пробелов", () => {
  assert.equal(validateQuestionPayload({ ...validSingleQuestion(), text: "   " }), "Текст вопроса обязателен");
});

test("безопасно отклоняет нестроковый текст вопроса", () => {
  assert.equal(validateQuestionPayload({ ...validSingleQuestion(), text: 123 }), "Текст вопроса обязателен");
});

test("требует imageUrl для вопроса типа IMAGE", () => {
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), type: "IMAGE" }), /imageUrl/);
});

test("отклоняет пустой imageUrl", () => {
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), type: "IMAGE", imageUrl: "  " }), /imageUrl/);
});

test("требует массив как минимум из двух вариантов", () => {
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), options: [] }), /минимум 2/);
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), options: [{ text: "A", isCorrect: true }] }), /минимум 2/);
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), options: null }), /минимум 2/);
});

test("отклоняет вариант ответа без текста или с пробелами", () => {
  for (const badOption of [{}, { text: "   " }, { text: 42 }, null]) {
    const question = validSingleQuestion();
    question.options[1] = badOption;
    assert.match(validateQuestionPayload(question), /У каждого варианта/);
  }
});

test("отклоняет categoryId нестрокового типа", () => {
  assert.match(validateQuestionPayload({ ...validSingleQuestion(), categoryId: 7 }), /categoryId/);
});

test("принимает отсутствующий или null categoryId", () => {
  assert.equal(validateQuestionPayload(validSingleQuestion()), null);
  assert.equal(validateQuestionPayload({ ...validSingleQuestion(), categoryId: null }), null);
});

test("требует хотя бы один правильный вариант", () => {
  const question = validSingleQuestion();
  question.options.forEach((option) => { option.isCorrect = false; });
  assert.equal(validateQuestionPayload(question), "Нужно отметить хотя бы один правильный вариант");
});

test("запрещает несколько правильных вариантов в режиме SINGLE", () => {
  const question = validSingleQuestion();
  question.options[1].isCorrect = true;
  assert.equal(validateQuestionPayload(question), "Для режима SINGLE может быть только один правильный вариант");
});

test("pickQuizSettings возвращает пустой объект при отсутствии настроек", () => {
  assert.deepEqual(pickQuizSettings({}), {});
});

test("pickQuizSettings приводит переключатели к boolean", () => {
  assert.deepEqual(pickQuizSettings({
    shuffleQuestions: 1,
    shuffleAnswers: 0,
    showCorrectAnswers: "yes",
  }), {
    shuffleQuestions: true,
    shuffleAnswers: false,
    showCorrectAnswers: true,
  });
});

test("pickQuizSettings преобразует положительный лимит времени в число", () => {
  assert.deepEqual(pickQuizSettings({ defaultTimeLimit: "45" }), { defaultTimeLimit: 45 });
});

test("pickQuizSettings заменяет нулевое, отрицательное и некорректное время на 20 секунд", () => {
  for (const value of [0, -5, "not-a-number"]) {
    assert.deepEqual(pickQuizSettings({ defaultTimeLimit: value }), { defaultTimeLimit: 20 });
  }
});

test("pickQuizSettings не добавляет неуказанные поля", () => {
  assert.deepEqual(pickQuizSettings({ shuffleAnswers: true }), { shuffleAnswers: true });
});


test("validateQuestionPayload безопасно обрабатывает null и массив вместо объекта", () => {
  assert.match(validateQuestionPayload(null), /type должен быть/);
  assert.match(validateQuestionPayload([]), /type должен быть/);
});

test("pickQuizSettings безопасно возвращает пустой объект для null и массива", () => {
  assert.deepEqual(pickQuizSettings(null), {});
  assert.deepEqual(pickQuizSettings([]), {});
});

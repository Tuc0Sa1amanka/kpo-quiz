import { decodeHtml } from "./decode.js";

export function mapTriviaQuestion(item, timeLimit = 20) {
  const correct = decodeHtml(item.correct_answer);
  const options = [
    { text: correct, isCorrect: true },
    ...item.incorrect_answers.map((text) => ({ text: decodeHtml(text), isCorrect: false })),
  ];
  return {
    type: "TEXT",
    answerMode: "SINGLE",
    text: decodeHtml(item.question),
    timeLimit,
    options,
  };
}

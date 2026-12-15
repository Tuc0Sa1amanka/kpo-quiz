import { mapTriviaQuestion } from "./mapQuestion.js";

const BASE = "https://opentdb.com";

export async function fetchTriviaCategories() {
  const res = await fetch(`${BASE}/api_category.php`);
  if (!res.ok) throw new Error("Open Trivia DB недоступен");
  const data = await res.json();
  return data.trivia_categories ?? [];
}

export async function fetchTriviaQuestions({ amount, category, timeLimit }) {
  const params = new URLSearchParams({ amount: String(amount), type: "multiple" });
  if (category) params.set("category", String(category));
  const res = await fetch(`${BASE}/api.php?${params}`);
  if (!res.ok) throw new Error("Open Trivia DB недоступен");
  const data = await res.json();
  if (data.response_code !== 0) throw new Error("Каталог не вернул вопросы");
  return data.results.map((item) => mapTriviaQuestion(item, timeLimit));
}

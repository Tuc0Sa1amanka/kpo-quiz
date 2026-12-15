import test from "node:test";
import assert from "node:assert/strict";
import { decodeHtml } from "../src/trivia/decode.js";
import { mapTriviaQuestion } from "../src/trivia/mapQuestion.js";
import { fetchTriviaCategories, fetchTriviaQuestions } from "../src/trivia/opentdb.js";

test("decodeHtml декодирует поддерживаемые HTML-сущности", () => {
  assert.equal(decodeHtml("&quot;Hi&quot; &#039; &amp; &lt;x&gt; &eacute;"), '"Hi" \' & <x> é');
});
test("decodeHtml приводит входное значение к строке", () => {
  assert.equal(decodeHtml(42), "42");
  assert.equal(decodeHtml(null), "null");
});
test("mapTriviaQuestion преобразует вопрос и варианты", () => {
  const result = mapTriviaQuestion({ question: "What &amp; why?", correct_answer: "A &quot;correct&quot;", incorrect_answers: ["Wrong &#039;one&#039;", "Other"] }, 30);
  assert.equal(result.type, "TEXT"); assert.equal(result.answerMode, "SINGLE");
  assert.equal(result.text, "What & why?"); assert.equal(result.timeLimit, 30);
  assert.deepEqual(result.options, [{text:'A "correct"',isCorrect:true},{text:"Wrong 'one'",isCorrect:false},{text:"Other",isCorrect:false}]);
});
test("mapTriviaQuestion использует лимит времени по умолчанию", () => {
  assert.equal(mapTriviaQuestion({question:"Q",correct_answer:"Yes",incorrect_answers:["No"]}).timeLimit, 20);
});
test("fetchTriviaCategories возвращает категории", async t => {
  const old=globalThis.fetch; t.after(()=>globalThis.fetch=old);
  globalThis.fetch=async url=>{assert.equal(url,"https://opentdb.com/api_category.php");return {ok:true,json:async()=>({trivia_categories:[{id:9,name:"Science"}]})};};
  assert.deepEqual(await fetchTriviaCategories(),[{id:9,name:"Science"}]);
});
test("fetchTriviaCategories сообщает об HTTP-ошибке", async t => {
  const old=globalThis.fetch; t.after(()=>globalThis.fetch=old); globalThis.fetch=async()=>({ok:false});
  await assert.rejects(fetchTriviaCategories(),/Open Trivia DB недоступен/);
});
test("fetchTriviaQuestions передаёт параметры и преобразует результат", async t => {
  const old=globalThis.fetch; t.after(()=>globalThis.fetch=old);
  globalThis.fetch=async url=>{const u=new URL(url);assert.equal(u.searchParams.get("amount"),"1");assert.equal(u.searchParams.get("type"),"multiple");assert.equal(u.searchParams.get("category"),"17");return {ok:true,json:async()=>({response_code:0,results:[{question:"Q",correct_answer:"Yes",incorrect_answers:["No"]}]})};};
  const q=await fetchTriviaQuestions({amount:1,category:17,timeLimit:25});assert.equal(q.length,1);assert.equal(q[0].timeLimit,25);
});
test("fetchTriviaQuestions обрабатывает HTTP-ошибку и response_code", async t => {
  const old=globalThis.fetch; t.after(()=>globalThis.fetch=old); globalThis.fetch=async()=>({ok:false});
  await assert.rejects(fetchTriviaQuestions({amount:1}),/Open Trivia DB недоступен/);
  globalThis.fetch=async()=>({ok:true,json:async()=>({response_code:1})});
  await assert.rejects(fetchTriviaQuestions({amount:1}),/Каталог не вернул вопросы/);
});

test("fetchTriviaCategories возвращает пустой список, если поле категорий отсутствует", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
  assert.deepEqual(await fetchTriviaCategories(), []);
});

test("fetchTriviaQuestions не добавляет category в URL, если категория не задана", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.has("category"), false);
    return { ok: true, json: async () => ({ response_code: 0, results: [] }) };
  };
  assert.deepEqual(await fetchTriviaQuestions({ amount: 4 }), []);
});

test("fetchTriviaQuestions сохраняет порядок нескольких полученных вопросов", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      response_code: 0,
      results: [
        { question: "First", correct_answer: "A", incorrect_answers: ["B"] },
        { question: "Second", correct_answer: "C", incorrect_answers: ["D"] },
      ],
    }),
  });
  const questions = await fetchTriviaQuestions({ amount: 2, timeLimit: 35 });
  assert.deepEqual(questions.map((question) => question.text), ["First", "Second"]);
  assert.deepEqual(questions.map((question) => question.timeLimit), [35, 35]);
});

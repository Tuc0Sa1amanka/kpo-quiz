import { useEffect, useState } from "react";
import {
  fetchQuiz,
  createQuiz,
  renameQuiz,
  updateQuizSettings,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  uploadQuestionImage,
  fetchCategories,
  createCategory,
  fetchTriviaCategories,
  importTriviaQuestions,
} from "../lib/api";

const DEFAULT_SETTINGS = {
  shuffleQuestions: false,
  shuffleAnswers: false,
  showCorrectAnswers: true,
  defaultTimeLimit: 20,
};

function emptyQuestion(defaultTimeLimit) {
  return {
    type: "TEXT",
    answerMode: "SINGLE",
    text: "",
    imageUrl: "",
    timeLimit: defaultTimeLimit || 20,
    categoryId: "",
    options: [
      { text: "", isCorrect: true },
      { text: "", isCorrect: false },
    ],
  };
}

/**
 * Редактор квиза: создание нового (quizId === null) или правка существующего.
 * Пока названа "организатором" условно, привязка к реальному пользователю
 * появится вместе с авторизацией — сейчас сервер сам подставляет демо-организатора.
 */
export default function QuizEditor({ quizId, onBack }) {
  const [id, setId] = useState(quizId);
  const [title, setTitle] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(!!quizId);
  const [error, setError] = useState(null);

  // null = форма вопроса закрыта; "new" = создаём; иначе — id редактируемого вопроса
  const [editingQuestionId, setEditingQuestionId] = useState(null);
  const [triviaCategories, setTriviaCategories] = useState([]);
  const [triviaCategory, setTriviaCategory] = useState("");
  const [triviaAmount, setTriviaAmount] = useState(5);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    fetchCategories()
      .then(setCategories)
      .catch((err) => setError(err.message));
    fetchTriviaCategories()
      .then(setTriviaCategories)
      .catch(() => setTriviaCategories([]));
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchQuiz(id)
      .then((quiz) => {
        setTitle(quiz.title);
        setQuestions(quiz.questions);
        setSettings({
          shuffleQuestions: quiz.shuffleQuestions,
          shuffleAnswers: quiz.shuffleAnswers,
          showCorrectAnswers: quiz.showCorrectAnswers,
          defaultTimeLimit: quiz.defaultTimeLimit,
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSettingsChange(patch) {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (!id) return;
    setSavingSettings(true);
    try {
      await updateQuizSettings(id, title.trim() || title, next);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCategoryCreated(name) {
    const category = await createCategory(name);
    setCategories((list) => [...list, category].sort((a, b) => a.name.localeCompare(b.name)));
    return category;
  }

  async function handleCreateQuiz() {
    if (!title.trim()) return setError("Введи название квиза");
    setError(null);
    try {
      const quiz = await createQuiz(title.trim());
      setId(quiz.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRenameBlur() {
    if (!id || !title.trim()) return;
    setSavingTitle(true);
    try {
      await renameQuiz(id, title.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingTitle(false);
    }
  }

  async function reloadQuestions() {
    const quiz = await fetchQuiz(id);
    setQuestions(quiz.questions);
  }

  async function handleDeleteQuestion(questionId) {
    if (!confirm("Удалить этот вопрос?")) return;
    try {
      await deleteQuestion(id, questionId);
      await reloadQuestions();
    } catch (err) {
      setError(err.message);
    }
  }

  // Шаг 1: квиз ещё не создан — просим только название
  if (!id) {
    return (
      <div className="card" style={{ maxWidth: 480, margin: "0 auto" }}>
        <h2>Новый квиз</h2>
        <div className="row">
          <input
            placeholder="Название квиза"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button onClick={handleCreateQuiz}>Создать и добавить вопросы</button>
          <button onClick={onBack}>Отмена</button>
        </div>
      </div>
    );
  }

  async function handleImportTrivia() {
    if (!id) {
      setError("Сначала сохрани квиз");
      return;
    }
    setImporting(true);
    try {
      await importTriviaQuestions(id, {
        amount: Number(triviaAmount),
        category: triviaCategory || undefined,
      });
      const quiz = await fetchQuiz(id);
      setQuestions(quiz.questions);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  if (loading) return <div className="card muted">Загрузка...</div>;

  return (
    <div>
      <div className="topbar" style={{ marginBottom: 16 }}>
        <h1 style={{ fontSize: 18 }}>
          Редактор:{" "}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={handleRenameBlur}
            style={{
              background: "rgba(255,255,255,0.12)",
              border: "1px solid rgba(255,255,255,0.35)",
              color: "#fff",
              width: "auto",
              fontSize: 16,
            }}
          />
        </h1>
        <button onClick={onBack}>← К списку квизов</button>
      </div>

      {savingTitle && <p className="muted">Сохраняю название...</p>}
      {error && <p className="error">{error}</p>}

      <div className="editor-layout">
        <div className="question-list-card">
          <p style={{ fontWeight: 600, marginTop: 0 }}>Вопросы ({questions.length})</p>
          {questions.length === 0 && (
            <p className="muted">Пока нет ни одного вопроса — добавь первый.</p>
          )}
          <ul>
            {questions.map((q, i) => (
              <li key={q.id}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                  <span>
                    {i + 1}. {q.text || <em className="muted">без текста</em>}
                  </span>
                </div>
                <div className="muted" style={{ marginTop: 2 }}>
                  {q.type === "IMAGE" ? "[image]" : "[текст]"}
                  {q.category ? ` · ${q.category.name}` : ""}
                </div>
                <div className="row" style={{ marginTop: 6, marginBottom: 0 }}>
                  <button className="ghost" style={{ flex: 1, fontSize: 12, padding: "4px 8px" }} onClick={() => setEditingQuestionId(q.id)}>
                    Ред.
                  </button>
                  <button className="danger" style={{ flex: 1, fontSize: 12, padding: "4px 8px" }} onClick={() => handleDeleteQuestion(q.id)}>
                    Удал.
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {editingQuestionId === null && (
            <button style={{ width: "100%" }} onClick={() => setEditingQuestionId("new")}>
              + Добавить вопрос
            </button>
          )}

          <div style={{ marginTop: 12 }}>
            <p className="muted">Каталог Open Trivia DB</p>
            <select value={triviaCategory} onChange={(e) => setTriviaCategory(e.target.value)}>
              <option value="">Любая категория</option>
              {triviaCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              max="10"
              value={triviaAmount}
              onChange={(e) => setTriviaAmount(e.target.value)}
            />
            <button style={{ width: "100%" }} onClick={handleImportTrivia} disabled={importing}>
              {importing ? "Беру вопросы..." : "Взять вопросы из каталога"}
            </button>
          </div>
        </div>

        <div>
          <div className="card card-info">
            <h2>⚙ Настройки и правила проведения</h2>
            <div className="row" style={{ alignItems: "center" }}>
              <input
                type="checkbox"
                checked={settings.shuffleQuestions}
                onChange={(e) => handleSettingsChange({ shuffleQuestions: e.target.checked })}
                style={{ flex: "0 0 auto" }}
              />
              <span>Перемешивать порядок вопросов при каждом запуске</span>
            </div>
            <div className="row" style={{ alignItems: "center" }}>
              <input
                type="checkbox"
                checked={settings.shuffleAnswers}
                onChange={(e) => handleSettingsChange({ shuffleAnswers: e.target.checked })}
                style={{ flex: "0 0 auto" }}
              />
              <span>Перемешивать порядок вариантов ответа</span>
            </div>
            <div className="row" style={{ alignItems: "center" }}>
              <input
                type="checkbox"
                checked={settings.showCorrectAnswers}
                onChange={(e) => handleSettingsChange({ showCorrectAnswers: e.target.checked })}
                style={{ flex: "0 0 auto" }}
              />
              <span>Показывать участникам правильный ответ после каждого вопроса</span>
            </div>
            <p className="muted" style={{ marginTop: 8 }}>
              ⏱ Время на ответ по умолчанию для новых вопросов (сек.)
            </p>
            <div className="row">
              <input
                type="number"
                min="5"
                max="120"
                value={settings.defaultTimeLimit}
                onChange={(e) => handleSettingsChange({ defaultTimeLimit: Number(e.target.value) })}
              />
            </div>
            {savingSettings && <p className="muted">Сохраняю...</p>}
          </div>

          {editingQuestionId !== null && (
            <QuestionForm
              key={editingQuestionId}
              quizId={id}
              existing={
                editingQuestionId === "new" ? null : questions.find((q) => q.id === editingQuestionId)
              }
              categories={categories}
              onCategoryCreated={handleCategoryCreated}
              defaultTimeLimit={settings.defaultTimeLimit}
              onSaved={async () => {
                setEditingQuestionId(null);
                await reloadQuestions();
              }}
              onCancel={() => setEditingQuestionId(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function QuestionForm({
  quizId,
  existing,
  categories,
  onCategoryCreated,
  defaultTimeLimit,
  onSaved,
  onCancel,
}) {
  const [form, setForm] = useState(
    existing
      ? {
          type: existing.type,
          answerMode: existing.answerMode,
          text: existing.text,
          imageUrl: existing.imageUrl || "",
          timeLimit: existing.timeLimit,
          categoryId: existing.categoryId || "",
          options: existing.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
        }
      : emptyQuestion(defaultTimeLimit)
  );
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  async function handleCreateCategory() {
    const name = newCategoryName.trim();
    if (!name) return;
    setError(null);
    try {
      const category = await onCategoryCreated(name);
      setForm((f) => ({ ...f, categoryId: category.id }));
      setNewCategoryName("");
      setCreatingCategory(false);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleImageChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const { url } = await uploadQuestionImage(file);
      setForm((f) => ({ ...f, imageUrl: url }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = ""; // чтобы можно было выбрать тот же файл повторно
    }
  }

  function updateOption(index, patch) {
    setForm((f) => ({
      ...f,
      options: f.options.map((o, i) => (i === index ? { ...o, ...patch } : o)),
    }));
  }

  function toggleCorrect(index) {
    setForm((f) => {
      if (f.answerMode === "SINGLE") {
        // Радио-логика: только один вариант может быть верным
        return { ...f, options: f.options.map((o, i) => ({ ...o, isCorrect: i === index })) };
      }
      return {
        ...f,
        options: f.options.map((o, i) => (i === index ? { ...o, isCorrect: !o.isCorrect } : o)),
      };
    });
  }

  function addOption() {
    setForm((f) => ({ ...f, options: [...f.options, { text: "", isCorrect: false }] }));
  }

  function removeOption(index) {
    setForm((f) => {
      if (f.options.length <= 2) return f; // минимум 2 варианта
      return { ...f, options: f.options.filter((_, i) => i !== index) };
    });
  }

  function changeAnswerMode(mode) {
    setForm((f) => {
      if (mode === "SINGLE") {
        const firstCorrectIndex = f.options.findIndex((o) => o.isCorrect);
        return {
          ...f,
          answerMode: mode,
          options: f.options.map((o, i) => ({ ...o, isCorrect: i === firstCorrectIndex })),
        };
      }
      return { ...f, answerMode: mode };
    });
  }

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      if (existing) {
        await updateQuestion(quizId, existing.id, form);
      } else {
        await createQuestion(quizId, form);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <h2>{existing ? "Редактирование вопроса" : "Новый вопрос"}</h2>

      <p className="muted">Тип вопроса</p>
      <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
        <option value="TEXT">Текстовый</option>
        <option value="IMAGE">С изображением</option>
      </select>

      {form.type === "IMAGE" && (
        <div className="row" style={{ flexDirection: "column", alignItems: "flex-start" }}>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleImageChange} />
          {uploading && <p className="muted">Загружаю...</p>}
          {!uploading && form.imageUrl && (
            <img
              src={form.imageUrl}
              alt="Превью"
              style={{ maxWidth: "100%", maxHeight: 200, borderRadius: 8, marginTop: 8 }}
            />
          )}
          {!uploading && !form.imageUrl && <p className="muted">Картинка ещё не загружена</p>}
        </div>
      )}

      <p className="muted">Текст вопроса</p>
      <div className="row">
        <input
          placeholder="Например: Столица Франции?"
          value={form.text}
          onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
        />
      </div>

      <p className="muted">Режим ответа</p>
      <select value={form.answerMode} onChange={(e) => changeAnswerMode(e.target.value)}>
        <option value="SINGLE">Один правильный ответ</option>
        <option value="MULTIPLE">Несколько правильных ответов</option>
      </select>

      <p className="muted">Категория вопроса</p>
      <div className="row" style={{ alignItems: "center" }}>
        <select
          value={form.categoryId}
          onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
        >
          <option value="">Без категории</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setCreatingCategory((v) => !v)}>
          + Новая категория
        </button>
      </div>
      {creatingCategory && (
        <div className="row" style={{ alignItems: "center" }}>
          <input
            placeholder="Название категории"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            autoFocus
          />
          <button type="button" onClick={handleCreateCategory}>
            Создать
          </button>
        </div>
      )}

      <p className="muted">Время на ответ (секунд)</p>
      <div className="row">
        <input
          type="number"
          min="5"
          max="120"
          value={form.timeLimit}
          onChange={(e) => setForm((f) => ({ ...f, timeLimit: Number(e.target.value) }))}
        />
      </div>

      <p className="muted">Варианты ответа (отметь верные)</p>
      {form.options.map((o, i) => (
        <div className="row" key={i} style={{ alignItems: "center" }}>
          <input
            type={form.answerMode === "SINGLE" ? "radio" : "checkbox"}
            name="correct-option"
            checked={o.isCorrect}
            onChange={() => toggleCorrect(i)}
            style={{ flex: "0 0 auto" }}
          />
          <input
            placeholder={`Вариант ${i + 1}`}
            value={o.text}
            onChange={(e) => updateOption(i, { text: e.target.value })}
          />
          <button
            onClick={() => removeOption(i)}
            disabled={form.options.length <= 2}
            style={{ flex: "0 0 auto" }}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="row">
        <button onClick={addOption}>+ Вариант ответа</button>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="row">
        <button onClick={handleSave} disabled={saving || uploading}>
          {saving ? "Сохраняю..." : "Сохранить вопрос"}
        </button>
        <button onClick={onCancel} disabled={saving}>
          Отмена
        </button>
      </div>
    </div>
  );
}

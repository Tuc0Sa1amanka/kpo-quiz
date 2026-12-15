import { Router } from "express";
import { prisma } from "../db.js";

export const categoriesRouter = Router();

// Список категорий текущего организатора
categoriesRouter.get("/", async (req, res) => {
  try {
    const categories = await prisma.category.findMany({
      where: { ownerId: req.user.id },
      orderBy: { name: "asc" },
    });
    res.json(categories);
  } catch (err) {
    console.error("[GET /api/categories]", err);
    res.status(500).json({ error: "Не удалось загрузить категории" });
  }
});

// Создать категорию
categoriesRouter.post("/", async (req, res) => {
  try {
    const name = (req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Название категории обязательно" });

    const category = await prisma.category.create({
      data: { name, ownerId: req.user.id },
    });
    res.status(201).json(category);
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(400).json({ error: "Такая категория уже есть" });
    }
    console.error("[POST /api/categories]", err);
    res.status(500).json({ error: "Не удалось создать категорию" });
  }
});

// Переименовать категорию
categoriesRouter.put("/:id", async (req, res) => {
  try {
    const name = (req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Название категории обязательно" });

    const existing = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: "Категория не найдена" });
    if (existing.ownerId !== req.user.id) {
      return res.status(403).json({ error: "Это не ваша категория" });
    }

    const category = await prisma.category.update({
      where: { id: req.params.id },
      data: { name },
    });
    res.json(category);
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(400).json({ error: "Такая категория уже есть" });
    }
    console.error("[PUT /api/categories/:id]", err);
    res.status(500).json({ error: "Не удалось обновить категорию" });
  }
});

// Удалить категорию (у вопросов, где она стояла, categoryId просто станет null — см. onDelete: SetNull)
categoriesRouter.delete("/:id", async (req, res) => {
  try {
    const existing = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: "Категория не найдена" });
    if (existing.ownerId !== req.user.id) {
      return res.status(403).json({ error: "Это не ваша категория" });
    }

    await prisma.category.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "Категория не найдена" });
    console.error("[DELETE /api/categories/:id]", err);
    res.status(500).json({ error: "Не удалось удалить категорию" });
  }
});

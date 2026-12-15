// Наполняет базу тестовым организатором и демо-квизом с тремя вопросами.
// Запуск: npm run seed (из папки server)
// Логин демо-организатора: demo@quiz.app / demo1234

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("demo1234", 10);

  const organizer = await prisma.user.upsert({
    where: { email: "demo@quiz.app" },
    update: { passwordHash },
    create: {
      email: "demo@quiz.app",
      passwordHash,
      role: "ORGANIZER",
    },
  });

  const geographyCategory = await prisma.category.upsert({
    where: { ownerId_name: { ownerId: organizer.id, name: "География" } },
    update: {},
    create: { name: "География", ownerId: organizer.id },
  });
  const itCategory = await prisma.category.upsert({
    where: { ownerId_name: { ownerId: organizer.id, name: "IT" } },
    update: {},
    create: { name: "IT", ownerId: organizer.id },
  });
  const mathCategory = await prisma.category.upsert({
    where: { ownerId_name: { ownerId: organizer.id, name: "Математика" } },
    update: {},
    create: { name: "Математика", ownerId: organizer.id },
  });

  const quiz = await prisma.quiz.create({
    data: {
      title: "Демо-квиз: Разное",
      ownerId: organizer.id,
      shuffleQuestions: false,
      shuffleAnswers: true,
      showCorrectAnswers: true,
      defaultTimeLimit: 15,
      questions: {
        create: [
          {
            type: "TEXT",
            answerMode: "SINGLE",
            text: "Столица Франции?",
            order: 1,
            timeLimit: 15,
            categoryId: geographyCategory.id,
            options: {
              create: [
                { text: "Берлин", isCorrect: false },
                { text: "Париж", isCorrect: true },
                { text: "Мадрид", isCorrect: false },
                { text: "Рим", isCorrect: false },
              ],
            },
          },
          {
            type: "TEXT",
            answerMode: "MULTIPLE",
            text: "Какие из этих языков используются для веб-разработки?",
            order: 2,
            timeLimit: 20,
            categoryId: itCategory.id,
            options: {
              create: [
                { text: "JavaScript", isCorrect: true },
                { text: "HTML", isCorrect: true },
                { text: "Python", isCorrect: false },
                { text: "CSS", isCorrect: true },
              ],
            },
          },
          {
            type: "TEXT",
            answerMode: "SINGLE",
            text: "Сколько будет 7 * 8?",
            order: 3,
            timeLimit: 10,
            categoryId: mathCategory.id,
            options: {
              create: [
                { text: "54", isCorrect: false },
                { text: "56", isCorrect: true },
                { text: "58", isCorrect: false },
                { text: "64", isCorrect: false },
              ],
            },
          },
        ],
      },
    },
  });

  console.log("Готово! Демо-квиз создан:");
  console.log(`  id: ${quiz.id}`);
  console.log(`  title: ${quiz.title}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { PrismaClient } from "@prisma/client";

// Единый инстанс Prisma на всё приложение,
// чтобы не плодить соединения с БД при hot-reload.
export const prisma = new PrismaClient();

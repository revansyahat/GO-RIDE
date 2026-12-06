import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();
const run = async () => {
  const email = "admin@goride.local";
  const exists = await db.user.findUnique({ where: { email } });
  if (!exists) await db.user.create({ data: {
    name: "GO-RIDE Admin", email, role: Role.ADMIN,
    passwordHash: await bcrypt.hash("ChangeMe123!", 12)
  }});
  console.log("Local admin ready: admin@goride.local / ChangeMe123!");
};
run().finally(() => db.$disconnect());

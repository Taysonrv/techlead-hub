import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { reject, type Access } from "../domain/Implementation";
import { publishChanges } from "../jobs/ImplementationLive";

export async function saveOperation(user: Access, key: string, action: string,
  value: Prisma.InputJsonObject, previous: string | null, audit?:Prisma.InputJsonObject) {
  const data = { value: JSON.stringify(value), encrypted: false, updatedById: user.userId };
  const conflict = () => reject("O registro mudou. Atualize antes de salvar.",409);
  try {
    await prisma.$transaction(async tx => {
      if (previous === null) await tx.systemSetting.create({ data: { key, ...data } });
      else if (!(await tx.systemSetting.updateMany({ where: { key, value: previous }, data })).count) conflict();
      await tx.auditLog.create({ data: { userId:user.userId, action, entity:"Implementation",
        entityId:key, metadata:audit ?? { before:previous ? JSON.parse(previous) : null, after:value } } });
    });
  } catch(e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") conflict();
    throw e;
  }
  publishChanges();
}

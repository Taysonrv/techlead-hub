import { prisma } from "../src/database/prisma";
import { isSupportTaskNotificationEligible } from "../src/domain/OperationalScope";

async function main() {
  const args = process.argv.slice(2);
  const id = Number(args[0]);
  if (args.length !== 1 || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Informe o número da tarefa Azure.");
  }
  const [task, delivery] = await Promise.all([
    prisma.azureWorkItem.findUnique({ where: { id }, select: {
      createdByName: true, workItemType: true, movideskTicket: true, azureCreatedAt: true, syncedAt: true,
    } }),
    prisma.teamsWorkflowOutbox.findUnique({ where: { eventKey: `azure-task-created:${id}` }, select: {
      status: true, attempts: true, lastHttpStatus: true, createdAt: true, sentAt: true,
    } }),
  ]);
  console.log(JSON.stringify({
    tarefaAzure: id,
    tarefaSincronizada: task,
    autorETipoElegiveis: task ? isSupportTaskNotificationEligible(task.workItemType, task.createdByName) : null,
    vinculoMovideskAtual: Boolean(task?.movideskTicket && task.movideskTicket > 0),
    eventoDeCriacao: delivery,
  }, null, 2));
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Falha ao consultar o diagnóstico.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());

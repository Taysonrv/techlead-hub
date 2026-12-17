import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { prisma } from "../src/database/prisma";
import { SIMER_CLIENTS, SUPPORT_ANALYSTS } from "../src/domain/OperationalScope";
import {
  groupWeeklyQualityItems, indexWeeklyQualityRecipients, isWeeklyQualityTime, weeklyQualityDays, weeklyQualityWindow,
  type WeeklyQualityItem,
} from "../src/domain/WeeklyQualityRules";
import { DataQualityService } from "../src/services/DataQualityService";
import { WeeklyQualityReviewService } from "../src/services/WeeklyQualityReviewService";

const friday = new Date("2026-12-04T12:00:00.000Z");
const tayson = "TAYSON ALVES DE ARAUJO";

test("a rodada usa a sexta-feira de Brasília e respeita o horário programado", () => {
  for (const invalid of ["9:00", "09:60", "25:00", "", null]) assert.equal(isWeeklyQualityTime(invalid), false);
  assert.equal(isWeeklyQualityTime("09:00"), true);
  assert.equal(weeklyQualityWindow(new Date("2026-12-04T11:59:59.999Z"), "09:00").due, null);
  assert.equal(weeklyQualityWindow(friday, "09:00").due?.toISOString(), "2026-12-04T00:00:00.000Z");
  assert.equal(weeklyQualityWindow(new Date("2026-12-05T02:59:59Z"), "09:00").due?.toISOString(), "2026-12-04T00:00:00.000Z");
  assert.equal(weeklyQualityWindow(new Date("2026-12-05T03:00:00Z"), "09:00").due, null);
  assert.equal(weeklyQualityWindow(friday, "09:00").next.toISOString(), "2026-12-11T00:00:00.000Z");
  assert.deepEqual(weeklyQualityDays(undefined), [5]);
  assert.deepEqual(weeklyQualityDays([5, 1, 5, 0]), [0, 1, 5]);
  for (const invalid of [[], null, [7], ["1"], [-1], [1.5]]) assert.equal(weeklyQualityDays(invalid), null);
  assert.equal(weeklyQualityWindow(friday, "09:00", [0, 2]).next.toISOString().slice(0, 10), "2026-12-06");
  assert.equal(weeklyQualityWindow(friday, "09:00", [0, 5]).next.toISOString().slice(0, 10), "2026-12-06");
});

test("agrupa as pendências de um registro e encaminha somente para identidade inequívoca com acesso", () => {
  const ticket = {
    source: "MOVIDESK" as const, id: 1, movideskTicket: 849001, workItemType: "Atendimento",
    title: "Inconsistência de teste", client: SIMER_CLIENTS[0], assignedToName: tayson, createdByName: "Outro criador",
  };
  const [item, task] = groupWeeklyQualityItems({
    problemWithoutCause: [ticket, ticket],
    withoutService: [ticket],
    activeTaskWithVersion: [{ ...ticket, id: 849001, source: "AZURE", movideskTicket: null, assignedToName: null, createdByName: SUPPORT_ANALYSTS[0] }],
  });
  assert.deepEqual(item?.issues, ["problemWithoutCause", "withoutService"]);
  assert.equal(task?.owner, SUPPORT_ANALYSTS[0]);
  const recipient = indexWeeklyQualityRecipients([
    { id: 1, name: "Tayson Araújo", movideskOwnerName: null, eligible: true },
    { id: 2, name: "Cadastro oficial", movideskOwnerName: tayson, eligible: true },
    { id: 3, name: "Débora Dal Correia", movideskOwnerName: null, eligible: false },
    { id: 4, name: "Ana Borges", movideskOwnerName: null, eligible: true },
    { id: 5, name: "Ana Borges", movideskOwnerName: null, eligible: true },
  ]);
  assert.equal(recipient("  Tayson Alves de Araújo  "), 2);
  assert.equal(recipient("Tayson"), null);
  assert.equal(recipient("Débora Dal Correia"), null);
  assert.equal(recipient("Ana Borges"), null);
});

function stubQuery<T>(t: TestContext, delegate: object, read: (input: T) => Promise<unknown>, operation = "findMany") {
  const model = delegate as Record<string, typeof read>;
  const original = model[operation];
  model[operation] = read;
  t.after(() => { model[operation] = original; });
}

test("a revisão semanal usa a mesma causa ausente do card e inclui ocorrências além da lista inicial", async t => {
  const tickets = Array.from({ length: 108 }, (_, index) => ({
    id: index + 1, movideskId: 800100 + index, subject: `Registro de teste ${index}`,
    taskNumber: null, baseStatus: index === 105 ? "Closed" : "New", status: index === 105 ? "Encerrado" : "Novo",
    client: SIMER_CLIENTS[0], owner: tayson, category: index === 107 ? "Dúvida" : "Problema",
    cause: index === 106 ? "Atualização pendente" : null, reason: "Sem motivo",
    service: "SIMER", rawData: {}, lastUpdate: friday, resolvedInFirstCall: false,
  }));
  const azureTasks = [{
    id: 999, title: "APOIO de teste", workItemType: "APOIO", state: "Novo",
    client: SIMER_CLIENTS[0], assignedToName: tayson, createdByName: tayson,
    movideskTicket: tickets[106]?.movideskId,
  }];
  stubQuery(t, prisma.ticket, async () => tickets);
  stubQuery(t, prisma.azureWorkItem, async () => azureTasks);
  stubQuery(t, prisma.movideskSurveyResponse, async () => [
    { ticketId: tickets[105]?.movideskId, value: 1 },
    { ticketId: tickets[104]?.movideskId, value: 1 },
  ]);
  stubQuery(t, prisma.dataQualitySnapshot, async () => []);
  const quality = new DataQualityService();
  const card = await quality.analyze({ issue: "problemWithoutCause", search: "Registro de teste" }, friday) as {
    summary: Record<string, number>; samples: unknown[]; samplesTotal: number;
  };
  const { completion } = await quality.analyze({ search: "Registro de teste" }, friday);
  assert.deepEqual(completion, [{ name: tayson, tickets: 107, total: 321, filled: 215 }]);
  const one = await quality.analyze({ search: String(tickets[106]!.movideskId) }, friday);
  assert.deepEqual(one.completion, [{ name: tayson, tickets: 1, total: 3, filled: 3 }]);
  assert.equal(card.summary.problemWithoutCause, 105);
  assert.equal(card.samples.length, 100);
  assert.equal(card.samplesTotal, 105);
  assert.equal(card.summary.supportLinkDivergence, 0);
  assert.equal(card.summary.doubtWithoutReason, 1);
  assert.equal(card.summary.lowSatisfaction, 1);
  const cases = await quality.weeklyReviewItems(friday);
  assert.equal(cases.filter(item => item.issues.includes("problemWithoutCause")).length, 105);
  assert.ok(cases.every(item => item.id !== tickets[105]?.movideskId));
});

test("a fila pessoal usa os mesmos destinatários e publica uma vez por dia selecionado", async () => {
  const template = { source: "MOVIDESK", title: "Teste", client: SIMER_CLIENTS[0], workItemType: "Atendimento" } as const;
  const items: WeeklyQualityItem[] = [
    { ...template, id: 1, owner: tayson, issues: ["problemWithoutCause", "withoutService"] },
    { ...template, id: 2, owner: SUPPORT_ANALYSTS[0], issues: ["withoutCategory"] },
    { ...template, id: 3, owner: "Responsável sem conta", issues: ["withoutCategory"] },
  ];
  let config: { enabled: boolean; time: string; days?: number[] } = { enabled: true, time: "09:00" };
  const recorded = new Map<number, boolean>();
  type Receipt = { scheduledDate: Date; userId: number; pendingItems: number; issues: number; publishedAt: Date };
  const digests: Receipt[] = [];
  const personal = new Map<number, { userId: number; enabled: boolean; time: string; days: number[] }>();
  let serial = Promise.resolve<unknown>(null);
  const store = {
    systemSetting: { findUnique: async () => ({ value: JSON.stringify(config) }) },
    user: { findMany: async () => [
      { id: 1, name: "Tayson Araújo", movideskOwnerName: null, role: "ADMIN", permissions: null },
      { id: 2, name: SUPPORT_ANALYSTS[0], movideskOwnerName: null, role: "ANALISTA", permissions: ["data-quality"] },
    ] },
    $queryRaw: async () => [],
    weeklyQualityPersonalSchedule: { findMany: async () => [...personal.values()],
      findUnique: async ({where}: {where:{userId:number}}) => personal.get(where.userId) ?? null,
    },
    weeklyQualityReviewRun: {
      findUnique: async ({where}: {where:{scheduledDate:Date}}) => ({teamProcessed:recorded.get(+where.scheduledDate) ?? false}),
      findFirst: async () => recorded.size ? { scheduledDate: new Date(Math.max(...recorded.keys())) } : null,
      upsert: async ({create}: {create:{scheduledDate:Date;teamProcessed:boolean}}) => {
        recorded.set(+create.scheduledDate, recorded.get(+create.scheduledDate) || create.teamProcessed);
      },
    },
    weeklyQualityReviewDigest: {
      findMany: async ({where}: {where:{scheduledDate:Date}}) => digests.filter(x=>+x.scheduledDate === +where.scheduledDate),
      findFirst: async ({where}: {where:{userId:number}}) => digests.filter(x=>x.userId===where.userId).at(-1),
      createMany: async ({data}: {data:Receipt[]}) => { digests.push(...data); },
    },
    $transaction: <T>(run: (database: unknown) => Promise<T>) => {
      const result = serial.then(() => run(store)); serial = result; return result;
    },
  };
  const service = new WeeklyQualityReviewService(store as unknown as typeof prisma, { weeklyReviewItems: async () => items });
  assert.equal(await service.publishIfDue(new Date("2026-12-04T11:00:00Z")), null);
  config = { ...config, enabled: false };
  assert.equal(await service.publishIfDue(friday), null);
  config = { ...config, enabled: true };
  const results = await Promise.all([service.publishIfDue(friday), service.publishIfDue(friday)]);
  const published = results.find(result => result !== null);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(published?.notifiedUsers, 2);
  assert.equal(published?.undeliverable, 1);
  assert.equal(published?.issues, 4);
  assert.deepEqual(digests.map(({publishedAt, ...counts})=>counts), [
    { scheduledDate: new Date("2026-12-04"), userId: 1, pendingItems: 1, issues: 2 },
    { scheduledDate: new Date("2026-12-04"), userId: 2, pendingItems: 1, issues: 1 },
  ]);
  assert.equal(await service.publishIfDue(friday), null);
  assert.deepEqual((await service.scheduleStatus(true, friday)).days, [5]);
  config = { ...config, days: [1, 3] };
  const monday = new Date("2026-12-07T12:00:00Z");
  const wednesday = new Date("2026-12-09T12:00:00Z");
  assert.equal((await service.scheduleStatus(true, friday)).nextDate, "2026-12-07");
  assert.equal((await service.publishIfDue(monday))?.scheduledDate.toISOString().slice(0, 10), "2026-12-07");
  assert.equal((await service.scheduleStatus(true, monday)).nextDate, "2026-12-09");
  assert.equal(await service.publishIfDue(monday), null);
  assert.equal((await service.publishIfDue(wednesday))?.notifiedUsers, 2);
  assert.equal(await service.publishIfDue(wednesday), null);
  assert.equal(recorded.size, 3);
  assert.equal(digests.length, 6);

  const fridayMorning = new Date("2026-12-11T12:00:00Z");
  const fridayLater = new Date("2026-12-11T14:00:00Z");
  config.days = [5];
  personal.set(2,{userId:2,enabled:true,days:[5],time:"11:00"});
  assert.equal((await service.publishIfDue(fridayMorning))?.notifiedUsers,1);
  assert.equal(digests.at(-1)?.userId,1);
  assert.equal((await service.personalScheduleStatus(2,fridayMorning)).nextDate,"2026-12-11");
  assert.equal((await service.publishIfDue(fridayLater))?.notifiedUsers,1);
  assert.equal(digests.at(-1)?.publishedAt,fridayLater);
  assert.equal(await service.publishIfDue(fridayLater),null);
  assert.equal((await service.personalScheduleStatus(2,fridayLater)).nextDate,"2026-12-18");
  personal.set(2,{userId:2,enabled:false,days:[5],time:"11:00"});
  assert.equal((await service.personalScheduleStatus(2,fridayLater)).nextDate,null);
  assert.equal((await service.publishIfDue(new Date("2026-12-18T15:00:00Z")))?.notifiedUsers,1);
  assert.equal(digests.at(-1)?.userId,1);
  personal.delete(2);
  assert.equal((await service.personalScheduleStatus(2,fridayLater)).inherited,true);
  assert.deepEqual((await service.forUser(1, 1)).items.map(item => item.id), [1]);
  assert.deepEqual((await service.forUser(2, 1)).items.map(item => item.id), [2]);
  assert.equal((await service.forUser(3, 1)).pendingItems, 0);
  assert.equal((await service.forUser(1, 1, "withoutCategory")).filteredTotal, 0);
});

const sampleTicket = {
  status: "Em Andamento", baseStatus: "InAttendance", owner: tayson, client: SIMER_CLIENTS[0],
  category: "Problema", cause: "Outros", reason: null, taskNumber: null, taskType: null,
  service: "ATENDIMENTO AO CLIENTE » SIAGRI SIMER » FINANCEIRO", rawData: {},
  createdDate: new Date("2026-11-25T12:00:00Z"), lastUpdate: new Date("2026-11-25T14:00:00Z"),
  ticketType: 2, firstResponseDueDate: new Date("2026-12-03T15:00:00Z"),
};
const sampleTask = {
  workItemType: "Correção Clientes", title: "Correção de teste", state: "Em Andamento", client: SIMER_CLIENTS[0],
  assignedToName: "Desenvolvedor", createdByName: tayson, deliveredVersion: "Não informado", participantMovideskTickets: null,
};

test("tarefa principal concluída ou cancelada no Movidesk ou Azure sai do card e do lembrete", async t => {
  const scenarios = [
    { id:804913, task:26537, movidesk:"3 - CONCLUÍDO", azure:"Em Andamento" },
    { id:812797, task:27025, movidesk:"4 - CANCELADO", azure:"Registro" },
    { id:810001, task:27026, movidesk:null, azure:"3 - CONCLUÍDO" },
    { id:810002, task:27027, movidesk:"Em andamento", azure:"4 – Cancelado" },
    { id:810003, task:27028, movidesk:"Em andamento", azure:"Em Andamento" },
  ];
  stubQuery(t, prisma.ticket, async () => scenarios.map(row => ({...sampleTicket, id:row.id, movideskId:row.id,
    taskNumber:row.task, taskStatus:row.movidesk, subject:"Caso de teste", status:"Fechado", baseStatus:"Closed"})));
  stubQuery(t, prisma.azureWorkItem, async () => scenarios.map(row => ({...sampleTask,id:row.task,movideskTicket:row.id,state:row.azure})));
  stubQuery(t, prisma.dataQualitySnapshot, async () => []);
  const service = new DataQualityService();
  const report = await service.analyze({issue:"ticketClosedTaskOpen"}, friday);
  assert.equal(report.summary.ticketClosedTaskOpen,1);
  assert.deepEqual(report.samples.map(row=>row.movideskTicket),[810003]);
  assert.deepEqual((await service.weeklyReviewItems(friday)).filter(row=>row.issues.includes("ticketClosedTaskOpen")).map(row=>row.id),[810003]);
});

test("valida vínculos pelo universo sincronizado e exige evidência para sinalizar a operação", async t => {
  const tickets = [
    { id: 15, movideskId: 70015, subject: "Correção em outra carteira", taskNumber: 301, taskType: "Correção Clientes" },
    { id: 16, movideskId: 70016, subject: "Referência sem sincronização", taskNumber: 302, taskType: "Correção Clientes" },
    { id: 17, movideskId: 70017, subject: "Tarefa principal ativa", taskNumber: 303, taskType: "Correção Clientes" },
    { id: 18, movideskId: 70018, subject: "Encerramento de tarefa compartilhada", taskNumber: 304, status: "Fechado", baseStatus: "Closed" },
    { id: 19, movideskId: 70019, subject: "Atendimento cancelado", taskNumber: 305, status: "Cancelado", baseStatus: "Closed" },
    { id: 20, movideskId: 70020, subject: "Aguardando retorno", status: "Aguardando retorno do cliente", baseStatus: "Stopped" },
    { id: 21, movideskId: 70021, subject: "Resposta já realizada", slaRealResponseDate: new Date("2026-12-03T14:00:00Z") },
    { id: 22, movideskId: 70022, subject: "Causa ausente e primeira resposta vencida", cause: "Sem causa", service: "ATENDIMENTO AO CLIENTE » SIAGRI SIMER" },
    { id: 23, movideskId: 70023, subject: "Tarefa sem versão de entrega", taskNumber: 308 },
  ].map(row => ({ ...sampleTicket, ...row }));
  const tasks = [
    { id: 303, movideskTicket: 70017 },
    { id: 304, movideskTicket: 70018, participantMovideskTickets: ",70016," },
    { id: 305, movideskTicket: 70019 },
    { id: 306, movideskTicket: 70017, state: "Concluído", deliveredVersion: "7.18.42-rc" },
    { id: 307, movideskTicket: 70017, workItemType: "APOIO", client: SIMER_CLIENTS[1] },
    { id: 308, movideskTicket: 70023, state: "Concluído" },
  ].map(row => ({ ...sampleTask, ...row }));
  stubQuery(t, prisma.ticket, async () => tickets);
  stubQuery(t, prisma.azureWorkItem, async (input: { select?: { title?: boolean } }) =>
    input.select?.title ? tasks : [{ id: 301 }]);
  stubQuery(t, prisma.movideskSurveyResponse, async () => []);
  const service = new DataQualityService();
  const response = await service.analyze({ client: SIMER_CLIENTS[0], type: "Correção Clientes", issue: "danglingTaskTickets|||firstResponseOverdue", page: 1 }, friday);

  assert.equal(response.summary.danglingTaskTickets, 1);
  assert.equal(response.summary.ticketOpenTaskFinished, 0);
  assert.equal(response.summary.ticketClosedTaskOpen, 0);
  assert.equal(response.summary.supportLinkDivergence, 0);
  assert.equal(response.summary.clientMismatch, 0);
  assert.equal(response.summary.ticketOpenTaskWithoutDelivery, 1);
  assert.equal(response.summary.problemWithoutCause, 0);
  assert.equal(response.summary.withoutTicket, undefined);
  assert.equal(response.summary.withoutClient, undefined);
  assert.deepEqual(response.samples[0].issues, ["danglingTaskTickets", "firstResponseOverdue"]);
  assert.equal(response.samples[0].movideskTicket, 70016);
  assert.equal(response.samples[0].firstResponseDueAt?.toISOString(), sampleTicket.firstResponseDueDate.toISOString());
  assert.equal(response.samples.length, 4);

  const focused = await service.analyze({ issue: "problemWithoutCause|||firstResponseOverdue", search: "causa ausente" }, friday);
  assert.equal(focused.samplesTotal, 1);
  assert.deepEqual(focused.samples[0].issues, ["firstResponseOverdue", "problemWithoutCause"]);
  assert.equal(focused.summary.genericSimerService, 1);
  const byStatus = await service.analyze({ issue: "awaitingReturnOverdue", search: "aguardando retorno" }, friday);
  assert.equal(byStatus.samplesTotal, 1);
  assert.equal(byStatus.summary.firstResponseOverdue, 0);
});

test("registra um snapshot por dia de Brasília e recalcula o histórico sem visitar cada recorte", async t => {
  const dates = [new Date("2026-12-04T02:59:00Z"), new Date("2026-12-04T03:00:00Z")];
  const snapshots = new Map<string, { snapshotDate: Date; metrics: unknown }>();
  let secondDay = false;
  stubQuery(t, prisma.ticket, async () => [
    { ...sampleTicket, id: 1, movideskId: 1, subject: "Ocorrência A", cause: secondDay ? "Outros" : null },
    { ...sampleTicket, id: 2, movideskId: 2, subject: "Ocorrência B", owner: SUPPORT_ANALYSTS[0], client: SIMER_CLIENTS[1], cause: null },
  ]);
  stubQuery(t, prisma.azureWorkItem, async () => []);
  stubQuery(t, prisma.movideskSurveyResponse, async () => []);
  stubQuery(t, prisma.dataQualitySnapshot, async (args: { where: { scopeKey_snapshotDate: { snapshotDate: Date } } }) =>
    snapshots.get(args.where.scopeKey_snapshotDate.snapshotDate.toISOString()), "findUnique");
  stubQuery(t, prisma.dataQualitySnapshot, async (args: { data: { snapshotDate: Date; metrics: unknown }[] }) => {
    const entry = args.data[0];
    const key = entry.snapshotDate.toISOString();
    assert.equal(snapshots.has(key), false);
    snapshots.set(key, entry);
    return { count: 1 };
  }, "createMany");
  stubQuery(t, prisma.dataQualitySnapshot, async () => [...snapshots.values()]);
  const service = new DataQualityService();
  await Promise.all([service.recordDailySnapshot(dates[0]), service.recordDailySnapshot(dates[0])]);
  secondDay = true;
  await service.recordDailySnapshot(dates[1]);

  const clientTrend = await service.analyze({ user: tayson, client: SIMER_CLIENTS[0], summaryOnly: true }, dates[1]);
  assert.deepEqual(clientTrend.trend, [
    { date: "2026-12-03", total: 2, critical: 1 },
    { date: "2026-12-04", total: 1, critical: 1 },
  ]);
  assert.equal(clientTrend.samplesTotal, 1);
  assert.deepEqual(clientTrend.samples, []);
  const otherTrend = await service.analyze({ client: SIMER_CLIENTS[1] }, dates[1]);
  assert.deepEqual(otherTrend.trend.map(point => point.total), [2, 2]);
  const searched = await service.analyze({ search: "Ocorrência A" }, dates[1]);
  assert.deepEqual(searched.trend, []);
  assert.equal(snapshots.size, 2);
});

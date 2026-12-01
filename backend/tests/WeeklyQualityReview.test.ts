import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { prisma } from "../src/database/prisma";
import { SIMER_CLIENTS, SUPPORT_ANALYSTS } from "../src/domain/OperationalScope";
import {
  groupWeeklyQualityItems, indexWeeklyQualityRecipients, isWeeklyQualityTime, weeklyQualityWindow,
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
});

test("agrupa as pendências de um registro e encaminha somente para identidade inequívoca com acesso", () => {
  const ticket = {
    source: "MOVIDESK" as const, id: 1, movideskTicket: 849001, workItemType: "Atendimento",
    title: "Inconsistência de teste", client: SIMER_CLIENTS[0], assignedToName: tayson, createdByName: "Outro criador",
  };
  const [item, task] = groupWeeklyQualityItems({
    problemWithoutCause: [ticket, ticket],
    withoutService: [ticket],
    withoutTicket: [{ ...ticket, id: 849001, source: "AZURE", movideskTicket: null, assignedToName: null, createdByName: SUPPORT_ANALYSTS[0] }],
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

function stubQuery(t: TestContext, delegate: object, read: () => Promise<unknown>) {
  const model = delegate as { findMany: typeof read };
  const original = model.findMany;
  model.findMany = read;
  t.after(() => { model.findMany = original; });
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
  const card = await quality.analyze({ issue: "problemWithoutCause", search: "Registro de teste" }) as {
    summary: Record<string, number>; samples: unknown[]; samplesTotal: number;
  };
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

test("a fila pessoal e a publicação semanal usam os mesmos destinatários e uma rodada por sexta-feira", async () => {
  const template = { source: "MOVIDESK", title: "Teste", client: SIMER_CLIENTS[0], workItemType: "Atendimento" } as const;
  const items: WeeklyQualityItem[] = [
    { ...template, id: 1, owner: tayson, issues: ["problemWithoutCause", "withoutService"] },
    { ...template, id: 2, owner: SUPPORT_ANALYSTS[0], issues: ["withoutCategory"] },
    { ...template, id: 3, owner: "Responsável sem conta", issues: ["withoutCategory"] },
  ];
  let config = { enabled: true, time: "09:00" };
  let recorded: { scheduledDate: Date } | undefined;
  const digests: unknown[] = [];
  type StoreData = Array<{ scheduledDate: Date }>;
  const store = {
    systemSetting: { findUnique: async () => ({ value: JSON.stringify(config) }) },
    user: { findMany: async () => [
      { id: 1, name: "Tayson Araújo", movideskOwnerName: null, role: "ADMIN", permissions: null },
      { id: 2, name: SUPPORT_ANALYSTS[0], movideskOwnerName: null, role: "ANALISTA", permissions: ["data-quality"] },
    ] },
    weeklyQualityReviewRun: {
      findUnique: async () => recorded,
      createMany: async ({ data }: { data: StoreData }) => {
        if (recorded) return { count: 0 };
        recorded = data[0];
        return { count: 1 };
      },
    },
    weeklyQualityReviewDigest: {
      createMany: async ({ data }: { data: StoreData }) => { digests.push(...data); },
    },
    $transaction: async <T>(run: (database: unknown) => Promise<T>) => run(store),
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
  assert.deepEqual(digests, [
    { scheduledDate: new Date("2026-12-04"), userId: 1, pendingItems: 1, issues: 2 },
    { scheduledDate: new Date("2026-12-04"), userId: 2, pendingItems: 1, issues: 1 },
  ]);
  assert.equal(await service.publishIfDue(friday), null);
  assert.deepEqual((await service.forUser(1, 1)).items.map(item => item.id), [1]);
  assert.deepEqual((await service.forUser(2, 1)).items.map(item => item.id), [2]);
  assert.equal((await service.forUser(3, 1)).pendingItems, 0);
  assert.equal((await service.forUser(1, 1, "withoutCategory")).filteredTotal, 0);
});

import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { Prisma } from "@prisma/client";
import { prisma } from "../src/database/prisma";
import { azureOperationalScope, SIMER_CLIENTS } from "../src/domain/OperationalScope";
import { CoordinationService } from "../src/services/CoordinationService";

const date = (day: number, hour: number) => new Date(2026, 10, day, hour);

function mockFindMany<Args, Row>(t: TestContext, delegate: object, read: (args: Args) => Promise<Row[]>) {
  const model = delegate as { findMany: typeof read };
  const original = model.findMany;
  const mock = t.mock.fn(read);
  model.findMany = mock;
  t.after(() => { model.findMany = original; });
  return mock;
}

test("OLA Desenvolvimento usa todas as Tasks medidas e a cobertura explica cada Bug excluído", async t => {
  const tickets = Array.from({ length: 21 }, (_, index) => {
    const id = index + 1;
    return {
      movideskId: id, subject: `Bug ${id}`, client: SIMER_CLIENTS[0], owner: "Analista",
      category: "Bug", urgency: "Crítica", createdDate: date(23, 8),
      taskNumber: [14, 15, 16, 19, 21].includes(id) ? null : 100 + id,
      taskStatus: null, taskTitle: null, taskType: null,
    };
  });
  const tasks = tickets.slice(0, 14).map(ticket => {
    const id = ticket.movideskId;
    return {
      id: 100 + id, title: `Task ${id}`, state: id <= 9 ? "Concluída" : "Em desenvolvimento",
      azureCreatedAt: id <= 6 ? date(23, 9) : id <= 9 ? date(24, 11) : date(27, 17),
      stateChangedAt: id === 9 ? date(25, 11) : id <= 6 ? date(23, 10) : id <= 9 ? date(24, 12) : null,
      azureChangedAt: null, azureClosedAt: null, criticality: null,
      movideskTicket: id === 14 ? null : id,
      participantMovideskTickets: id === 14 ? ",14,115," : null,
    };
  });
  mockFindMany(t, prisma.ticket, async () => tickets);
  const findTasks = mockFindMany(t, prisma.azureWorkItem, async (args: Prisma.AzureWorkItemFindManyArgs) => {
    if (Array.isArray(args.where?.AND)) {
      assert.deepEqual(args.where.AND[0], azureOperationalScope());
      assert.deepEqual(args.where.AND[1]?.OR?.[2], { participantMovideskTickets: { not: null } });
      return tasks;
    }
    assert.deepEqual(args.select, { id: true, movideskTicket: true });
    assert.deepEqual(args.where?.OR, [
      { id: { in: [117, 118, 120] } }, { movideskTicket: { in: [15, 16, 17, 18, 19, 20, 21] } },
    ]);
    return [{ id: 120, movideskTicket: null }, { id: 244, movideskTicket: 21 }];
  });

  const result = await new CoordinationService().slaDevelopmentFlow(5, "2026-11-23", "2026-11-27");
  assert.equal(findTasks.mock.callCount(), 2);
  assert.equal(result.summary.factoryWithinOla, 13);
  assert.equal(result.summary.bugsWithTask, 14);
  assert.equal(result.summary.concluded, 9);
  assert.equal(result.summary.totalWithinSla, 8);
  assert.equal(result.byPriority[0]?.factoryWithinOla, 13);
  assert.equal(result.rows.find(row => row.movideskId === 14)?.taskNumber, 114);
  assert.deepEqual(result.health.components.find(component => component.key === "factory"), {
    key: "factory", label: "OLA Desenvolvimento", score: 92.9, weight: 30, detail: "13 de 14 dentro do limite",
  });
  assert.equal(result.health.score, 75.3);
  assert.equal(result.health.status, "attention");
  assert.equal(result.dataQuality.linkageRate, 66.7);
  assert.equal(result.dataQuality.missingAzure, 7);
  assert.deepEqual(result.dataQuality.cases.map(item => [item.movideskId, item.reason, item.taskNumber]), [
    [15, "noTaskLink", null], [16, "noTaskLink", null],
    [17, "taskNotInLocalBase", 117], [18, "taskNotInLocalBase", 118],
    [19, "noTaskLink", null], [20, "taskOutsideScope", 120], [21, "taskOutsideScope", null],
  ]);
});

test("a cobertura registra dados incompletos e vínculos de participante ambíguos", async t => {
  const tickets = [1, 2, 3, 4].map(id => ({
    movideskId: id, subject: `Bug ${id}`, client: SIMER_CLIENTS[0], category: "Bug",
    createdDate: date(23, 8), taskNumber: id < 4 ? id : null, urgency: id === 2 ? null : "Crítica",
  }));
  mockFindMany(t, prisma.ticket, async () => tickets);
  mockFindMany(t, prisma.azureWorkItem, async () => [
    { id: 1, azureCreatedAt: null },
    { id: 2, azureCreatedAt: date(24, 8), criticality: null },
    { id: 3, azureCreatedAt: date(22, 8), state: "Novo" },
    { id: 5, participantMovideskTickets: ",4,4," },
    { id: 6, participantMovideskTickets: ",4," },
  ]);
  const result = await new CoordinationService().slaDevelopmentFlow(5, "2026-11-23", "2026-11-27");
  assert.deepEqual(result.dataQuality.cases.map(item => item.reason), [
    "missingTaskCreatedAt", "missingPriority", "invalidTimeline", "ambiguousTaskLink",
  ]);
  assert.equal(result.dataQuality.linked, 0);
  assert.equal(result.dataQuality.missingAzure, 1);
  assert.equal(result.dataQuality.missingTaskCreatedAt, 1);
  assert.equal(result.dataQuality.missingPriority, 1);
  assert.equal(result.dataQuality.invalidTimeline, 1);
});

import assert from "node:assert/strict";
import test from "node:test";
import { SIMER_CLIENTS } from "../src/domain/OperationalScope";
import { investigationSearchTerms, investigationService, rankInvestigationCases } from "../src/domain/TicketInvestigation";

const ticket = {
  movideskId: 100, subject: "Falha nos títulos do borderô com NF-e após gravar", client: SIMER_CLIENTS[0],
  service: "ATENDIMENTO AO CLIENTE » SIMER » Financeiro", serviceFirstLevel: "ATENDIMENTO AO CLIENTE",
  serviceSecondLevel: "SIMER", serviceThirdLevel: null, category: "Problema", cause: "Não identificada",
  deliveredVersion: "7.18.42-rc", taskNumber: 500, createdDate: new Date("2026-11-27T14:00:00Z"),
};

test("similar cases require subject evidence or a shared task, even for the same client and version", () => {
  const ranked = rankInvestigationCases(ticket, [
    ticket,
    { ...ticket, movideskId: 101, taskNumber: null, subject: "Falha após gravar cotação" },
    { ...ticket, movideskId: 102, taskNumber: null, subject: "Cadastro dos contratos rurais" },
    { ...ticket, movideskId: 103, taskNumber: null, subject: "Nao baixa titulo de bordero com NFe", client: SIMER_CLIENTS[1] },
    { ...ticket, movideskId: 104, subject: "Retorno do banco" },
  ]);

  assert.deepEqual(ranked.map(item => item.movideskId), [104, 103, 101]);
  assert.ok(ranked[0]?.reasons.includes("Mesma tarefa informada"));
  assert.deepEqual(ranked[1]?.matchedTerms, ["títulos", "borderô", "NF-e"]);
  assert.equal(ranked[1]?.strong, true);
  assert.equal(ranked[1]?.sameClient, false);
  assert.equal(ranked[2]?.strong, false);
  assert.ok(ranked.every(item => !item.reasons.includes("Mesma causa registrada")));
});

test("generic product and sentence boilerplate are not references for a similar ticket", () => {
  const target = { ...ticket, subject: "Erro após gravar a atualização", service: "ATENDIMENTO AO CLIENTE » SIMER", taskNumber: null };
  const related = { ...target, movideskId: 101, subject: "Erro após gravar a baixa" };
  assert.equal(investigationService(target), null);
  assert.equal(investigationService(ticket), "Financeiro");
  assert.deepEqual(rankInvestigationCases(target, [related]), []);
  assert.deepEqual(investigationSearchTerms("Erro com NFe nos títulos 88888"), ["nfe", "nf-e", "título", "titulo"]);
});

test("client history fills missing months and omits comparisons against an incomplete month", async (t) => {
  const { prisma } = await import("../src/database/prisma");
  const { InvestigationIntelligenceService } = await import("../src/services/InvestigationIntelligenceService");
  const original = prisma.ticket.findMany;
  const createdDates = ["2026-06-01T03:00:00Z", ...Array<string>(6).fill("2026-09-03T12:00:00Z")];
  const rows = createdDates.map(date => ({ ...ticket, createdDate: new Date(date) }));
  prisma.ticket.findMany = (async () => rows) as typeof original;
  t.after(() => { prisma.ticket.findMany = original; });
  const subject = { ...ticket, status: "Fechado", registeredVersion: null, createdDate: rows[1]!.createdDate };
  const service = new InvestigationIntelligenceService();
  const partial = await service.analyze(subject, [], new Date("2026-09-10T12:00:00Z"));
  const complete = await service.analyze(subject, [], new Date("2026-10-04T12:00:00Z"));

  assert.deepEqual(partial.clientHistory?.monthly.slice(-4), [
    { month: "2026-06", total: 1, partial: false }, { month: "2026-07", total: 0, partial: false },
    { month: "2026-08", total: 0, partial: false }, { month: "2026-09", total: 6, partial: true },
  ]);
  assert.equal(partial.signals.length, 0);
  assert.equal(complete.clientHistory?.monthly.at(-1)?.partial, false);
  assert.equal(complete.signals[0]?.title, "Volume acima da média do cliente");
});

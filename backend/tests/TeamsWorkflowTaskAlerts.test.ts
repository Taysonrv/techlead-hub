import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import test, { type TestContext } from "node:test";
import type { Prisma } from "@prisma/client";
import { prisma } from "../src/database/prisma";
import { SUPPORT_ANALYSTS } from "../src/domain/OperationalScope";
import { AzureDevOpsSyncScheduler } from "../src/jobs/AzureDevOpsSyncScheduler";
import { TeamsWorkflowScheduler } from "../src/jobs/TeamsWorkflowScheduler";
import { AzureDevOpsService } from "../src/services/AzureDevOpsService";
import { AZURE_WORK_ITEM_FIELDS, mapAzureWorkItem } from "../src/services/AzureWorkItemMapper";
import { enqueueSupportTaskReturnedToRegistro } from "../src/services/TeamsWorkflowEvents";
import type { TeamsWorkflowOutboxDelegate, TeamsWorkflowOutboxRow } from "../src/services/TeamsWorkflowOutboxClient";

const encryptionSecret = "teams-test-shared-configuration-key-only";
const workflowUrl = "https://example.invalid/new-task";
const ticketBaseUrl = "https://movidesk.example.invalid";
const config = {
  APP_DATABASE_READY: "true",
  SYSTEM_CONFIG_KEY: encryptionSecret,
  TEAMS_SUPPORT_NEW_TICKETS_ENABLED: "false",
  TEAMS_AZURE_TASK_CREATED_ENABLED: "false",
  TEAMS_AZURE_TASK_CREATED_WEBHOOK_URL: "",
  TEAMS_AZURE_TASK_REGISTRO_ENABLED: "false",
  TEAMS_TICKET_BASE_URL: "",
};

function setEnv(t: TestContext, values: Record<string, string>) {
  const original = Object.keys(values).map(key => [key, process.env[key]] as const);
  t.after(() => {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, values);
}

function mockPrismaMethod<Args extends unknown[], Result>(t: TestContext, target: object, method: string, implementation: (...args: Args) => Result) {
  const delegate = target as Record<string, unknown>;
  const original = delegate[method];
  const mock = t.mock.fn(implementation);
  delegate[method] = mock;
  t.after(() => { delegate[method] = original; });
  return mock;
}

function setting(key: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(encryptionSecret).digest(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { key, value: ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":") };
}

test("ciclo Azure sem usuário enfileira APOIOs e correções dos cinco analistas e envia com o fluxo ativo", async t => {
  setEnv(t, config);
  const creators = ["Alan Neto", "Renan Sousa", "Tayson Araujo", "Luiz Cunha", "André Dias"];
  const eligible = creators.flatMap(name => ["APOIO", "Correção Clientes"].map(type => ({ name, type, ticketId: 98_001 })));
  const ineligible = [
    ...[SUPPORT_ANALYSTS[1], SUPPORT_ANALYSTS[2], SUPPORT_ANALYSTS[6], "Pessoa de outra equipe"].map(name => ({ name, type: "APOIO", ticketId: 98_001 })),
    { name: "Luiz Antônio", type: "Evolução", ticketId: 98_001 },
    { name: "Luiz Antônio", type: "Correção Clientes", ticketId: null },
  ];
  const items = [...eligible, ...ineligible].map(({ name, type, ticketId }, index) => ({
    id: index + 1,
    rev: 1,
    fields: {
      "System.WorkItemType": type,
      "System.Title": "Tarefa simulada",
      "System.State": "Registro",
      "System.CreatedBy": name === "Luiz Cunha" ? { uniqueName: "Luiz Cunha <luiz@example.invalid>" }
        : name === "André Dias" ? "André Dias <andre@example.invalid>" : { displayName: name },
      // Luiz abriu a tarefa antes da janela; o número Movidesk só veio nesta revisão.
      "System.CreatedDate": name === "Luiz Cunha" ? "2026-12-01T09:00:00Z" : "2026-12-04T12:02:00Z",
      "System.ChangedDate": "2026-12-04T12:02:00Z",
      [AZURE_WORK_ITEM_FIELDS.movideskTicket]: ticketId,
    },
  }));

  let workflowEnabled = "true";
  const settings = mockPrismaMethod(t, prisma.systemSetting, "findMany", async ({ where }: { where: { key: { in: string[] } } }) => {
    assert.ok(where.key.in.includes("teamsTaskCreatedEnabled"));
    assert.ok(!where.key.in.includes("pat"));
    return [setting("teamsTaskCreatedEnabled", workflowEnabled), setting("teamsTaskCreatedWebhook", workflowUrl), setting("teamsTicketBaseUrl", ticketBaseUrl)];
  });
  t.mock.method(AzureDevOpsService.prototype, "discoverSupportedWorkItemIdsChangedSince", async () => ({ ids: items.map(item => item.id) }));
  t.mock.method(AzureDevOpsService.prototype, "getWorkItemsBatch", async () => items);
  mockPrismaMethod(t, prisma.azureSyncRun, "findFirst", async () => ({ startedAt: new Date("2026-12-04T12:01:00Z") }));
  const sync = mockPrismaMethod(t, prisma.azureSyncRun, "create", async ({ data }: { data: { userId: unknown; source: unknown } }) => {
    assert.equal(data.userId, null);
    assert.equal(data.source, "SCHEDULED");
    return { id: 3, batch: "test-azure-scheduled" };
  });
  mockPrismaMethod(t, prisma.azureSyncRun, "update", async () => ({}));
  const alreadyImported = items.filter(item => item.fields["System.CreatedBy"] &&
    typeof item.fields["System.CreatedBy"] === "object" && "uniqueName" in item.fields["System.CreatedBy"]);
  // O primeiro item já foi importado por uma carga sem envio de eventos.
  const manualImport = mapAzureWorkItem(items[0]!, 2);
  mockPrismaMethod(t, prisma.azureWorkItem, "findMany", async () => [
    manualImport,
    ...alreadyImported.map(item => ({
      id: item.id, revision: 0, createdByName: "Luiz Cunha", movideskTicket: null,
      state: "Registro", azureChangedAt: new Date("2026-12-01T09:00:00Z"),
    })),
  ]);

  const queued: Array<{ eventKey: string; eventType: string; payload: Prisma.JsonObject; movideskId: number; azureWorkItemId: number }> = [];
  const tx = {
    $queryRaw: async () => [{ acquired: true }],
    $executeRaw: async () => 1,
    azureWorkItem: { create: async () => ({}), update: async () => ({}) },
    ticket: { findUnique: async () => ({ client: "Cliente de teste" }) },
    teamsWorkflowOutbox: { createMany: async ({ data, skipDuplicates }: { data: typeof queued; skipDuplicates: boolean }) => {
      assert.equal(skipDuplicates, true);
      queued.push(...data);
      return { count: data.length };
    } },
  };
  mockPrismaMethod(t, prisma.ticket, "findUnique", tx.ticket.findUnique);
  mockPrismaMethod(t, prisma.teamsWorkflowOutbox, "createMany", tx.teamsWorkflowOutbox.createMany);
  mockPrismaMethod(t, prisma, "$transaction", async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx));
  const request = t.mock.method(globalThis, "fetch", async (url: URL, { body }: RequestInit) => {
    assert.equal(url.href, workflowUrl);
    const card = JSON.parse(String(body));
    assert.equal(card.body[0].text, "Nova task do Suporte SIMER");
    assert.match(JSON.stringify(card.body), /Luiz Cunha/);
    return new Response(null, { status: 202 });
  });

  const azure = new AzureDevOpsSyncScheduler();
  await (azure as unknown as { execute(): Promise<void> }).execute();
  assert.equal(sync.mock.callCount(), 1);
  assert.deepEqual(queued.map(row => row.payload.creator), eligible.map(({ name }) => name));
  assert.equal(request.mock.callCount(), 0);

  const luiz = queued.find(row => row.payload.creator === "Luiz Cunha")!;
  const candidate: TeamsWorkflowOutboxRow = {
    ...luiz, id: "queued-sample", status: "PENDING", attempts: 0, lockedUntil: null,
    createdAt: new Date(), nextAttemptAt: new Date(),
  };
  let deliveryStatus: unknown;
  const outbox: TeamsWorkflowOutboxDelegate = {
    findFirst: async () => candidate,
    updateMany: async () => ({ count: 1 }),
    update: async ({ data }) => { deliveryStatus = data.status; return candidate; },
    count: async () => 0,
    createMany: async () => ({ count: 0 }),
  };
  process.env.TEAMS_AZURE_TASK_CREATED_ENABLED = "false";
  process.env.TEAMS_AZURE_TASK_CREATED_WEBHOOK_URL = "";
  const worker = new TeamsWorkflowScheduler({ teamsWorkflowOutbox: outbox } as unknown as typeof prisma);
  t.after(() => worker.stop());
  const tick = () => (worker as unknown as { tick(): Promise<void> }).tick();
  await tick();
  assert.equal(request.mock.callCount(), 1);
  assert.equal(deliveryStatus, "SENT");

  workflowEnabled = "false";
  await tick();
  assert.equal(request.mock.callCount(), 1);
  assert.equal(settings.mock.callCount(), 3);
});

test("retorno a Registro aceita os cinco autores com vínculo Movidesk", async t => {
  setEnv(t, { TEAMS_AZURE_TASK_REGISTRO_ENABLED: "true" });
  const keys: string[] = [];
  const tx = {
    ticket: { findUnique: async () => null },
    teamsWorkflowOutbox: { createMany: async ({ data }: { data: { eventKey: string }[] }) => keys.push(...data.map(row => row.eventKey)) },
  } as unknown as Prisma.TransactionClient;
  const task = { id: 881, title: "Ajuste simulado", workItemType: "APOIO", state: "Registro", revision: 3, movideskTicket: 98_001 };
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, createdByName: "Renan Sousa <fixture@example.invalid>" });
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, id: 882, createdByName: "Alan Neto" });
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, id: 883, workItemType: "Correção Clientes", createdByName: "Luiz Antônio" });
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, id: 884, createdByName: "Tayson Araujo" });
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, id: 885, createdByName: SUPPORT_ANALYSTS[1] });
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, id: 886, workItemType: "Evolução", createdByName: "Luiz Antônio" });
  await enqueueSupportTaskReturnedToRegistro(tx, "Registro", { ...task, id: 887, createdByName: "Alan Neto" });
  await enqueueSupportTaskReturnedToRegistro(tx, "Em atendimento", { ...task, id: 888, createdByName: "André Dias" });
  assert.deepEqual(keys, ["azure-task-registro:881:r3", "azure-task-registro:882:r3", "azure-task-registro:883:r3", "azure-task-registro:884:r3", "azure-task-registro:888:r3"]);
});

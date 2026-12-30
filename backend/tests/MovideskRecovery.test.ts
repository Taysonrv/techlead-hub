import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../src/database/prisma";
import { MovideskService } from "../src/services/MovideskService";
import { MovideskJsonImportService } from "../src/services/MovideskJsonImportService";
import { movideskSyncAnchor, movideskSyncIntervalMinutes } from "../src/domain/MovideskSyncPolicy";
import { MovideskController } from "../src/controllers/MovideskController";
import { tryAcquireMovideskApi, releaseMovideskApi, movideskApiOwner } from "../src/jobs/MovideskSyncCoordinator";

test("frequência de telemetria e scheduler usa cinco minutos; cursor preserva início da execução", () => {
  assert.equal(movideskSyncIntervalMinutes(""), 5);
  assert.equal(movideskSyncIntervalMinutes("2"), 2);
  assert.equal(movideskSyncIntervalMinutes("invalid"), 5);
  const createdAt = new Date("2026-10-11T20:00:00Z");
  assert.equal(movideskSyncAnchor({ createdAt, metadata: { startedAt: "2026-10-09T20:00:00Z" } })?.toISOString(), "2026-10-09T20:00:00.000Z");
  assert.equal(movideskSyncAnchor({ createdAt, metadata: { startedAt: "invalid" } }), createdAt);
});

function mockMethod(t: TestContext, target: any, name: string, replacement: any) {
  const original = target[name];
  target[name] = replacement;
  t.after(() => { target[name] = original; });
}

function setup(t: TestContext, reconciled: boolean, coopermutumTitles = true, dexSeeds = true, members:unknown[] = []) {
  const now = new Date();
  mockMethod(t,prisma.systemSetting,"findUnique",async()=>null);
  mockMethod(t,prisma.user,"findMany",async()=>members);
  const saved: any[] = [];
  const previous = { createdAt: now, metadata: { coopermutumTitles, dexSeeds, startedAt: new Date(now.getTime() - 60_000).toISOString() } };
  mockMethod(t, prisma.auditLog, "findFirst", async (args: any) => {
    if (args.where.action.includes("BASELINE_COMPLETED")) return { id: 1 };
    if (args.where.metadata) return reconciled ? previous : null;
    return previous;
  });
  mockMethod(t, prisma.auditLog, "create", async (args: any) => { saved.push(args.data); return { id: 10, ...args.data }; });
  return { now, saved };
}

test("consulta vazia confirma execução e primeira reconciliação recupera sete dias", async (t) => {
  const { now, saved } = setup(t, false);
  const service = new MovideskService();
  t.mock.method(service as any, "scopedPages", async function* ({ since }: { since: Date }) {
    assert.ok(since.getTime() <= now.getTime() - 6.99 * 24 * 60 * 60_000);
    yield [];
  });
  const result = await service.syncTickets(null, false, false);
  assert.equal(result.reconciliation, true);
  assert.equal(result.queriedPages, 1);
  assert.equal(result.pages, 0);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].metadata.reconciliation, true);
  assert.ok(saved[0].metadata.startedAt);
});

test("reconciliação recente mantém ciclo de seis horas e falha não avança cursor", async (t) => {
  const { now, saved } = setup(t, true);
  const service = new MovideskService();
  t.mock.method(service as any, "scopedPages", async function* ({ since }: { since: Date }) {
    assert.ok(Math.abs(now.getTime() - since.getTime() - 361 * 60_000) < 1000);
    throw new Error("API indisponível");
  });
  await assert.rejects(service.syncTickets(null, false, false), /API indisponível/);
  assert.equal(saved.length, 0);
});

test("reconciliação importa apenas clientes SIMER; erros não confirmam janela", async (t) => {
  const { saved } = setup(t, false);
  const service = new MovideskService();
  const stamp = "2026-10-09T17:00:00.000Z";
  t.mock.method(service as any, "scopedPages", async function* () {
    yield Array.from({ length: 50 }, (_, i) => ({ id: i + 1, lastUpdate: stamp, clients: [{ organization: { businessName: i === 0 ? "CLIENTE EXTERNO" : "COAP - SORRISO-MT" } }] }));
    yield [];
  });
  t.mock.method(MovideskJsonImportService.prototype, "execute", async (buffer: Buffer) => {
    const rows = JSON.parse(buffer.toString());
    assert.equal(rows.length, 49);
    assert.equal(rows.some((row: any) => row.id === 1), false);
    return { totalRows: 49, created: 48, updated: 0, ignored: 0, errors: 1 } as any;
  });
  const result = await service.syncTickets(null, false, false);
  assert.equal(result.queriedPages, 2);
  assert.equal(result.errors, 1);
  assert.equal(saved.length, 0);
});

test("telemetria exibe execução sem tickets, frequência real e próxima consulta", async (t) => {
  const { now } = setup(t, true);
  mockMethod(t, prisma.ticket, "count", async () => 0);
  mockMethod(t, prisma.importRun, "findFirst", async () => null);
  const result = await new MovideskService().baselineStatus();
  assert.equal(result.lastIncremental?.finishedAt, now);
  assert.equal(result.scheduler.intervalMinutes, movideskSyncIntervalMinutes());
  assert.equal(result.scheduler.overlapMinutes, 360);
});

test("sincronização manual respeita ciclo automático e libera exclusão após falha", async (t) => {
  t.after(() => { releaseMovideskApi("TICKETS"); releaseMovideskApi("MANUAL"); });
  const controller = new MovideskController();
  let status = 200;
  const response: any = { status(value: number) { status = value; return this; }, json(value: unknown) { return value; } };
  const sync = t.mock.method(MovideskService.prototype, "syncTickets", async () => { throw new Error("falha"); });
  assert.equal(tryAcquireMovideskApi("TICKETS"), true);
  await controller.sync({} as any, response);
  assert.equal(status, 409);
  assert.equal(sync.mock.callCount(), 0);
  releaseMovideskApi("TICKETS");
  await controller.sync({} as any, response);
  assert.equal(status, 500);
  assert.equal(movideskApiOwner(), null);
});

test("primeira incremental recupera títulos da matriz em tickets atuais e históricos sem exigir analista do Suporte", async t => {
  const { saved } = setup(t, true, false);
  const service = new MovideskService();
  const org = "SIAGRI SISTEMAS - RIO VERDE-GO (MATRIZ)";
  const seen: number[] = [];
  t.mock.method(service as any, "token", () => "fixture");
  t.mock.method(service as any, "getWithRetry", async (url: string, config: any) => {
    const filter = config.params.$filter;
    const past = url.endsWith("/past");
    if (!filter.includes("contains(subject,")) {
      assert.ok(!past);
      assert.match(filter, /lastUpdate gt/);
      return { data: [] };
    }
    assert.ok(filter.includes(org));
    assert.match(filter, /createdDate ge 2026-01-01/);
    assert.doesNotMatch(filter, /owner\/|lastUpdate gt/);
    const row = { id: 10, type: 2, subject: "Carga - CooperMutum", owner: { businessName: "Outro" },
      clients: [{ organization: { businessName: org } }], lastUpdate: "2026-03-05T09:00:00.000Z" };
    return { data: past ? [{ ...row, id: 20, subject: "Teste (COPERMUTUM)" }] : [
      row, { ...row, id: 11, type: 1 }, { ...row, id: 12, subject: "XCoopermutumX" },
      { ...row, id: 13, subject: "Outro projeto" }, { ...row, id: 14, clients: [{ organization: { businessName: "Outra" } }] },
    ] };
  });
  t.mock.method(MovideskJsonImportService.prototype, "execute", async (buffer: Buffer) => {
    const rows = JSON.parse(buffer.toString());
    for (const row of rows) {
      assert.equal(row.clients[0].organization.businessName, org);
      seen.push(row.id);
    }
    return { totalRows: rows.length, created: rows.length, updated: 0, ignored: 0, errors: 0 } as any;
  });
  await service.syncTickets(null, false, false);
  assert.deepEqual(seen, [10, 20]);
  assert.equal(saved[0].metadata.coopermutumTitles, true);
});

test("após a atualização apenas a DEX precisa recuperar o histórico se a matriz já foi sincronizada", async t => {
  const { saved } = setup(t,true,true,false);
  const service = new MovideskService();
  let dex = 0;
  t.mock.method(service as any, "token", () => "fixture");
  t.mock.method(service as any, "getWithRetry", async (url:string,config:any) => {
    const filter = config.params.$filter;
    if (filter.includes("'DEX SEEDS'")) {
      dex++;
      assert.match(filter,/createdDate ge/);
      assert.ok(filter.includes("'DEX'"));
    } else {
      assert.ok(!url.endsWith("/past"));
      assert.match(filter,/lastUpdate gt/);
    }
    return { data: [] };
  });
  await service.syncTickets(null,false,false);
  assert.equal(dex,2);
  assert.ok(saved[0].metadata.dexSeeds);
});

test("uma organização nova recebe histórico atual e arquivado na próxima incremental",async t=>{
  const {applyProjectScope}=await import("../src/domain/OperationalScope");
  const {initialPortfolio}=await import("../src/domain/Implementation");
  const {saved}=setup(t,true);
  const projects=initialPortfolio().projects;
  const client="Histórico QA";
  applyProjectScope([...projects,{client,live:""}]);
  t.after(()=>applyProjectScope(projects));
  const calls:{past?:boolean;projectBackfill?:string[]}[]=[];
  const service=new MovideskService();
  t.mock.method(service as any,"scopedPages",async function* (opts:{past?:boolean;projectBackfill?:string[]}){
    calls.push(opts); yield [];
  });
  await service.syncTickets(null,false,false);
  assert.deepEqual(calls.map(c=>[!!c.past,c.projectBackfill]),[[false,[client]],[true,[client]]]);
  assert.deepEqual(saved[0].metadata.additionalProjects,[client]);
});

test("Opened By recupera o histórico da SIAGRI com filtro por autor e preserva a origem",async t=>{
  const author="Ana D'Ávila";
  const {saved}=setup(t,true,true,true,[{id:42,role:"ANALISTA",permissions:["implementation-consultant"],name:author}]);
  const service=new MovideskService();
  const seen:number[]=[];
  t.mock.method(service as any,"token",()=>"fixture");
  t.mock.method(service as any,"getWithRetry",async(url:string,config:any)=>{
    const filter=config.params.$filter;
    if(!filter.includes("createdBy/businessName"))return {data:[]};
    assert.match(filter,/SIAGRI SISTEMAS/);
    assert.doesNotMatch(filter,/\btype\s+eq\s+\d/i);
    assert.match(config.params.$select, /\btype\b/);
    assert.ok(filter.includes("Ana D''Ávila"));
    assert.match(filter,/createdDate ge 2026-01-01/);
    const id=url.endsWith("/past")?12:10;
    const row={id,type:2,subject:"Dúvida fiscal",createdBy:{businessName:author},
      clients:[{organization:{businessName:"SIAGRI SISTEMAS"}}],lastUpdate:"2026-08-02T12:00:00.000Z"};
    return {data:[row,{...row,id:id+1,createdBy:{businessName:"Outro"}}]};
  });
  t.mock.method(MovideskJsonImportService.prototype,"execute",async(buffer:Buffer)=>{
    const rows=JSON.parse(buffer.toString());
    for(const r of rows){
      assert.equal(r.clients[0].organization.businessName,"SIAGRI SISTEMAS");
      seen.push(r.id);
    }
    return {totalRows:rows.length,created:rows.length,updated:0,ignored:0,errors:0};
  });
  await service.syncTickets(null,false,false);
  assert.deepEqual(seen,[10,12]);
  assert.deepEqual(saved[0].metadata.openers,[author]);
});

test("Opened By por e-mail recupera nomes divergentes na matriz sem registrar e-mail na auditoria",async t=>{
  const email="teste.implantacao@example.test";
  const {saved}=setup(t,true,true,true,[{id:52,role:"ANALISTA",permissions:["implementation-consultant"],name:"Maria Prado",email}]);
  const service=new MovideskService();
  const seen:number[]=[];
  t.mock.method(service as any,"token",()=>"fixture");
  t.mock.method(service as any,"getWithRetry",async(url:string,config:any)=>{
    const filter=config.params.$filter;
    if(!filter.includes("createdBy/email eq"))return {data:[]};
    assert.doesNotMatch(filter,/\btype\s+eq\s+\d/i);
    assert.ok(filter.includes(email));
    assert.ok(filter.includes("SIAGRI SISTEMAS"));
    assert.match(filter,/createdDate ge 2026-01-01/);
    const id=url.endsWith("/past")?50:40;
    const row={id,type:2,subject:"CAMP",createdBy:{businessName:"MARIA SOUZA PRADO",email},
      clients:[{organization:{businessName:"SIAGRI SISTEMAS"}}],lastUpdate:"2026-02-02T12:00:00.000Z"};
    return {data:[row,{...row,id:id+1,createdBy:{businessName:"Maria"}},{...row,id:id+2,type:1}]};
  });
  t.mock.method(MovideskJsonImportService.prototype,"execute",async(buffer:Buffer)=>{
    const rows=JSON.parse(buffer.toString());
    seen.push(...rows.map((r:{id:number})=>r.id));
    return {totalRows:rows.length,created:rows.length,updated:0,ignored:0,errors:0};
  });
  await service.syncTickets(null,false,false);
  assert.deepEqual(seen,[40,50]);
  assert.ok(!JSON.stringify(saved).includes(email));
  assert.ok(saved[0].metadata.authorRevision);
});

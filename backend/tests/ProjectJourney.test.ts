import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import JSZip from "jszip";
import { milestones, type Journey } from "../src/domain/ProjectJourney";
import { initialPortfolio, editPortfolio, visiblePortfolio, phaseAt, type Portfolio } from "../src/domain/Implementation";
import { saveProject } from "../src/services/ImplementationService";
import { documentLimit, documentMime, requireDocumentAccess, addDocument, readDocument } from "../src/services/ImplementationDocuments";
import { prisma } from "../src/database/prisma";

const now=new Date("2026-12-23T15:00:00Z");
const lead={userId:12,role:"COORDENADOR",permissions:["implementation-lead"]};
const consultant={userId:8,role:"ANALISTA",permissions:["implementation-consultant"]};
const journey=():Journey=>({
  name:"Projeto", contract:"AA-01", sponsor:"Patrocinador", contact:"Maria", phone:"", email:"maria@example.org",
  scope:"Escopo", modules:"Compras", dependencies:"",history:[],
  steps:milestones.map(phase=>({phase,owner:"",due:"",done:"",status:"Pendente",acceptance:"",notes:""})),
});
function save(details:Journey, previous=initialPortfolio(), admin=false) {
  const next=structuredClone(previous);
  next.projects[0]!.journey=details;
  return editPortfolio(previous,next,admin,[8,12],now,[8],12);
}
function mock(t:TestContext, model:object, key:string, fn: (...args:any[])=>unknown) {
  const original=Reflect.get(model,key);
  Reflect.set(model,key,fn);
  t.after(()=>{Reflect.set(model,key,original);});
}
test("carteira antiga conserva etapas, rejeita histórico forjado e protege dados de cadastro",()=>{
  const config=initialPortfolio();
  config.projects[0]!.consultants=[8];
  const details=journey();
  details.history=[{by:99,at:"ontem",changes:["Falso"]}];
  const updated=save(details,config);
  const project=updated.projects[0]!;
  assert.equal(project.journey?.history.length,1);
  assert.equal(project.journey?.history[0]?.by,12);
  assert.equal(visiblePortfolio(updated,consultant).projects[0]?.journey,undefined);
  assert.equal(visiblePortfolio(updated,lead).projects[0]?.journey?.contract,"AA-01");
  const legacy=structuredClone(updated);
  delete legacy.projects[0]!.journey;
  assert.deepEqual(editPortfolio(updated,legacy,true,[8,12],now).projects[0]?.journey,project.journey);
  assert.throws(()=>editPortfolio(updated,config,true,[8,12],now),/carteira mudou/);
});
test("fase única, conclusão real e aceite nas passagens de responsabilidade",()=>{
  const details=journey();
  const handoff=details.steps[1]!;
  handoff.status="Concluída";
  assert.throws(()=>save(details),/data de conclusão/);
  handoff.done="2026-12-24";
  assert.throws(()=>save(details),/futura/);
  handoff.done="2026-12-21";
  assert.throws(()=>save(details),/aceite/);
  handoff.acceptance="Ana";
  const first=save(details);
  handoff.notes="Reunião";
  assert.equal(save(details,first).projects[0]?.journey?.history.length,2);
  details.steps[2]!.phase="Handoff";
  assert.throws(()=>save(details),/duplicada/);
});
test("go-live respeita o cadastro e a data de corte em Brasília, não a previsão ou os campos enviados por um consultor",()=>{
  const p=initialPortfolio();
  p.projects[0]!.forecast="2026-12-20";
  const details=journey();
  details.steps[8]!.done="2026-12-20";
  details.steps[8]!.status="Concluída";
  const first=save(details,p);
  assert.equal(first.projects[0]?.journey?.steps[8]?.done,"");
  assert.equal(first.projects[0]?.journey?.steps[8]?.due,"2026-12-20");
  const after=details.steps[9]!;
  after.status="Concluída";after.done="2026-12-21";
  assert.throws(()=>save(details,p),/entrada efetiva/);
  p.projects[0]!.live="2026-12-21";
  const project=save(details,p,true).projects[0]!;
  assert.equal(phaseAt(project,new Date("2026-12-21T02:59:59Z")),"implementation");
  assert.equal(phaseAt(project,new Date("2026-12-21T03:00:00Z")),"production");
  const input=structuredClone(p);input.projects[0]!.stage="Encerrado";
  assert.throws(()=>editPortfolio(p,input,true,[],now),/transição/);
});
test("edição unitária impede duplicidade, edição sem acesso e perda de alterações simultâneas",async t=>{
  const config=initialPortfolio();
  mock(t,prisma.systemSetting,"findUnique",async()=>({value:JSON.stringify(config)}));
  mock(t,prisma.user,"findMany",async()=>[]);
  mock(t,prisma.systemSetting,"updateMany",async()=>({count:0}));
  const input={revision:config.revision,create:true,project:config.projects[0]!};
  await assert.rejects(saveProject(consultant,input),/leitura/);
  await assert.rejects(saveProject(lead,input),/já existe/);
  await assert.rejects(saveProject(lead,{...input,create:false}),/simultânea/);
});
test("a liderança pode criar projeto sem tickets e assume o vínculo inicial",async t=>{
  const config=initialPortfolio();
  mock(t,prisma.systemSetting,"findUnique",async()=>({value:JSON.stringify(config)}));
  mock(t,prisma.user,"findMany",async()=>[]);
  mock(t,prisma.systemSetting,"updateMany",async()=>({count:1}));
  const created=await saveProject(lead,{revision:config.revision,create:true,project:{...config.projects[0]!,client:"NOVA ORGANIZAÇÃO",journey:journey()}});
  assert.equal(created.project.lead,lead.userId);
  assert.equal(created.project.journey?.steps.length,11);
  assert.notEqual(created.revision,config.revision);
});
test("documentos exigem administração ou liderança, inclusive quando o perfil tem vínculos mistos",()=>{
  assert.doesNotThrow(()=>requireDocumentAccess(lead));
  assert.doesNotThrow(()=>requireDocumentAccess({...lead,role:"ADMIN",permissions:null}));
  for(const user of [consultant,undefined,{...lead,permissions:null},{...lead,permissions:["implementation-lead","implementation-consultant"]}])
    assert.throws(()=>requireDocumentAccess(user),/restritos/);
});
test("validação de PDF, limite e identificação do formato Office sem confiar apenas no nome",async()=>{
  const pdf=Buffer.from("%PDF-1.7 exemplo %%EOF");
  assert.equal(await documentMime("teste.pdf",pdf),"application/pdf");
  await assert.rejects(documentMime("teste.pdf",Buffer.from("texto")),/incompatível/);
  await assert.rejects(documentMime("teste.docx",pdf),/incompatível/);
  await assert.rejects(documentMime("teste.pdf",Buffer.alloc(documentLimit+1)),/10 MB/);
  const zip=new JSZip().file("[Content_Types].xml","xml").file("word/document.xml","data");
  assert.match(await documentMime("teste.docx",await zip.generateAsync({type:"nodebuffer"})),/wordprocessing/);
  zip.file("word/vbaProject.bin","macro");
  await assert.rejects(documentMime("teste.docx",await zip.generateAsync({type:"nodebuffer"})),/incompatível/);
});
test("documentos mantêm versões e só podem ser obtidos no projeto correto",async t=>{
  const config:Portfolio=initialPortfolio();
  const client=config.projects[0]!.client;
  mock(t,prisma.systemSetting,"findUnique",async()=>({value:JSON.stringify(config)}));
  const rows:any[]=[];
  const findFirst=async ({where}:any)=>rows.find(d=>Object.keys(where).every(k=>d[k]===where[k]));
  mock(t,prisma.implementationDocument,"findFirst",findFirst);
  mock(t,prisma, "$transaction",async cb=>cb(prisma));
  mock(t,prisma.implementationDocument,"create",async ({data})=>{const doc={...data,id:String(rows.length+1)};rows.unshift(doc);return doc;});
  mock(t,prisma.auditLog,"create",async()=>({}));
  const file={originalname:"arquivo.pdf",buffer:Buffer.from("%PDF-1.4 exemplo %%EOF")} as Express.Multer.File;
  for(const version of [1,2]) assert.equal((await addDocument(lead,client,{phase:"Contrato",title:"Assinatura"},file)).version,version);
  assert.equal(rows.length,2);
  await assert.rejects(readDocument(lead,config.projects[1]!.client,"1"),/indisponível/);
  await assert.rejects(readDocument(consultant,client,"1"),/restritos/);
  assert.equal((await readDocument(lead,client,"1")).filename,"arquivo.pdf");
});

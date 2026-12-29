import { dateOf, dueState, executive, rescheduled } from "./operations.ts";
import { latest, taskStage, type Report, type View } from "./monitoring.ts";
import { scopeOf, taskSla, type Entry, months, slaLabel, formatDate, short, type Data, type Filter } from "./portfolio.ts";

type Cell = string | number | null;
export type Sheet = { name:string; headers:string[]; rows: Cell[][] };
export function meetingSheets(data: Data, filter: Filter, view: View, report: Report): Sheet[] {
  const taskRows = view.tasks.map(t => [short(t.client),t.id,t.type,t.state,taskStage(t,report.selected),t.owner,t.version,scopeOf(t),t.linked.join(", ")]);
  const schedule = report.projects.flatMap(({p}) => (p.journey?.steps ?? []).map(s => [
    short(p.client), s.phase, s.owner || "A definir", formatDate(s.due), formatDate(s.done), s.status,
    !s.done && s.due && s.due < data.today ? "Em atraso" : "",
  ]));
  return [
    { name:"Resumo", headers:["Carteira","Visão","Período","Aberturas","Soluções","Saldo","Em aberto","Críticos","Vencidos"],
      rows:[[filter.phase==="implementation" ? "Implantação":"Produção",filter.scope,formatDate(filter.from)+" a "+formatDate(filter.to),view.opened.length,view.solved.length,
        view.opened.length-view.solved.length,view.backlog.length,view.backlog.filter(t=>t.critical).length,view.backlog.filter(t=>t.overdue).length]] },
    ...(data.signals ? [
      {name:"Diretoria",headers:["Síntese da carteira"],rows:executive(data,filter,view,report).map(line=>[line])},
      {name:"Mensal",headers:["Mês","Aberturas","Soluções","Saldo"],rows:months(filter.from,filter.to,view.opened,view.solved).map(m=>[m.month,m.opened,m.solved,m.opened-m.solved])},
      {name:"Desenvolvimento",headers:["Projeto","Tarefa","Responsável","Situação","SLA","Escopo de entrega","Promessa","Combinado","Próxima cobrança","Reprogramações"],
        rows:view.tasks.map(t=>[short(t.client),t.id,t.owner,dueState(t,data.today,data.asOf).label,scopeOf(t)?null:dateOf(taskSla(t)),scopeOf(t),formatDate(t.signal?.promise),
          formatDate(t.signal?.agreed),formatDate(t.signal?.lastContact?.next),rescheduled(t.signal)])},
    ]:[]),
    { name:"Comparativo",headers:["Janela até "+formatDate(filter.to),"Aberturas","Soluções","Saldo"],rows:report.weekly.map(w=>[formatDate(w.from)+" a "+formatDate(w.to),w.opened,w.solved,w.balance]) },
    { name:"Projetos",headers:["Projeto","Situação","Virada","Abertos","Bloqueios","Riscos","Impedimento","Próximos passos"],
      rows:report.projects.map(r=>[short(r.p.client),r.level,formatDate(r.p.live||r.p.forecast),r.rows.length,r.blocked,r.reasons.join(", "),r.p.blocker,r.p.notes]) },
    ...(schedule.length ? [{ name:"Cronograma", headers:["Projeto","Fase","Responsável","Previsão","Conclusão","Situação","Prazo"], rows:schedule }] : []),
    { name:"Compromissos",headers:["Projeto","Ação ou evidência","Responsável","Prazo","Situação","Ticket","Tarefa","Versão"],
      rows:report.selected.map(e=>[short(e.client),latest(e).title,latest(e).owner,formatDate(latest(e).due),latest(e).status,e.ticket,e.task,e.version]) },
    { name:"Entregas",headers:["Projeto","Tarefa","Tipo","Azure","Etapa","Responsável","Versão","Escopo de entrega","Tickets"],rows:taskRows },
    { name:"Atendimentos",headers:["Projeto","Ticket","Categoria","Assunto","Responsável","Status","Abertura","Solução","SLA","Critério"],
      rows:[...new Set([...view.tickets,...view.solved])].map(t=>[short(t.client),t.id,t.category,t.subject,t.owner,t.status,formatDate(t.created),formatDate(t.completed),slaLabel(t),t.slaReason ?? ""]) },
    { name:"Fontes",headers:["Consulta","Movidesk","Azure","Participante"],rows:[[data.asOf,data.monitoring?.movidesk??"Sem registro",data.monitoring?.azure??"Sem registro",data.users.find(u=>u.id===filter.person)?.name || "Todos"]] },
  ];
}

export function selectionSheet(items: Entry[]): Sheet {
  const includeScope=items.some(item=>"subject" in item ? item.taskLinks.some(scopeOf) : scopeOf(item));
  return {
    name:"Central de Implantação",
    headers:["Registro","Número","Projeto","Título","Responsável","Status","Categoria ou tipo","Abertura","Solução ou conclusão","SLA","Vínculos","Versão",...(includeScope?["Escopo de entrega"]:[])],
    rows:items.map(item=>{
      const ticket = "subject" in item;
      return [ticket?"Ticket":"Tarefa",item.id,item.client,ticket?item.subject:item.title,item.owner,
        ticket?item.status:item.state,ticket?item.category:item.type,formatDate(item.created),formatDate(item.completed),
        ticket?slaLabel(item):taskSla(item)?dateOf(taskSla(item)):null,(ticket?item.taskLinks.map(l=>l.id):item.linked).join(", "),
        ticket?[...new Set(item.taskLinks.map(l=>l.version).filter(Boolean))].join(", "):item.version,
        ...(includeScope?[ticket?item.taskLinks.filter(scopeOf).map(l=>"#"+l.id+" · "+scopeOf(l)).join(", "):scopeOf(item)]:[])];
    }),
  };
}

const xml = (c: Cell) => String(c ?? "").replace(/[^\x20-\uD7FF\uE000-\uFFFD\t\n\r\u{10000}-\u{10FFFF}]/gu,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export function workbook(sheets: Sheet[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#11504B" ss:Pattern="Solid"/></Style>
<Style ss:ID="Text"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style></Styles>${sheets.map(s=>
  `<Worksheet ss:Name="${xml(s.name)}"><Table>${s.headers.map(h=>`<Column ss:Width="${h.length>14?215:130}"/>`).join("")}${[s.headers,...s.rows].map((row,i)=>
    `<Row>${row.map(c=>`<Cell ss:StyleID="${i?"Text":"Header"}"><Data ss:Type="${typeof c==="number"?"Number":"String"}">${xml(c)}</Data></Cell>`).join("")}</Row>`).join("")}</Table></Worksheet>`).join("")}</Workbook>`;
}

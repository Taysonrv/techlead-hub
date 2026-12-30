import {lacksSla, scopeOf, taskSla, formatDate, short, type Data, type Task, type Ticket, type Entry, type Project, type Filter, type Member, type Signal} from "./portfolio.ts";
import {dayDiff, latest, pending, type View, type Report} from "./monitoring.ts";

const localDay = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"});
export const dayOf=(at?:string|null)=>!at?"":at.length===10?at:localDay.format(new Date(at));
export const dateOf=(at?:string|null)=>formatDate(dayOf(at));
export const readinessLabels:Record<string,string>={
  migration:"Migração validada",balance:"Saldos conferidos",integration:"Integrações testadas",
  settings:"Parametrizações concluídas",training:"Treinamento realizado",issues:"Pendências críticas tratadas",
  version:"Versão disponibilizada",approval:"Aprovação do cliente",handover:"Suporte comunicado",
};
export const readinessPercent=(checked:string[])=>Math.round(Object.keys(readinessLabels).filter(key=>checked.includes(key)).length*100/Object.keys(readinessLabels).length);
export const rescheduled=(s?:Signal)=>s?.history.filter(h=>h.before && h.after && h.before!==h.after).length??0;
export function dueState(task:Task,today:string,asOf:string) {
  const s=task.signal;
  const limit=taskSla(task), scope=scopeOf(task);
  const sla=dayOf(limit), next=s?.lastContact?.next;
  const dates=[sla,s?.promise,s?.agreed,next].filter((d):d is string=>!!d);
  const expired=!!(task.active && limit && Date.parse(limit)<Date.parse(asOf));
  const latePromise=!!(task.active && s?.promise && s.promise<today);
  const lateAgreed=!!(task.active && s?.agreed && s.agreed<today);
  const due=!!(task.active && next && next<=today);
  const waiting=!!(task.active && s?.lastContact?.kind==="request");
  const overdue=expired||latePromise||lateAgreed;
  const todayDue=task.active && dates.includes(today);
  const soon=task.active && dates.some(d=>d>today && dayDiff(d,today)<=3);
  return {expired,latePromise,lateAgreed,due,waiting,overdue,todayDue,soon,
    label:!task.active?"Encerrada":task.blocked?"Bloqueada":overdue?"Em atraso":due?"Cobrar":todayDue?"Hoje":waiting?"Sem retorno":soon?"Próxima":scope?(scope==="Sem escopo definido"?"Sem escopo":"Por escopo"):dates.length?"No prazo":"Sem prazo"};
}

export function teamsText(tasks:Task[]) {
  const lines=tasks.map(t=>{
    const s=t.signal;
    return ["#"+t.id+" · "+t.client+" · "+t.title,t.owner,scopeOf(t) ? "Previsão · "+scopeOf(t) : s?.sla&&"SLA "+dateOf(s.sla),
      s?.promise&&"Promessa "+formatDate(s.promise),s?.agreed&&"Combinado "+formatDate(s.agreed),
      s?.lastContact?.impact&&"Impacto · "+s.lastContact.impact].filter(Boolean).join(" | ");
  });
  return ["Olá, equipe de Desenvolvimento!","Podem atualizar o andamento, os impedimentos e a previsão de entrega das demandas abaixo?",...lines,"Obrigado pelo apoio!"].join("\n");
}

// A leitura de uma seleção não deve ocultar mudanças em outra carteira ou intervalo.
export function agendaReadKey(user:number, f:Filter) {
  return "hub:implantacao:leitura:"+JSON.stringify([user,f.phase,f.scope,f.client,f.person,f.creator??0,f.from,f.to,!!f.includePrevious]);
}

export function dailyWork(view:View,today:string,asOf:string,after:string) {
  const tasks=view.tasks.filter(t=>t.active).map(task=>({task,...dueState(task,today,asOf)}));
  const changed=(r:Entry)=>("subject" in r ? [r.lastMovement] : [r.signal?.changed,r.signal?.edited,r.signal?.lastContact?.at])
    .some(at=>at && Date.parse(at)>Date.parse(after) && Date.parse(at)<=Date.parse(asOf));
  const updates:Entry[]=[...view.tickets,...view.tasks].filter(changed);
  const urgent=tasks.filter(t=>t.due||t.overdue||t.todayDue||t.task.blocked)
    .sort((a,b)=>Number(b.task.blocked)-Number(a.task.blocked)||Number(b.overdue)-Number(a.overdue)||a.task.id-b.task.id);
  // O prazo do atendimento e o SLA da tarefa são independentes, mesmo quando vinculados.
  const tickets=view.backlog.filter(t=>t.open).map(ticket=>{
    const date=ticket.paused ? "" : dayOf(ticket.due);
    return {ticket,expired:!ticket.paused && ticket.overdue,todayDue:date===today,
      soon:date>today && dayDiff(date,today)<=3};
  });
  const risks=tickets.filter(t=>t.expired||t.todayDue||t.ticket.critical).map(t=>t.ticket);
  const byDeadline=(key:"expired"|"todayDue"|"soon")=>({
    tickets:tickets.filter(t=>t[key]).map(t=>t.ticket),
    tasks:tasks.filter(t=>t[key]).map(t=>t.task),
  });
  const deadlines={expired:byDeadline("expired"),today:byDeadline("todayDue"),soon:byDeadline("soon")};
  const blocked=tasks.filter(t=>t.task.blocked).map(t=>t.task);
  const critical=tickets.filter(t=>t.ticket.critical).map(t=>t.ticket);
  const missingSla=view.tasks.filter(lacksSla);
  const evolutions=view.tasks.filter(t=>t.active && scopeOf(t));
  const commitments=[
    {title:"Promessas vencidas",items:tasks.filter(t=>t.latePromise).map(t=>t.task),registered:tasks.some(t=>t.task.signal?.promise)},
    {title:"Prazos combinados",items:tasks.filter(t=>t.task.signal?.agreed).map(t=>t.task),registered:tasks.some(t=>t.task.signal?.agreed)},
    {title:"Sem retorno",items:tasks.filter(t=>t.waiting).map(t=>t.task),registered:tasks.some(t=>t.task.signal?.lastRequest||t.waiting)},
    {title:"Cobrar até hoje",items:tasks.filter(t=>t.due).map(t=>t.task),registered:tasks.some(t=>t.task.signal?.lastContact?.next)},
  ];
  return {tasks,updates,urgent,risks,deadlines,blocked,critical,missingSla,evolutions,commitments};
}

export function workload(person:Member,report:Report,view:View,today:string) {
  const projects=report.projects.filter(({p})=>!p.pending && !p.live && (!p.start||p.start<=today) &&
    (p.consultants.includes(person.id)||person.rosterProjects?.includes(p.client)));
  const tickets=view.tickets.filter(t=>t.participants.includes(person.id)||t.creators?.includes(person.id));
  const linked=new Map(tickets.map(t=>[t.id,t.client]));
  const active=view.tasks.filter(t=>t.active && t.linked.some(id=>linked.get(id)===t.client));
  const near=projects.filter(r=>r.days!==null && r.days>=0 && r.days<=report.rules.warningDays);
  const critical=tickets.filter(t=>t.open && t.critical);
  const points=projects.length+near.length+projects.filter(r=>r.level==="Crítico").length+
    active.length+critical.length;
  return {projects,tickets,active,near,critical,points};
}

type EventRow={at:string;label:string;record?:Entry};
export function timeline(p:Project,tickets:Ticket[],tasks:Task[],report:Report):EventRow[] {
  const events:EventRow[]=[];
  function add(at:string|null|undefined,label:string,record?:Entry){if(at)events.push({at,label,record});}
  add(p.start,"Início do projeto");add(p.live,"Entrada em produção");
  for(const h of p.journey?.history??[])add(h.at,h.changes.join(" · "));
  for(const s of p.journey?.steps??[])if(s.phase!=="Go-live")add(s.done,s.phase+" concluída");
  for(const e of report.selected.filter(e=>e.client===p.client))for(const c of e.changes)add(c.at,c.status+" · "+c.title);
  for(const t of tickets) {
    add(t.created,"Ticket #"+t.id+" · "+t.subject,t);
    add(t.completed,"Solução do ticket #"+t.id,t);
    if(dayOf(t.lastMovement)!==t.created && dayOf(t.lastMovement)!==t.completed)add(t.lastMovement,"Ticket #"+t.id+" · "+t.status,t);
  }
  for(const t of tasks) {
    add(t.created,"Tarefa #"+t.id+" · "+t.title,t);
    add(t.signal?.changed||t.completed,"Tarefa #"+t.id+" · "+t.state,t);
    for(const h of t.signal?.history??[])add(h.at,"#"+t.id+" · Promessa "+(h.after?formatDate(h.after):"retirada"),t);
    const c=t.signal?.lastContact;
    if(c)add(c.at,"#"+t.id+(c.kind==="reply"?" · Retorno":" · Cobrança"),t);
  }
  return events.sort((a,b)=>dayOf(b.at).localeCompare(dayOf(a.at))||Date.parse(b.at)-Date.parse(a.at));
}

export function executive(data:Data,filter:Filter,view:View,report:Report) {
  const inside=(d:string|null)=>!!d && d>=filter.from && d<=filter.to;
  const measured=view.tasks.filter(t=>!t.active && !/cancel|remov/i.test(t.state) && inside(t.completed) && t.signal?.promise);
  const ended=report.projects.filter(({p})=>p.stage==="Encerrado" && p.journey?.steps.some(s=>s.phase==="Transição ao suporte" && inside(s.done)));
  const met=measured.filter(t=>t.completed!<=t.signal!.promise!).length;
  const tasks=view.tasks.filter(t=>t.active);
  const late=tasks.filter(t=>dueState(t,data.today,data.asOf).latePromise).length;
  const risks=report.projects.filter(r=>["Crítico","Atenção"].includes(r.level));
  const upcoming=report.projects.filter(r=>!r.p.live && !r.p.pending && r.p.forecast>=data.today)
    .sort((a,b)=>a.p.forecast.localeCompare(b.p.forecast)).slice(0,5);
  const actions=report.selected.filter(pending).sort((a,b)=>latest(a).due.localeCompare(latest(b).due));
  return [
    "SIMER · "+(filter.phase==="production"?"Produção":"Implantação")+" · "+formatDate(filter.from)+" a "+formatDate(filter.to)+" · "+(filter.client||filter.scope),
    "Aberturas no período · "+view.opened.length+"   |   Soluções · "+view.solved.length+"   |   Em aberto no recorte · "+view.backlog.length,
    filter.phase==="implementation" ? "Projetos iniciados · "+report.projects.filter(r=>inside(r.p.start)).length+"   |   Entradas em produção · "+report.projects.filter(r=>inside(r.p.live)).length+"   |   Encerramentos com transição registrada · "+ended.length:"",
    "Projetos em atenção ou críticos · "+risks.length+(risks.length?"   |   ":"")+risks.slice(0,4).map(r=>short(r.p.client)+" ("+r.reasons.join(", ")+")").join(" · "),
    "Tarefas bloqueadas · "+tasks.filter(t=>t.blocked).length+"   |   Promessas vencidas · "+late+"   |   Cobranças sem retorno · "+tasks.filter(t=>t.signal?.lastContact?.kind==="request").length,
    measured.length?"Entregas até a última promessa registrada · "+met+" de "+measured.length+" ("+Math.round(100*met/measured.length)+"%).":"Sem entregas concluídas com promessa para medir.",
    upcoming.length?"Próximas viradas · "+upcoming.map(r=>short(r.p.client)+" em "+formatDate(r.p.forecast)).join(", "):"",
    ...actions.slice(0,3).map(e=>short(e.client)+" · "+latest(e).title+" · "+latest(e).owner+" até "+formatDate(latest(e).due)),
  ].filter(Boolean);
}

import type { Prisma } from "@prisma/client";
import { balanceResults, searchCandidates } from "../services/HubSearch";
import { deliveryScope } from "../domain/AzureDelivery";
import { findProblems, problemResult } from "../services/KnownProblemSearch";
import { scoped } from "../domain/Implementation";
import { deliveryCalendar } from "../services/ImplementationTracking";
import { implementationSearch } from "../services/ImplementationLookup";
import { portfolioNames, PRODUCTION_CLIENTS } from "../domain/OperationalScope";
import { canBrowseImplementation } from "../domain/Implementation";
import { filterKnownProblemsToScope } from "../services/KnownProblemScopeService";
import { scopedTicketWhere, scopedAzureWhere } from "../domain/OperationalScope";
import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { hasRoutinePermission } from "../middlewares/routinePermissionMiddleware";
import { prisma } from "../database/prisma";
import { azureOperationalScope, ticketOperationalScope } from "../domain/OperationalScope";
import { SimerMapService } from "../services/SimerMapService";
import { SystemRuleService } from "../services/SystemRuleService";
import { investigationIntelligenceService } from "../services/InvestigationIntelligenceService";
import { hasInvestigationValue, investigationService } from "../domain/TicketInvestigation";
import { calendarMeetingService } from "../services/CalendarMeetingService";


const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

type NavigationItem = { id: string; type: "Tela" | "Rotina" | "Card"; title: string; subtitle: string; path: string; keywords: string[] };
const navigationItems: NavigationItem[] = [
  { id:"screen-problems",type:"Tela",title:"Problemas Conhecidos",subtitle:"Sintomas, paliativos e soluções",path:"/problemas-conhecidos",keywords:["problemas conhecidos","paliativos","soluções"] },
  { id: "screen-dashboard", type: "Tela", title: "Dashboard", subtitle: "Visão executiva da operação", path: "/", keywords: ["dashboard","indicadores","executivo","saude da operacao"] },
  { id: "screen-my-operation", type: "Tela", title: "Minha Operação", subtitle: "Fila operacional, tickets e tarefas em execução", path: "/minha-operacao", keywords: ["minha operacao","kanban","fila","trabalho"] },
  { id: "screen-tickets", type: "Tela", title: "Tickets", subtitle: "Consulta e investigação de atendimentos Movidesk", path: "/tickets", keywords: ["tickets","atendimentos","movidesk"] },
  { id: "screen-attention", type: "Tela", title: "Pontos de Atenção", subtitle: "Riscos e criticidades da operação", path: "/atencao", keywords: ["atencao","riscos","criticos","sla"] },
  { id: "screen-quality", type: "Tela", title: "Pendências", subtitle: "Qualidade, vínculos e divergências entre fontes", path: "/qualidade-dados", keywords: ["pendencias","qualidade dos dados","governanca","inconsistencias"] },
  { id: "screen-performance", type: "Tela", title: "Desempenho", subtitle: "Produtividade e SLA", path: "/desempenho", keywords: ["desempenho","performance","produtividade","sla"] },
  { id: "screen-services", type: "Tela", title: "Serviços SIMER", subtitle: "Classificação e demanda por serviços", path: "/servicos", keywords: ["servicos","simer","classificacao","modulos"] },
  { id: "screen-implementation", type: "Tela", title: "Central de Implantação", subtitle: "Carteira de projetos SIMER e escala de go-live", path: "/implantacao", keywords: ["implantacao", "go live", "virada", "consultores"] },
  { id: "screen-coordination", type: "Tela", title: "Central da Coordenação", subtitle: "Cockpit operacional da coordenação", path: "/coordenacao", keywords: ["coordenacao","cockpit","gestao"] },
  { id: "screen-leadership", type: "Tela", title: "Central de Liderança Técnica", subtitle: "Recorrências, gaps, auditoria e desenvolvimento", path: "/lideranca-tecnica", keywords: ["lideranca tecnica","recorrencias","gaps","auditoria"] },
  { id: "screen-versions", type: "Tela", title: "Versões", subtitle: "Entregas e cobertura por versão", path: "/versoes", keywords: ["versoes","release","lte","lts","rc"] },
  { id: "screen-analysts", type: "Tela", title: "Analistas", subtitle: "Análise da equipe", path: "/analistas", keywords: ["analistas","equipe","responsaveis"] },
  { id: "screen-clients", type: "Tela", title: "Clientes", subtitle: "Análise por cliente", path: "/clientes", keywords: ["clientes","cooperativas","carteira"] },
  { id: "card-service-quality", type: "Card", title: "Qualidade da classificação por Serviço", subtitle: "Central da Coordenação · classificação dos atendimentos", path: "/coordenacao", keywords: ["qualidade da classificacao por servico","classificacao por servico","servicos classificados","servico generico"] },
  { id: "card-operational-load", type: "Card", title: "Distribuição da carga operacional", subtitle: "Central da Coordenação · carga por analista", path: "/coordenacao", keywords: ["distribuicao da carga operacional","carga operacional","carga por analista","capacidade"] },
  { id: "card-priorities", type: "Card", title: "Prioridades de atuação", subtitle: "Central da Coordenação · sinais que exigem atuação", path: "/coordenacao", keywords: ["prioridades de atuacao","prioridades","acao imediata"] },
  { id: "routine-corrections", type: "Rotina", title: "Correções", subtitle: "Bugs e correções no Azure DevOps", path: "/correcoes", keywords: ["correcoes","bugs","azure"] },
  { id: "routine-evolutions", type: "Rotina", title: "Evoluções", subtitle: "Melhorias e evoluções funcionais", path: "/evolucoes", keywords: ["evolucoes","melhorias","produto"] },
  { id: "routine-support", type: "Rotina", title: "Apoios", subtitle: "APOIOs vinculados à sustentação", path: "/apoios", keywords: ["apoios","apoio","azure"] },
  { id: "routine-knowledge", type: "Rotina", title: "Base de Conhecimento", subtitle: "Wiki, procedimentos e conhecimento operacional", path: "/conhecimento", keywords: ["conhecimento","wiki","procedimentos","regra do sistema"] },
  { id: "routine-sync", type: "Rotina", title: "Dados e Sincronizações", subtitle: "Sincronizações e cargas de dados", path: "/importar", keywords: ["dados","sincronizacoes","importar","azure","movidesk"] },
  { id: "screen-investigation", type: "Tela", title: "Central de Investigação", subtitle: "Correlação de tickets, Azure, versões, regras e conhecimento", path: "/investigacao", keywords: ["investigacao","diagnostico","correlacao","casos semelhantes","anomalias","regra evidencia"] },
  { id: "screen-intelligence", type: "Tela", title: "Central de Inteligência", subtitle: "Recorrências, anomalias, clusters e sinais operacionais", path: "/inteligencia", keywords: ["inteligencia","recorrencia","anomalias","clusters","dna tecnico","problemas conhecidos"] },
];

const workItemPath = (type: string) => {
  const value = type.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (value.includes("apoio")) return "/apoios";
  if (value.includes("evolucao")) return "/evolucoes";
  return "/correcoes";
};

export class GlobalController {
  search = async (req: Request, res: Response) => {
    const authenticatedRequest = req as AuthenticatedRequest;
    const can = (permission: string) => hasRoutinePermission(authenticatedRequest, permission);
    const canReadTickets = can("tickets");
    const canReadCorrections = can("corrections");
    const canReadEvolutions = can("evolutions");
    const canReadSupport = can("support");
    const canReadVersions = can("versions");
    const allowedWorkItemTypes = [
      ...(canReadCorrections ? ["corre", "bug", "defect"] : []),
      ...(canReadEvolutions ? ["evolu"] : []),
      ...(canReadSupport ? ["apoio"] : []),
    ].map((term) => ({ workItemType: { contains: term, mode: "insensitive" as const } }));
    const query = typeof req.query.q === "string" ? req.query.q.trim().replace(/^#(?=\d)/,"").slice(0,120) : "";
    if (query.length < 2) return res.json({ items: [] });
    const numeric = /^\d{1,9}$/.test(query) ? Number(query) : NaN;
    const normalizedQuery = normalizeSearch(query);
    const client = typeof req.query.client === "string" ? req.query.client.trim() : "";
    const clientScope = req.query.clientScope === "predominant" || req.query.clientScope === "others" ? req.query.clientScope : "all";
    const clientFilter = client && clientScope !== "all" ? (clientScope === "predominant" ? { client: { equals: client, mode: "insensitive" as const } } : { NOT: { client: { equals: client, mode: "insensitive" as const } } }) : {};
    const navigation = navigationItems.filter((item) => {
      const path = item.path.split("?")[0] ?? "";
      const allowed = path === "/" ? can("dashboard")
        : path==="/problemas-conhecidos" ? can("known-problems")
        : path.includes("tickets") ? can("tickets")
        : path.includes("minha-operacao") ? can("my-operation")
        : path.includes("atencao") ? can("attention")
        : path.includes("qualidade") ? can("data-quality")
        : path.includes("desempenho") ? can("performance")
        : path.includes("servicos") ? can("services")
        : path === "/implantacao" ? !!authenticatedRequest.auth && canBrowseImplementation(authenticatedRequest.auth)
        : path.includes("coordenacao") ? can("coordination")
        : path.includes("lideranca") ? can("technical-leadership")
        : path.includes("versoes") ? can("versions")
        : path.includes("analistas") ? can("analysts")
        : path.includes("clientes") ? can("clients")
        : path.includes("correcoes") ? can("corrections")
        : path.includes("evolucoes") ? can("evolutions")
        : path.includes("apoios") ? can("support")
        : path.includes("conhecimento") ? can("knowledge")
        : path.includes("importar") ? can("imports")
        : path.includes("investigacao") ? can("tickets") || can("corrections")
        : path.includes("inteligencia") ? can("management")
        : false;
      return allowed && normalizeSearch([item.title, item.subtitle, ...item.keywords].join(" ")).includes(normalizedQuery);
    }).slice(0, 10);
    const centralUser = authenticatedRequest.auth && canBrowseImplementation(authenticatedRequest.auth) && clientScope === "all"
      ? authenticatedRequest.auth : null;
    const candidates = await searchCandidates(query, canReadTickets || !!centralUser, !!allowedWorkItemTypes.length || !!centralUser);
    const ticketText = { OR: [
      { id: { in: candidates.tickets } },
      { subject: { contains: query, mode: "insensitive" as const } },
      { category: { contains: query, mode: "insensitive" as const } },
      { service: { contains: query, mode: "insensitive" as const } },
    ] };
    const taskText = { OR: [
      { id: { in: candidates.tasks } },
      { title: { contains: query, mode: "insensitive" as const } },
      { client: { contains: query, mode: "insensitive" as const } },
      { module: { contains: query, mode: "insensitive" as const } },
      { process: { contains: query, mode: "insensitive" as const } },
      ...(Number.isSafeInteger(numeric) ? [{ id: numeric }] : []),
    ] };
    const fetchTickets = (where: Prisma.TicketWhereInput) => prisma.ticket.findMany({
      where: scopedTicketWhere({ AND: [clientFilter, where] }),
      select: { movideskId: true, subject: true, client: true, status: true, createdDate: true, owner: true, taskNumber: true, taskStatus: true, deliveredVersion: true },
      orderBy: { createdDate: "desc" }, take: 8,
    });
    const fetchTasks = (where: Prisma.AzureWorkItemWhereInput) => prisma.azureWorkItem.findMany({
      where: scopedAzureWhere({ AND: [clientFilter, { OR: allowedWorkItemTypes }, where] }),
      select: { id: true, title: true, workItemType: true, state: true, client: true, movideskTicket:true, iterationPath:true },
      orderBy: { azureChangedAt: "desc" }, take: 8,
    });
    const evolution = { workItemType: { contains: "evolu", mode: "insensitive" as const } };
    const [central, tickets, evolutions, otherTasks, versions] = await Promise.all([
      centralUser ? implementationSearch(centralUser, query, true, candidates) : [],
      canReadTickets ? fetchTickets({ OR: [
        ticketText, { client: { contains: query, mode: "insensitive" } },
        ...(Number.isSafeInteger(numeric) ? [{ movideskId: numeric }] : []),
      ] }) : [],
      canReadEvolutions ? fetchTasks({ AND: [taskText, evolution] }) : [],
      canReadCorrections || canReadSupport ? fetchTasks({ AND: [taskText, { NOT: evolution }] }) : [],
      canReadVersions ? prisma.azureWorkItem.findMany({
        where: scopedAzureWhere({ deliveredVersion: { contains: query, mode: "insensitive" } }),
        select: { deliveredVersion: true }, distinct: ["deliveredVersion"], take: 6,
      }) : Promise.resolve([]),
    ]);

    const workItems = [...evolutions, ...otherTasks];
    const problems = can("known-problems") ? await findProblems({
      query, client, clientScope, limit: 8,
      tickets: [...tickets.map(t => t.movideskId), ...workItems.flatMap(t => t.movideskTicket ? [t.movideskTicket] : [])],
      tasks: [...tickets.flatMap(t => t.taskNumber ? [t.taskNumber] : []), ...workItems.map(t => t.id)],
    }).catch(() => { console.warn("[global] Pesquisa de problemas conhecidos indisponível."); return []; }) : [];

    // O assunto do chamado pode ser diferente do título da tarefa ou da publicação.
    const linkedTickets = new Set([...problems.map(p => Number(p.movideskTicket)), ...workItems.map(t => Number(t.movideskTicket))]);
    const linkedWork = new Set([...problems.map(p => Number(p.azureWorkItem)), ...tickets.map(t => Number(t.taskNumber))]);
    const valid = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;
    const missingTickets = [...linkedTickets].filter(id => valid(id) && !tickets.some(t => t.movideskId === id));
    const missingTasks = [...linkedWork].filter(id => valid(id) && !workItems.some(t => t.id === id));
    const [relatedTickets, relatedTasks] = await Promise.all([
      canReadTickets && missingTickets.length ? fetchTickets({ movideskId: { in: missingTickets } }) : [],
      allowedWorkItemTypes.length && missingTasks.length ? fetchTasks({ id: { in: missingTasks } }) : [],
    ]);
    const allTickets = [...tickets, ...relatedTickets];
    workItems.push(...relatedTasks);
    const linkedTaskIds = [...new Set(allTickets.map((item) => item.taskNumber).filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0))];
    const linkedTasks = linkedTaskIds.length && allowedWorkItemTypes.length
      ? await prisma.azureWorkItem.findMany({
          where: scopedAzureWhere({ AND: [azureOperationalScope(), { id: { in: linkedTaskIds } }, { OR: allowedWorkItemTypes }] }),
          select: { id: true, state: true, deliveredVersion: true, workItemType:true, iterationPath:true },
        })
      : [];
    const linkedTaskById = new Map(linkedTasks.map((item) => [item.id, item]));
    const isCompletedTask = (value: string | null | undefined) => ["closed", "done", "completed", "complete", "resolved", "concluido", "concluida", "fechado", "fechada", "finalizado", "finalizada"].includes(normalizeSearch(value ?? "").trim());

    const visibleWorkItems = workItems.filter((item) => {
      const type = item.workItemType.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      if (type.includes("apoio")) return canReadSupport;
      if (type.includes("evolucao")) return canReadEvolutions;
      if (type.includes("correc") || type.includes("bug") || type.includes("defect")) return canReadCorrections;
      return false;
    });

    const comparison = client && canReadTickets ? await Promise.all([
      prisma.ticket.count({ where: scopedTicketWhere({ AND: [{ client: { equals: client, mode: "insensitive" } }, ticketText] }) }),
      prisma.ticket.count({ where: scopedTicketWhere({ AND: [{ NOT: { client: { equals: client, mode: "insensitive" } } }, ticketText] }) }),
      prisma.ticket.findMany({ where: scopedTicketWhere({ AND: [{ NOT: { client: { equals: client, mode: "insensitive" } } }, ticketText] }), select: { client: true }, distinct: ["client"], take: 100 }),
    ]) : null;

    const matches = new Set(central.map(item=>item.id));
    const clients = can("clients") && clientScope==="all" ? PRODUCTION_CLIENTS.filter(name=>
      portfolioNames(name).some(alias=>normalizeSearch(alias).includes(normalizedQuery))).slice(0,5).map(name=>({
        id:"client-"+name,type:"Cliente",title:name,subtitle:"Carteira SIMER · Produção",path:"/clientes?cliente="+encodeURIComponent(name),
      })) : [];
    return res.json({ comparison: comparison ? {
      predominantTickets: comparison[0],
      otherTickets: comparison[1],
      otherClients: comparison[2].filter((item) => Boolean(item.client)).length,
    } : null, items: balanceResults([
      ...clients, ...central,
      ...allTickets.filter(item=>!matches.has("ticket-"+item.movideskId)).map((item) => {
        const linkedTask = item.taskNumber ? linkedTaskById.get(item.taskNumber) : undefined;
        const taskState = linkedTask?.state ?? item.taskStatus;
        const deliveredVersion = isCompletedTask(taskState) ? linkedTask?.deliveredVersion ?? item.deliveredVersion : null;
        return {
          id: `ticket-${item.movideskId}`,
          type: "Ticket",
          title: `#${item.movideskId} · ${item.subject}`,
          subtitle: [missingTickets.includes(item.movideskId) && "Vinculado", item.client, item.status, linkedTask && deliveryScope(linkedTask)].filter(Boolean).join(" · "),
          details: {
            openedAt: item.createdDate,
            owner: item.owner,
            taskNumber: item.taskNumber,
            taskState: item.taskNumber ? taskState : null,
            deliveredVersion,
          },
          path: `/tickets?movidesk=${item.movideskId}`,
        };
      }),
      ...visibleWorkItems.filter(item=>!matches.has("task-"+item.id)).map((item) => ({ id: `task-${item.id}`, type: item.workItemType, title: `#${item.id} · ${item.title}`, subtitle: [missingTasks.includes(item.id) && "Vinculada", item.client, item.state, deliveryScope(item)].filter(Boolean).join(" · "), path: `${workItemPath(item.workItemType)}?task=${item.id}` })),
      ...problems.map(problemResult), ...navigation,
      ...versions.filter((item) => item.deliveredVersion).map((item) => ({ id: `version-${item.deliveredVersion}`, type: "Versão", title: item.deliveredVersion!, subtitle: "Versão entregue em Work Items", path: `/versoes?search=${encodeURIComponent(item.deliveredVersion!)}` })),
    ], query) });
  };

  investigateTopic = async (req: Request, res: Response) => {
    const raw = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 240) : "";
    if (raw.length < 2) return res.status(400).json({ message: "Informe um assunto para investigação." });

    const stopWords=new Set(["com","sem","para","por","uma","uns","das","dos","que","esta","estao","ficou","fica","quando","onde","como","de","da","do","em","no","na","nos","nas","e","ou","a","o"]);
    const normalizedRaw=normalizeSearch(raw).replace(/[^a-z0-9]+/g," ").trim();
    const allWords=normalizedRaw.split(/\s+/).filter(Boolean);
    const concepts=[...new Set(allWords.filter((term)=>term.length>=3&&!stopWords.has(term)))].slice(0,10);
    const terms=concepts.length?concepts:[...new Set(allWords.filter((term)=>term.length>=2))].slice(0,8);
    const phrases=[normalizedRaw,...terms.slice(0,-1).map((term,index)=>`${term} ${terms[index+1]}`)].filter((value,index,list)=>value.length>=5&&list.indexOf(value)===index);
    const scoreText = (values: Array<string | null | undefined>) => {
      const haystack = normalizeSearch(values.filter(Boolean).join(" ")).replace(/[^a-z0-9]+/g," ");
      const matched = terms.filter((term) => haystack.includes(term));
      const matchedPhrases=phrases.filter((phrase)=>haystack.includes(phrase));
      const coverage=matched.length/Math.max(terms.length,1);
      const phraseBonus=matchedPhrases.length?Math.min(25,10+(matchedPhrases.length*5)):0;
      const allConcepts=terms.length>1&&matched.length===terms.length;
      const score=Math.min(100,Math.round((coverage*75)+phraseBonus+(allConcepts?10:0)));
      return { matched, matchedPhrases, allConcepts, score };
    };

    const ticketOr: any[] = terms.flatMap((term) => [
      { subject: { contains: term, mode: "insensitive" as const } },
      { client: { contains: term, mode: "insensitive" as const } },
      { category: { contains: term, mode: "insensitive" as const } },
      { cause: { contains: term, mode: "insensitive" as const } },
      { causeDetail: { contains: term, mode: "insensitive" as const } },
      { justification: { contains: term, mode: "insensitive" as const } },
      { service: { contains: term, mode: "insensitive" as const } },
      { serviceFirstLevel: { contains: term, mode: "insensitive" as const } },
      { serviceSecondLevel: { contains: term, mode: "insensitive" as const } },
      { serviceThirdLevel: { contains: term, mode: "insensitive" as const } },
    ]);
    const workItemOr: any[] = terms.flatMap((term) => [
      { title: { contains: term, mode: "insensitive" as const } },
      { client: { contains: term, mode: "insensitive" as const } },
      { module: { contains: term, mode: "insensitive" as const } },
      { process: { contains: term, mode: "insensitive" as const } },
      { reason: { contains: term, mode: "insensitive" as const } },
      { description: { contains: term, mode: "insensitive" as const } },
      { workaround: { contains: term, mode: "insensitive" as const } },
      { technicalSolution: { contains: term, mode: "insensitive" as const } },
      { tags: { contains: term, mode: "insensitive" as const } },
    ]);

    const [ticketRows, workItemRows, rawKnownRows] = await Promise.all([
      prisma.ticket.findMany({
        where: scopedTicketWhere({ AND: [ticketOperationalScope(), { isDeleted: false }, { OR: ticketOr }] }),
        select: { movideskId:true,subject:true,client:true,status:true,category:true,cause:true,causeDetail:true,justification:true,service:true,serviceFirstLevel:true,serviceSecondLevel:true,serviceThirdLevel:true,taskNumber:true,taskType:true,deliveredVersion:true,registeredVersion:true,createdDate:true,lastUpdate:true },
        orderBy: { lastUpdate: "desc" }, take: 120,
      }),
      prisma.azureWorkItem.findMany({
        where: scopedAzureWhere({ AND: [azureOperationalScope(), { OR: workItemOr }] }),
        select: { id:true,title:true,workItemType:true,state:true,client:true,module:true,process:true,reason:true,description:true,workaround:true,technicalSolution:true,tags:true,movideskTicket:true,deliveredVersion:true,registeredVersion:true,azureChangedAt:true,remoteUrl:true },
        orderBy: { azureChangedAt: "desc" }, take: 100,
      }),
      hasRoutinePermission(req as AuthenticatedRequest,"known-problems") ? prisma.$queryRawUnsafe<any[]>(`
        SELECT * FROM "KnownProblem"
        WHERE "archived"=FALSE AND (
          LOWER(COALESCE("title",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("symptom",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("solution",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("cause",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("workaround",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("technicalSolution",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("service",'')) LIKE ANY($1::text[]) OR
          LOWER(COALESCE("tags",'')) LIKE ANY($1::text[])
        )
        ORDER BY "pinned" DESC, "updatedAt" DESC LIMIT 40
      `, terms.map((term) => `%${term}%`)) : [],
    ]);
    const knownRows = await filterKnownProblemsToScope(rawKnownRows);

    const tickets = ticketRows.map((item) => {
      const match=scoreText([item.subject,item.client,item.category,item.cause,item.causeDetail,item.justification,item.service,item.serviceFirstLevel,item.serviceSecondLevel,item.serviceThirdLevel]);
      return {...item,score:match.score,matchedTerms:match.matched};
    }).sort((a,b)=>b.score-a.score||b.createdDate.getTime()-a.createdDate.getTime()).slice(0,24);
    const workItems = workItemRows.map((item) => {
      const match=scoreText([item.title,item.client,item.module,item.process,item.reason,item.description,item.workaround,item.technicalSolution,item.tags]);
      return {...item,score:match.score,matchedTerms:match.matched};
    }).sort((a,b)=>b.score-a.score).slice(0,24);
    const knownProblems = knownRows.map((item) => {
      const match=scoreText([item.title,item.symptom,item.solution,item.cause,item.workaround,item.technicalSolution,item.service,item.tags]);
      return {...item,score:match.score,matchedTerms:match.matched};
    }).sort((a,b)=>b.score-a.score).slice(0,16);

    const technicalText=[raw,...tickets.slice(0,8).map(x=>x.subject),...workItems.slice(0,8).map(x=>x.title)].join(" ");
    const mapService=new SimerMapService(); const ruleService=new SystemRuleService();
    const withTimeout=<T>(promise:Promise<T>,ms:number,fallback:T)=>Promise.race<T>([
      promise.catch(()=>fallback),
      new Promise<T>((resolve)=>setTimeout(()=>resolve(fallback),ms)),
    ]);
    const [mapItems,ruleItems]=await Promise.all([
      withTimeout(mapService.context(technicalText,18),2500,[]),
      withTimeout(ruleService.search(technicalText,18),2500,[]),
    ]);
    const correlations=await withTimeout(ruleService.correlate(technicalText,mapItems,12),2500,[]);
    const correlatedEvidence=correlations.slice(0,12).map((item:any)=>({id:item.id,title:item.nodeText??item.name??item.path,path:item.path??null,mapName:item.mapName??null,score:item.correlationScore??item.score??0,kind:item.nodeKind??"mapa"}));
    const ruleEvidence=ruleItems.slice(0,12).map((item:any)=>({id:item.id,title:item.name??item.processName??"Regra do sistema",path:item.folderPath??item.sourceFile??null,mapName:item.processName??null,score:item.score??0,kind:"regra"}));
    const mapEvidence=mapItems.slice(0,12).map((item:any)=>({id:item.id,title:item.nodeText??item.path??item.mapName??"Evidência do mapa",path:item.path??null,mapName:item.mapName??null,score:item.score??0,kind:item.nodeKind??"mapa"}));
    const evidence=[...correlatedEvidence,...ruleEvidence,...mapEvidence].filter((item,index,list)=>list.findIndex(x=>`${x.kind}:${x.id}`===`${item.kind}:${item.id}`)===index).sort((a,b)=>Number(b.score)-Number(a.score)).slice(0,12);

    const clients=new Set(tickets.map(x=>x.client).filter(Boolean));
    const versions=new Map<string,number>();
    [...tickets,...workItems].forEach((item:any)=>{const version=item.deliveredVersion??item.registeredVersion;if(version)versions.set(version,(versions.get(version)??0)+1)});
    const topVersions=[...versions.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([version,total])=>({version,total}));
    const recurrence=tickets.filter(x=>x.score>=50).length;
    const signals:string[]=[];
    if(recurrence>=3)signals.push(`${recurrence} tickets possuem aderência de 50% ou mais aos termos investigados.`);
    if(clients.size>1)signals.push(`O assunto aparece em ${clients.size} clientes no recorte encontrado.`);
    if(knownProblems.length)signals.push(`${knownProblems.length} problema(s) conhecido(s) possuem termos relacionados ao assunto.`);
    const leadingVersion=topVersions[0];
    if(leadingVersion && leadingVersion.total>=2)signals.push(`A versão ${leadingVersion.version} aparece em ${leadingVersion.total} evidências relacionadas.`);

    const context={
      original:raw,
      concepts:terms,
      phrases,
      interpretation:terms.length>1
        ? `Investigação contextual combinando ${terms.map((term)=>`“${term}”`).join(" + ")}; resultados que preservam mais conceitos e a frase recebem maior relevância.`
        : `Investigação pelo conceito “${terms[0]??raw}”, cruzando as fontes disponíveis.`,
      strategy:"contextual",
    };

    return res.json({
      query:raw,terms,context,
      summary:{tickets:tickets.length,workItems:workItems.length,knownProblems:knownProblems.length,evidence:evidence.length,rules:ruleItems.length,clients:clients.size,strongRecurrence:recurrence},
      tickets,workItems,knownProblems,evidence,ruleItems:ruleItems.slice(0,12),topVersions,signals,
    });
  };

  investigate = async (req: Request, res: Response) => {
    const raw = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const reference = /^#?\s*(\d{1,10})$/.exec(raw);
    const movideskId = Number(reference?.[1]);
    if (!reference || movideskId < 1 || movideskId > 2_147_483_647) {
      return res.status(400).json({ message: "Informe um número válido de atendimento Movidesk." });
    }

    const ticket = await prisma.ticket.findFirst({
      where: scopedTicketWhere({ movideskId }),
      select: {
        movideskId: true, subject: true, status: true, category: true, cause: true, causeDetail: true, urgency: true,
        client: true, owner: true, service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
        createdDate: true, firstResponseDate: true, lastUpdate: true, resolvedDate: true, closedDate: true,
        reopenedDate: true, canceledDate: true,
        taskNumber: true, taskStatus: true, registeredVersion: true, deliveredVersion: true,
      },
    });
    if (!ticket) return res.status(404).json({ message: "Atendimento não encontrado na carteira SIMER sincronizada." });

    const service = investigationService(ticket);
    const similar = await investigationIntelligenceService.findSimilar(ticket);
    const [workItems, intelligence] = await Promise.all([
      investigationIntelligenceService.findWorkItems(ticket, similar),
      investigationIntelligenceService.analyze(ticket, similar),
    ]);
    const directTasks = workItems.filter(item => item.direct);
    const missingTask = Boolean(ticket.taskNumber && !directTasks.some(item => item.id === ticket.taskNumber));
    const canReadKnowledge = hasRoutinePermission(req as AuthenticatedRequest, "known-problems");
    const technicalText = [ticket.subject, service, ...directTasks.slice(0, 3).map(item => item.title)]
      .filter(Boolean).join(" ");
    const mapService = new SimerMapService();
    const ruleService = new SystemRuleService();
    const [mapResult, ruleResult, knowledgeResult] = await Promise.allSettled([
      mapService.context(technicalText, 12),
      ruleService.search(technicalText, 10),
      canReadKnowledge ? investigationIntelligenceService.findKnownProblems(movideskId, directTasks.map(item => item.id)) : [],
    ]);
    const referencesUnavailable = [
      ...(mapResult.status === "rejected" ? ["Mapa SIMER"] : []),
      ...(ruleResult.status === "rejected" ? ["Regras do Sistema"] : []),
      ...(knowledgeResult.status === "rejected" ? ["Problemas conhecidos"] : []),
    ];
    const mapItems = mapResult.status === "fulfilled" ? mapResult.value : [];
    const ruleItems = ruleResult.status === "fulfilled" ? ruleResult.value : [];
    const knownProblems = knowledgeResult.status === "fulfilled" ? knowledgeResult.value : [];
    const correlations = mapItems.length && ruleItems.length ? await ruleService.correlate(technicalText, mapItems, 10) : [];
    const evidence = (correlations.length ? correlations : mapItems).slice(0, 10).map(item => ({
      id: item.id, title: item.nodeText ?? item.path, path: item.path ?? null, mapName: item.mapName ?? null,
      score: item.correlationScore ?? item.score ?? 0, kind: item.nodeKind ?? "Mapa SIMER",
      matchedTerms: item.correlationTerms ?? item.matchedTerms ?? [],
    }));

    const timeline: Array<{
      date: Date; kind: string; title: string; source: string; path: string; status?: string; version?: string | null;
    }> = [];
    const ticketPath = `/operacao/tickets?movidesk=${movideskId}`;
    const ticketStages = [
      { date: ticket.createdDate, kind: "ticket-opened", title: "Atendimento aberto" },
      { date: ticket.firstResponseDate, kind: "ticket-first-response", title: "Primeira resposta" },
      { date: ticket.resolvedDate, kind: "ticket-resolved", title: "Atendimento resolvido" },
      { date: ticket.closedDate, kind: "ticket-closed", title: "Atendimento fechado" },
      { date: ticket.reopenedDate, kind: "ticket-reopened", title: "Atendimento reaberto" },
      { date: ticket.canceledDate, kind: "ticket-canceled", title: "Atendimento cancelado" },
    ];
    for (const stage of ticketStages) {
      if (stage.date) timeline.push({ ...stage, date: stage.date, source: "Movidesk", path: ticketPath });
    }
    if (ticket.lastUpdate && !ticketStages.some(stage => stage.date?.getTime() === ticket.lastUpdate?.getTime())) {
      timeline.push({ date: ticket.lastUpdate, kind: "ticket-updated", title: "Última atualização do atendimento", source: "Movidesk", status: ticket.status, path: ticketPath });
    }
    for (const item of directTasks) {
      const path = `${workItemPath(item.workItemType)}?task=${item.id}`;
      const stages = [
        { date: item.azureCreatedAt, kind: "azure-created", title: `Tarefa #${item.id} criada` },
        { date: item.activatedAt, kind: "azure-activated", title: `Tarefa #${item.id} ativada` },
        { date: item.azureClosedAt, kind: "azure-closed", title: `Tarefa #${item.id} encerrada`, version: item.deliveredVersion },
      ];
      for (const stage of stages) {
        if (stage.date) timeline.push({ ...stage, date: stage.date, source: "Azure DevOps", path });
      }
      const changedAt = item.stateChangedAt ?? item.azureChangedAt;
      if (changedAt && !stages.some(stage => stage.date?.getTime() === changedAt.getTime())) {
        timeline.push({ date: changedAt, kind: "azure-updated", title: `Movimentação registrada na tarefa #${item.id}`, source: "Azure DevOps", path });
      }
    }
    timeline.sort((left, right) => left.date.getTime() - right.date.getTime());

    const checks = { client: hasInvestigationValue(ticket.client), category: hasInvestigationValue(ticket.category), owner: hasInvestigationValue(ticket.owner), service: Boolean(service) };
    const quality = { score: 25 * Object.values(checks).filter(Boolean).length, checks };
    const diagnosticPlan: Array<{
      key: string; title: string; status: "ready" | "attention" | "neutral"; detail: string;
      section: "diagnosis" | "cases" | "links" | "references" | "record";
    }> = [];

    if (knownProblems[0]) diagnosticPlan.push({
      key: "knowledge", title: "Conferir o problema conhecido vinculado", status: "ready", section: "references",
      detail: `#${knownProblems[0].id} · ${knownProblems[0].title}. Compare o sintoma registrado com o que acontece neste atendimento.`,
    });
    if (missingTask) diagnosticPlan.push({
      key: "development", title: "Validar o vínculo com o Azure", status: "attention", section: "links",
      detail: `Confira a tarefa #${ticket.taskNumber} no Movidesk e na base sincronizada antes de avaliar uma entrega.`,
    });
    if (quality.score < 100) diagnosticPlan.push({
      key: "classification", title: "Completar o contexto do atendimento", status: "attention", section: "diagnosis",
      detail: "Confira os campos pendentes do cadastro para direcionar a busca pelo cenário correto.",
    });
    if (directTasks.some(item => item.deliveredVersion?.trim())) diagnosticPlan.push({
      key: "version", title: "Comparar a versão em uso com a entrega", status: "ready", section: "links",
      detail: "Confirme a versão do ambiente onde o sintoma ocorre e compare com a entrega registrada no Azure.",
    });
    if (intelligence.recurrence.strongCases) diagnosticPlan.push({
      key: "history", title: "Comparar a reprodução entre chamados", status: "ready", section: "cases",
      detail: "Compare os casos mais próximos e verifique se o sintoma se repete nas mesmas condições.",
    });
    if (ruleItems.length || evidence.length) diagnosticPlan.push({
      key: "rule", title: "Confrontar o comportamento com a regra", status: "ready", section: "references",
      detail: "Compare a etapa executada, a condição de entrada e o resultado esperado nas referências do SIMER.",
    });
    diagnosticPlan.push({
      key: "reproduction", title: "Registrar o cenário de reprodução", status: "neutral", section: "record",
      detail: "Anote o caminho da tela, a versão em uso, os passos e o que o sistema deveria fazer.",
    });

    const knownProblemCandidate = {
      eligible: canReadKnowledge && knowledgeResult.status === "fulfilled" && !knownProblems.length && intelligence.recurrence.strongCases >= 3,
      rationale: `${intelligence.recurrence.strongCases} casos próximos. Revise se compartilham o mesmo sintoma antes de registrar uma ocorrência.`,
      path: `/problemas-conhecidos?q=${encodeURIComponent(ticket.subject)}`,
    };

    return res.json({
      ticket, workItems: workItems.map(item => ({ ...item, path: `${workItemPath(item.workItemType)}?task=${item.id}` })),
      similar, timeline, evidence, ruleItems, knownProblems, referencesUnavailable, diagnosticPlan, intelligence,
      knownProblemCandidate, quality,
      summary: {
        similarCases: similar.length, relatedWorkItems: workItems.length, directWorkItems: directTasks.length,
        technicalEvidence: evidence.length, rules: ruleItems.length, service, version: ticket.deliveredVersion ?? ticket.registeredVersion,
        missingTask,
      },
    });
  };

  calendar = async (req: AuthenticatedRequest, res: Response) => {
    const start = new Date(String(req.query.start ?? ""));
    const end = new Date(String(req.query.end ?? ""));
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return res.status(400).json({ message: "Período inválido." });

    const restricted = scoped(req.auth!);
    const [tickets, workItems, deliveries, meetings] = await Promise.all([
      restricted ? [] : prisma.ticket.findMany({
        where: scopedTicketWhere({ AND: [ticketOperationalScope(), { OR: ["createdDate", "resolvedDate", "closedDate"].map((field) => ({ [field]: { gte: start, lt: end } })) }] }),
        select: { movideskId: true, subject: true, createdDate: true, resolvedDate: true, closedDate: true }, take: 500,
      }),
      restricted ? [] : prisma.azureWorkItem.findMany({
        where: scopedAzureWhere({ AND: [azureOperationalScope(), { OR: ["azureCreatedAt", "stateChangedAt", "azureClosedAt"].map((field) => ({ [field]: { gte: start, lt: end } })) }] }),
        select: { id: true, title: true, workItemType: true, azureCreatedAt: true, stateChangedAt: true, azureClosedAt: true, deliveredVersion: true }, take: 500,
      }),
      deliveryCalendar(req.auth!,start,end),
      calendarMeetingService.listForRange(req.auth!.userId, req.auth!.role, start, end),
    ]);

    const inRange = (date: Date | null) => date && date >= start && date < end;
    const events: Array<Record<string, unknown>> = [...deliveries];
    tickets.forEach((item) => {
      if (inRange(item.createdDate)) events.push({ id: `to-${item.movideskId}`, date: item.createdDate, kind: "ticket-opened", title: `Ticket #${item.movideskId} aberto`, subtitle: item.subject, path: `/tickets?movidesk=${item.movideskId}` });
      if (inRange(item.resolvedDate)) events.push({ id: `tr-${item.movideskId}`, date: item.resolvedDate, kind: "ticket-resolved", title: `Ticket #${item.movideskId} resolvido`, subtitle: item.subject, path: `/tickets?movidesk=${item.movideskId}` });
      if (inRange(item.closedDate)) events.push({ id: `tc-${item.movideskId}`, date: item.closedDate, kind: "ticket-closed", title: `Ticket #${item.movideskId} fechado`, subtitle: item.subject, path: `/tickets?movidesk=${item.movideskId}` });
    });
    workItems.forEach((item) => {
      const path = `${workItemPath(item.workItemType)}?task=${item.id}`;
      if (inRange(item.azureCreatedAt)) events.push({ id: `wo-${item.id}`, date: item.azureCreatedAt, kind: "work-item-opened", title: `${item.workItemType} #${item.id} criada`, subtitle: item.title, path });
      if (inRange(item.stateChangedAt)) events.push({ id: `ws-${item.id}`, date: item.stateChangedAt, kind: "work-item-changed", title: `${item.workItemType} #${item.id} movimentada`, subtitle: item.title, path });
      if (inRange(item.azureClosedAt)) events.push({ id: `wc-${item.id}`, date: item.azureClosedAt, kind: "work-item-closed", title: `${item.workItemType} #${item.id} concluída`, subtitle: item.deliveredVersion ? `${item.title} · ${item.deliveredVersion}` : item.title, path });
    });
    meetings.forEach((meeting) => {
      const startLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: meeting.timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(meeting.startAt));
      const endLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: meeting.timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(meeting.endAt));
      const participants = meeting.participants.map((person) => person.name);
      events.push({
        id: `meeting-${meeting.id}`,
        date: meeting.startAt,
        kind: "meeting",
        title: meeting.title,
        subtitle: [`${startLabel}–${endLabel}`, meeting.location, participants.length ? `${participants.length} participante(s)` : null].filter(Boolean).join(" · "),
        path: "",
        meeting,
      });
    });

    events.sort((left, right) => new Date(String(left.date)).getTime() - new Date(String(right.date)).getTime());
    const years = Array.from(new Set([start.getUTCFullYear(), end.getUTCFullYear()]));
    // Feriados são datas civis, não instantes operacionais. Não aplicamos o
    // recorte start/end por timestamp para evitar deslocamento no primeiro dia
    // do mês em fusos negativos (ex.: America/Sao_Paulo).
    const holidays = years.flatMap(brazilianHolidays);
    return res.json({ events, holidays });
  };
}

function brazilianHolidays(year: number) {
  const easter = easterDate(year);
  const relative = (days: number, name: string) => { const date = new Date(easter); date.setUTCDate(date.getUTCDate() + days); return { date, name }; };
  return [
    { date: new Date(Date.UTC(year, 0, 1)), name: "Confraternização Universal" },
    relative(-48, "Carnaval"), relative(-47, "Carnaval"), relative(-2, "Paixão de Cristo"),
    { date: new Date(Date.UTC(year, 3, 21)), name: "Tiradentes" },
    { date: new Date(Date.UTC(year, 4, 1)), name: "Dia do Trabalho" }, relative(60, "Corpus Christi"),
    { date: new Date(Date.UTC(year, 8, 7)), name: "Independência do Brasil" },
    { date: new Date(Date.UTC(year, 9, 12)), name: "Nossa Senhora Aparecida" },
    { date: new Date(Date.UTC(year, 10, 2)), name: "Finados" },
    { date: new Date(Date.UTC(year, 10, 15)), name: "Proclamação da República" },
    { date: new Date(Date.UTC(year, 10, 20)), name: "Consciência Negra" },
    { date: new Date(Date.UTC(year, 11, 25)), name: "Natal" },
  ];
}

function easterDate(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

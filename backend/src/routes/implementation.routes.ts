import { implementationTeamsSettings, saveImplementationTeams } from "../services/ImplementationTeamsSettings";
import { tracking,trackingEvents } from "../services/ImplementationTracking";
import { reviewMatrix } from "../services/ImplementationService";
import { NotificationService } from "../services/NotificationService";
import multer from "multer";
import { requireDocumentAccess, documentLimit, addDocument, readDocument, listDocuments } from "../services/ImplementationDocuments";
import { reportEndpoints } from "./report.routes";
import { loadAnalytics, clientSnapshot } from "../services/ImplementationAnalytics";
import { implementationSettings, saveImplementationSettings } from "../services/ImplementationSettings";
import { implementationSearch, implementationDetail } from "../services/ImplementationLookup";
import { Router, type Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { implementationView, savePortfolio, saveProject } from "../services/ImplementationService";
import { implementationAlerts } from "../services/ImplementationAlertService";
import { NotificationController } from "../controllers/NotificationController";
import { monitoring, savePlan } from "../services/ImplementationPlan";
import { waitForChanges } from "../jobs/ImplementationLive";
import { canBrowseImplementation, scoped } from "../domain/Implementation";

export const implementationRoutes = Router();
function failure(res: Response, error: unknown) {
  const e = error as {statusCode?: number; message?: string};
  return res.status(e.statusCode ?? 500).json({ message: e.statusCode ? e.message : "Não foi possível consultar ou salvar a carteira." });
}
const uploadDocument = multer({ storage: multer.memoryStorage(), limits: {
  files: 1, fileSize: documentLimit, fields: 2, fieldSize: 512, parts: 4,
} }).single("file");
implementationRoutes.use("/documents", (req: AuthenticatedRequest, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try { requireDocumentAccess(req.auth); next(); } catch (e) { failure(res,e); }
});
implementationRoutes.get("/documents", async (req: AuthenticatedRequest, res) => {
  try { res.json(await listDocuments(req.auth!, req.query.client)); } catch (e) { failure(res,e); }
});
implementationRoutes.post("/documents", (req: AuthenticatedRequest, res) => {
  uploadDocument(req, res, async error => {
    if (error) return res.status(400).json({message: "Envie um único arquivo de até 10 MB e confira os campos."});
    try { res.status(201).json(await addDocument(req.auth!, req.query.client, req.body, req.file)); }
    catch (e) { failure(res,e); }
  });
});
implementationRoutes.get("/documents/:id", async (req: AuthenticatedRequest, res) => {
  try {
    const file = await readDocument(req.auth!, req.query.client, String(req.params.id));
    res.set("X-Content-Type-Options", "nosniff").attachment(file.filename).type(file.mime).send(Buffer.from(file.data));
  } catch (e) { failure(res,e); }
});
implementationRoutes.get("/analytics/:phase/clients", async (req: AuthenticatedRequest,res)=>{
  try {
    const data=await loadAnalytics(req.auth!,String(req.params.phase),"clients");
    res.set("Cache-Control","no-store").json(await clientSnapshot(data));
  } catch(e) { failure(res,e); }
});
implementationRoutes.use("/analytics/:phase/reports", async (req: AuthenticatedRequest,res,next)=>{
  try {
    const data=await loadAnalytics(req.auth!,String(req.params.phase),"reports");
    if (req.query.client !== undefined && (typeof req.query.client !== "string" || !data.clients.includes(req.query.client.trim())))
      return res.status(400).json({message:"Selecione um cliente desta carteira."});
    res.set("Cache-Control","no-store");
    res.locals.analytics=data;
    next();
  } catch(e) { failure(res,e); }
},reportEndpoints);
implementationRoutes.get("/settings/teams", async (req: AuthenticatedRequest, res) => {
  try { res.set("Cache-Control", "no-store").json(await implementationTeamsSettings(req.auth!)); }
  catch (e) { failure(res, e); }
});
implementationRoutes.put("/settings/teams", async (req: AuthenticatedRequest, res) => {
  try { res.set("Cache-Control", "no-store").json(await saveImplementationTeams(req.auth!, req.body)); }
  catch (e) { failure(res, e); }
});
implementationRoutes.get("/settings", async (req: AuthenticatedRequest, res) => {
  try { res.set("Cache-Control","no-store").json(await implementationSettings(req.auth!)); }
  catch (e) { failure(res,e); }
});
implementationRoutes.put("/settings", async (req: AuthenticatedRequest, res) => {
  try { await saveImplementationSettings(req.auth!,req.body); res.sendStatus(204); }
  catch (e) { failure(res,e); }
});
implementationRoutes.get("/search", async (req: AuthenticatedRequest,res)=>{
  try { res.set("Cache-Control","no-store").json({items:await implementationSearch(req.auth!,String(req.query.q??""))}); }
  catch(e){ failure(res,e); }
});
implementationRoutes.get("/details/:kind/:id",async (req: AuthenticatedRequest,res)=>{
  try { res.set("Cache-Control","no-store").json(await implementationDetail(req.auth!,String(req.params.kind),Number(req.params.id))); }
  catch(e){ failure(res,e); }
});
implementationRoutes.get("/changes",async(req:AuthenticatedRequest,res)=>{
  if(!req.auth || (!scoped(req.auth) && !canBrowseImplementation(req.auth)))return res.sendStatus(403);
  const controller = new AbortController();
  res.once("close",()=>controller.abort());
  const revision=await waitForChanges(String(req.query.after??""),controller.signal);
  if(!controller.signal.aborted)res.set("Cache-Control","no-store").json({revision});
});
implementationRoutes.get("/monitoring", async (req: AuthenticatedRequest, res) => {
  try { res.set("Cache-Control", "no-store").json(await monitoring(req.auth!)); }
  catch (e) { failure(res, e); }
});
implementationRoutes.put("/monitoring", async (req: AuthenticatedRequest, res) => {
  try { await savePlan(req.auth!, req.body); res.sendStatus(204); }
  catch (e) { failure(res, e); }
});
implementationRoutes.get("/matrix", async (req:AuthenticatedRequest,res)=>{
  try { res.set("Cache-Control","no-store").json(await reviewMatrix(req.auth!)); } catch(e){failure(res,e);}
});
implementationRoutes.put("/matrix", async (req:AuthenticatedRequest,res)=>{
  try {
    if(!req.body?.id)return res.sendStatus(400);
    await reviewMatrix(req.auth!,req.body); res.sendStatus(204);
  } catch(e){failure(res,e);}
});
implementationRoutes.get("/tracking", async (req:AuthenticatedRequest,res)=>{
  try { res.set("Cache-Control","no-store").json(await tracking(req.auth!,req.query as unknown as Parameters<typeof tracking>[1],"read")); }
  catch(e){failure(res,e);}
});
for(const action of ["save","follow","contact"] as const) implementationRoutes.put("/tracking/"+action, async (req:AuthenticatedRequest,res)=>{
  try { res.json(await tracking(req.auth!,req.body,action)); } catch(e){failure(res,e);}
});
const notifications = new NotificationController();
implementationRoutes.use("/notifications", (req: AuthenticatedRequest, res, next) => {
  if (!req.auth || !scoped(req.auth))
    return res.status(403).json({ message: "Acesso da Implantação." });
  next();
});
implementationRoutes.get("/notifications", async (req: AuthenticatedRequest, res) => {
  try {
    const user=req.auth!;
    const service=new NotificationService();
    const [general,area,following]=await Promise.all([service.personalEvents(user.userId),implementationAlerts(user),trackingEvents(user)]);
    const tracked = await service.withReadState(user.userId,[...general,...following]);
    const ticketSla=new Set(following.flatMap(item=>{
      const match=/^(impl:\d+:ticket:\d+):watch:[a-f0-9]+:sla:/.exec(item.key);
      return match?[match[1]]:[];
    }));
    const specific=area.notifications.filter(item=>{
      const match=/^(impl:\d+:ticket:\d+):(?:deadline|late):/.exec(item.key);
      return !match || !ticketSla.has(match[1]);
    });
    const items=[...tracked,...specific].sort((a,b)=>+b.occurredAt-+a.occurredAt);
    const unique = new Map(items.map(item=>[item.key,item]));
    res.set("Cache-Control","no-store").json({...area,enabled:true,notifications:[...unique.values()].slice(0,150)});
  }
  catch (e) { failure(res, e); }
});
implementationRoutes.post("/notifications/read", notifications.markRead);
implementationRoutes.put("/notifications/preferences", notifications.savePreferences);
implementationRoutes.get("/", async (req: AuthenticatedRequest, res) => {
  try { res.set("Cache-Control", "no-store").json(await implementationView(req.auth!,true)); }
  catch (e) { failure(res, e); }
});
implementationRoutes.put("/project", async (req: AuthenticatedRequest, res) => {
  try { res.set("Cache-Control","no-store").json(await saveProject(req.auth!,req.body)); }
  catch (e) { failure(res,e); }
});
implementationRoutes.put("/", async (req: AuthenticatedRequest, res) => {
  try { await savePortfolio(req.auth!, req.body); res.sendStatus(204); }
  catch (e) { failure(res, e); }
});

// The auth router already guards self-service. Do not fall through to general
// reporting, production search, sync or contextual chat resolvers.
export function implementationBoundary(req: AuthenticatedRequest, res: Response, next: () => void) {
  if (!req.auth || !scoped(req.auth)) return next();
  const chat = /^\/chat\/(?:presence|events(?:\/changes)?|participants|search|direct\/\d+|messages\/\d+|channels(?:\/\d+(?:\/(?:typing|inbox|pins|read|search|messages|attachments(?:\/\d+)?))?)?)\/?$/i;
  const general = /^\/(?:knowledge\/(?:search|status)|notifications\/meetings|global\/calendar(?:\/(?:weather(?:\/location)?|participants|meetings(?:\/\d+)?))?)\/?$/i;
  if (chat.test(req.path) || general.test(req.path)) return next();
  res.status(403).json({ message: "Rotina indisponível para este perfil de Implantação." });
}

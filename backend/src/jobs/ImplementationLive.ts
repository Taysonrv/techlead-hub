import { randomUUID } from "node:crypto";

// Apenas invalidação. O navegador consulta os dados novamente com a sessão e o escopo atuais.
let revision = randomUUID();
const waiting = new Set<()=>void>();
const schedulers = new Set<()=>void>();
let activeUntil = 0;
export const currentRevision = () => revision;
export const liveInterval = (normalMs:number, configured?:string) =>
  !configured?.trim() && Date.now()<activeUntil ? Math.min(normalMs,60_000) : normalMs;
export function onLiveStart(callback:()=>void) {
  schedulers.add(callback);
  return () => { schedulers.delete(callback); };
}
export function publishChanges(){
  revision = randomUUID();
  for(const finish of waiting)finish();
}

export function waitForChanges(after:string, signal:AbortSignal, timeout=20_000) {
  const start = Date.now()>=activeUntil;
  activeUntil = Date.now()+45_000;
  if(start)for(const wake of schedulers)wake();
  if(after!==revision || signal.aborted)return Promise.resolve(revision);
  return new Promise<string>(resolve=>{
    const finish=()=>{
      clearTimeout(timer);
      waiting.delete(finish);
      signal.removeEventListener("abort",finish);
      resolve(revision);
    };
    const timer=setTimeout(finish,timeout);
    waiting.add(finish);
    signal.addEventListener("abort",finish,{once:true});
  });
}

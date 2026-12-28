import { normalizeOperationalText } from "./OperationalLifecycleRules";

export type Author = {
  id:number; name:string; movideskOwnerName:string|null; email?:string|null; aliases?:string[];
};
export const nameKey = (v?:string|null) => normalizeOperationalText(v).replace(/\s+/g," ");
export const emailKey = (v:unknown) => typeof v==="string" ? v.trim().toLowerCase() : "";
const namesOf = (m:Author) => [m.name,m.movideskOwnerName,...(m.aliases??[])].flatMap(s=>s?.trim()?[s.trim()]:[]);
export const memberKeys = (m:Author) => [...new Set(namesOf(m).map(nameKey))];

export function authorIndex(people: Author[]) {
  const byName = new Map<string,number|null>();
  const byEmail = new Map<string,number|null>();
  const add = (index:Map<string,number|null>,key:string,id:number) => {
    if(key) index.set(key,index.has(key) && index.get(key)!==id ? null : id);
  };
  for(const m of people) {
    for(const key of memberKeys(m)) add(byName,key,m.id);
    add(byEmail,emailKey(m.email),m.id);
  }
  const names = [...new Set(people.flatMap(namesOf))].filter(n=>byName.get(nameKey(n))!=null);
  const emails = [...byEmail.keys()].filter(e=>byEmail.get(e)!=null);
  function resolve(name:string|null|undefined,email:unknown) {
    const named = byName.get(nameKey(name));
    const mailed = byEmail.get(emailKey(email));
    // Um e-mail inequívoco pode distinguir homônimos. Evidências conflitantes exigem revisão.
    if(mailed===null || (mailed!=null && named!=null && named!==mailed))return null;
    return mailed ?? named ?? null;
  }
  return {names,emails,byName,resolve};
}

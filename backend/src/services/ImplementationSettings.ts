import { randomUUID } from "node:crypto";
import { canConfigureImplementation, defaultTopics, editSettings, reject, type Access, type SettingsInput } from "../domain/Implementation";
import { checkedRules, persistPlan, readPlan, type Plan } from "./ImplementationPlan";
import { commitPortfolio, eligibleLead, members, readPortfolio } from "./ImplementationService";

function authorize(user: Access) {
  if (!canConfigureImplementation(user)) reject("Sem permissão para configurar a Central de Implantação.", 403);
}

export async function implementationSettings(user: Access) {
  authorize(user);
  const [{config}, {plan}, accounts] = await Promise.all([readPortfolio(), readPlan(), members()]);
  const admin = user.role === "ADMIN";
  const recipients = accounts.filter(m => admin ? m.role !== "ADMIN" : eligibleLead(m))
    .map(m => ({id:m.id, name:m.name, email:m.email, lead:eligibleLead(m), ...(admin ? {version:m.updatedAt.toISOString()} : {})}))
    .sort((a,b) => Number(b.lead)-Number(a.lead));
  return {
    revision: config.revision, teams: config.teams, roster: config.roster ?? [],
    projects: config.projects.map(({client})=>({client})),
    recipients, recipientId: config.recipientId ?? null, enabled: !!(config.recipientId && config.alertsSince),
    topics: config.alertTopics ?? defaultTopics, planRevision: plan.revision, rules: plan.rules,
  };
}

export async function saveImplementationSettings(user: Access, input: SettingsInput & { planRevision: string; rules: Plan["rules"] }) {
  authorize(user);
  if (input?.enableLead && (user.role !== "ADMIN" || !input.enabled))
    reject("Somente a administração pode trocar o perfil ao habilitar os alertas.", 403);
  const [stored, {plan,previous}, accounts] = await Promise.all([readPortfolio(),readPlan(),members()]);
  const next = editSettings(stored.config,input);
  if (input.planRevision !== plan.revision) reject("O acompanhamento mudou. Recarregue as configurações.",409);
  const rules = checkedRules(input.rules);
  const changed = (Object.keys(rules) as (keyof typeof rules)[]).some(k=>rules[k] !== plan.rules[k]);
  await commitPortfolio(user,stored,next,accounts,input.enableLead,input.enabled,async tx=>{
    if (changed) await persistPlan(tx,user,{...plan,rules,revision:randomUUID()},previous);
    await tx.auditLog.create({data:{
      userId:user.userId,action:"IMPLEMENTATION_SETTINGS_UPDATED",entity:"SystemSetting",entityId:"implementation.simer.v1",
      metadata:{enabled:input.enabled,recipientId:next.recipientId ?? null,topics:next.alertTopics!,rulesChanged:changed},
    }});
  });
}

import { coordinationDateBoundary, coordinationDayKey } from "./CoordinationPeriod";

export const milestones = ["Contrato", "Handoff", "Kickoff", "Levantamento", "Parametrização", "Migração de dados",
  "Treinamento", "Homologação", "Go-live", "Pós-go-live", "Transição ao suporte"] as const;
export type Step = {
  phase: string; owner: string; due: string; done: string; acceptance: string; notes: string; status: string;
};
export type Journey = {
  name: string; contract: string; sponsor: string; contact: string; email: string; phone: string;
  scope: string; modules: string; dependencies: string; steps: Step[];
  history: { at: string; by: number; changes: string[] }[];
};
type Dates = { start: string; forecast: string; live: string };
function fail(message: string): never { throw Object.assign(new Error(message), { statusCode: 400 }); }
function field(value: unknown, size = 140) {
  if (typeof value !== "string" || value.includes("\0") || value.length > size) fail("Confira o preenchimento e o tamanho dos campos do projeto.");
  return value.trim();
}
export function checkedJourney(raw: Journey, previous: Journey | undefined, dates: Dates, now: Date, by: number, changes: string[]) {
  if (!raw || !Array.isArray(raw.steps) || raw.steps.length !== milestones.length) fail("Confira as fases do projeto.");
  const today = coordinationDayKey(now);
  const steps = milestones.map(phase => {
    const step = raw.steps.find(item => item?.phase === phase);
    if (!step) fail("Fase ausente ou duplicada no cronograma.");
    const cutover = phase === "Go-live";
    const due = cutover ? dates.forecast : field(step.due, 10);
    const done = cutover ? dates.live : field(step.done, 10);
    const status = cutover ? (done ? "Concluída" : "Pendente") : step.status;
    if (![due, done].every(d => !d || coordinationDateBoundary(d)) || done > today)
      fail("Confira as datas de " + phase + ". A conclusão não pode ser futura.");
    if (!["Pendente", "Em andamento", "Bloqueada", "Concluída"].includes(status) || (status === "Concluída") !== !!done)
      fail("Informe a data de conclusão somente nas fases concluídas. Confira " + phase + ".");
    if (done && ["Pós-go-live", "Transição ao suporte"].includes(phase) && (!dates.live || done < dates.live))
      fail("A conclusão de " + phase + " exige entrada efetiva em produção nessa data ou antes.");
    const acceptance = field(step.acceptance);
    if (done && ["Handoff", "Homologação", "Transição ao suporte"].includes(phase) && !acceptance)
      fail("Registre quem deu o aceite de " + phase + ".");
    const result = { phase, owner: field(step.owner), due, done, status, acceptance, notes: field(step.notes, 1000) };
    const before = previous?.steps.find(s => s.phase === phase);
    if (before ? JSON.stringify(before) !== JSON.stringify(result) : done || due || result.owner || result.notes || acceptance || status !== "Pendente")
      changes.push(phase + " · " + status + (done || due ? " · " + (done || due).split("-").reverse().join("/") : ""));
    return result;
  });
  const fields = {
    name: field(raw.name), contract: field(raw.contract, 100), sponsor: field(raw.sponsor), contact: field(raw.contact),
    email: field(raw.email, 254), phone: field(raw.phone, 40), scope: field(raw.scope, 2000),
    modules: field(raw.modules, 500), dependencies: field(raw.dependencies, 1000),
  };
  if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) fail("Confira o e-mail de contato.");
  if (!previous || Object.entries(fields).some(([k, value]) => previous[k as keyof typeof fields] !== value))
    changes.unshift(previous ? "Dados do cadastro" : "Cadastro do projeto");
  const history = previous?.history ?? [];
  return { ...fields, steps, history: changes.length ? [{ at: now.toISOString(), by, changes }, ...history].slice(0, 100) : history };
}

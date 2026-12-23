import type { Project } from "./portfolio";

export const phases = ["Contrato", "Handoff", "Kickoff", "Levantamento", "Parametrização", "Migração de dados",
  "Treinamento", "Homologação", "Go-live", "Pós-go-live", "Transição ao suporte"];
export const guidance = [
  "Registre a assinatura e as condições que afetam a entrega.",
  "Confirme a passagem do Comercial para Projetos, incluindo escopo, restrições e promessas feitas ao cliente.",
  "Alinhe objetivos, papéis, agenda de reuniões e canais de comunicação.",
  "Mapeie processos, integrações e diferenças entre o cenário atual e o esperado.",
  "Valide ambientes, acessos, regras e configurações de cada módulo.",
  "Concilie cadastros e saldos com o cliente. Registre divergências e a estratégia de reversão.",
  "Identifique usuários-chave, turmas e pendências de capacitação.",
  "Registre os cenários testados, as ressalvas e o aceite do cliente.",
  "Registre a decisão de virada e o plano de contingência. A entrada efetiva altera a carteira dos novos atendimentos.",
  "Acompanhe incidentes, responsáveis de plantão e pendências da estabilização.",
  "Registre os pontos em aberto, o aceite do suporte e o encerramento do projeto.",
];
export type Step = { phase: string; owner: string; due: string; done: string; acceptance: string; notes: string; status: string };
export type Journey = {
  name: string; contract: string; sponsor: string; contact: string; email: string; phone: string;
  scope: string; modules: string; dependencies: string; steps: Step[];
  history: {at: string; by: number; changes: string[]}[];
};
export function projectJourney(p: Project): Journey {
  const fields = p.journey ?? { name: "", contract: "", sponsor: "", contact: "", email: "", phone: "", scope: "",
    modules: "", dependencies: "", history: [], steps: [] };
  const steps = phases.map(phase => {
    const step = fields.steps.find(s => s.phase === phase) ??
      { phase, owner: "", due: "", done: "", status: "Pendente", acceptance: "", notes: "" };
    return phase === "Go-live" ? { ...step, due: p.forecast, done: p.live, status: p.live ? "Concluída" : "Pendente" } : step;
  });
  return { ...fields, steps };
}
export function journeyStats(steps: Step[], today: string, live = false) {
  const remaining = steps.filter(s => !s.done);
  const open = live ? remaining.filter(s => ["Pós-go-live","Transição ao suporte"].includes(s.phase)) : remaining;
  const scheduled = open.filter(s => s.due).sort((a,b) => a.due.localeCompare(b.due));
  const late = scheduled.filter(s => s.due < today);
  const blocked = open.filter(s => s.status === "Bloqueada");
  const next = blocked[0] ?? scheduled[0] ?? open.find(s => s.status === "Em andamento") ?? open[0];
  return { next, late, blocked, completed: steps.length - remaining.length };
}

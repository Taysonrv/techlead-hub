import { coordinationDateBoundary, coordinationDayKey } from "./CoordinationPeriod";

export const HUB_USAGE_RECENCY_MS = 75_000;

export const hubRoutineLabels: Readonly<Record<string, string>> = {
  "/visao-operacional": "Dashboard Executivo",
  "/visao-operacional/indicadores": "Indicadores do Suporte",
  "/visao-operacional/resultados-equipe": "Resultados da Equipe",
  "/visao-operacional/desempenho": "Desempenho e SLA",
  "/operacao/tickets": "Tickets",
  "/operacao/minha-operacao": "Minha Operação",
  "/pendencias-riscos": "Riscos operacionais",
  "/pendencias-riscos/qualidade": "Qualidade operacional",
  "/chat": "Chat",
  "/servicos": "Serviços SIMER",
  "/investigacao": "Central de Investigação",
  "/analise-atendimento": "Análise de Atendimento",
  "/problemas-conhecidos": "Problemas conhecidos",
  "/implantacao": "Central de Implantação",
  "/gestao-inteligencia": "Gestão e Inteligência",
  "/gestao-inteligencia/inteligencia": "Inteligência",
  "/gestao-inteligencia/coordenacao": "Central da Coordenação",
  "/gestao-inteligencia/lideranca": "Liderança Técnica",
  "/analistas": "Analistas",
  "/clientes": "Clientes",
  "/correcoes": "Correções",
  "/evolucoes": "Evoluções",
  "/apoios": "Apoios",
  "/versoes": "Versões",
  "/conhecimento": "Base de Conhecimento",
  "/relatorios": "Relatórios",
  "/configuracoes": "Configurações",
  "/perfil": "Meu perfil",
  "/sobre": "Sobre o Hub",
};

export type UsageSample = {
  trackerId: string;
  sequence: number;
  routine: string | null;
  resumed: boolean;
};

type Presence = Omit<UsageSample, "resumed"> & {
  sessionId: number;
  observedAt: Date;
};

type UsageSlice = {
  day: string;
  routine: string;
  start: Date;
  end: Date;
};

export function parseUsageSample(value: unknown): UsageSample | null {
  if (!value || typeof value !== "object") return null;
  const { trackerId, sequence, routine, resumed } = value as Record<string, unknown>;
  if (typeof trackerId !== "string" || !/^[\da-f]{32}$/.test(trackerId)
    || typeof sequence !== "number" || !Number.isInteger(sequence) || sequence < 1 || sequence > 2_147_483_647
    || typeof resumed !== "boolean" || (resumed && routine === null)
    || (routine !== null && (typeof routine !== "string" || !Object.hasOwn(hubRoutineLabels, routine)))) return null;
  return { trackerId, sequence, routine, resumed };
}

export function planHubUsageSample(previous: Presence, next: UsageSample & { sessionId: number }, now: Date) {
  const sameTracker = previous.trackerId === next.trackerId && previous.sessionId === next.sessionId;
  if (sameTracker ? next.sequence <= previous.sequence : next.routine === null) return null;

  const slices: UsageSlice[] = [];
  const elapsed = +now - +previous.observedAt;
  const currentDay = coordinationDayKey(now);
  if (sameTracker && !next.resumed && previous.routine && elapsed > 0 && elapsed <= HUB_USAGE_RECENCY_MS) {
    const previousDay = coordinationDayKey(previous.observedAt);
    if (previousDay === currentDay) {
      slices.push({ day: previousDay, routine: previous.routine, start: previous.observedAt, end: now });
    } else {
      const midnight = coordinationDateBoundary(currentDay)!;
      slices.push({ day: previousDay, routine: previous.routine, start: previous.observedAt, end: midnight });
      if (+now > +midnight) slices.push({ day: currentDay, routine: previous.routine, start: midnight, end: now });
    }
  }

  if (next.routine && !slices.some(slice => slice.day === currentDay && slice.routine === next.routine)) {
    slices.push({ day: currentDay, routine: next.routine, start: now, end: now });
  }
  return slices;
}

export function parseHubUsageRange(from: unknown, to: unknown, userId: unknown) {
  if (typeof from !== "string" || typeof to !== "string" || from.startsWith("0000") || !coordinationDateBoundary(from)
    || !coordinationDateBoundary(to) || from > to) return null;
  if (userId !== undefined && (typeof userId !== "string" || !/^\d+$/.test(userId))) return null;
  const selectedUser = userId === undefined ? undefined : Number(userId);
  if (selectedUser !== undefined && (selectedUser < 1 || selectedUser > 2_147_483_647)) return null;
  return { from, to, userId: selectedUser };
}

export type HubUsageRange = NonNullable<ReturnType<typeof parseHubUsageRange>>;

import { normalizeDomainText as norm, isBug } from "./TicketClassificationRules";
import { adjustmentTitleType, reportAdjustmentType } from "./ReportAdjustment";
import { qualityTaskActive, qualityTaskCompleted } from "./OperationalQualityEvidence";

type Nature = ReturnType<typeof reportAdjustmentType>;
export type TaskLink = {
  deliveryScope?: string | null;
  id: number; source: "Movidesk" | "Azure DevOps"; type: string | null; state: string | null;
  version: string | null; owner: string | null; changed: string | null; blocked: boolean;
  created?: string; completed?: string | null;
  active: boolean; done: boolean; nature: Nature;
};

function label(value?: string | null): Nature {
  const text = norm(value).replace(/^\d+\s*[-–.:]\s*/, "");
  if (/^(adequacao\s*[/&-]\s*melhoria|melhoria\s*[/&-]\s*adequacao)$/.test(text)) return "evolution";
  return reportAdjustmentType(text);
}

function titleNature(value: string): Nature {
  // Um rótulo combinado não distingue as duas naturezas.
  const title = norm(value).replace(/^\d+\s*[-–.:]\s*/, "").replace(/^(?:\[[^\]]+\]\s*)+(?=\[?(?:adequacao|melhoria))/, "");
  if (/^\[?(?:adequacao\s*[/&-]\s*melhoria|melhoria\s*[/&-]\s*adequacao)\b/.test(title)) return "evolution";
  return adjustmentTitleType(value);
}

export function azureNature(item: {workItemType: string; tags: string | null; title: string}): Nature {
  if (norm(item.workItemType) !== "evolucao") return null;
  const signals = [...(item.tags ?? "").split(/[;,|\r\n]+/).map(label), titleNature(item.title)];
  const kinds = new Set(signals.filter(n => n === "adaptation" || n === "improvement"));
  return kinds.size === 1 ? [...kinds][0]! : "evolution";
}

export function movideskLink(ticket: {
  taskNumber: number | null; taskType: string | null; taskStatus: string | null; deliveredVersion: string | null;
}): TaskLink[] {
  if (!ticket.taskNumber || ticket.taskNumber < 1) return [];
  const status = ticket.taskStatus?.trim().replace(/^\d+\s*[-–.:]\s*/, "");
  const state = ["", "nao informado", "nao se aplica", "sem status", "-", "—"].includes(norm(status)) ? null : status ?? null;
  return [{ id: ticket.taskNumber, source: "Movidesk", type: ticket.taskType, state, version: ticket.deliveredVersion,
    owner: null, changed: null, blocked: false, active: !!state && qualityTaskActive(state),
    done: !!state && qualityTaskCompleted(state), nature: label(ticket.taskType) }];
}

export function adjustmentOf(ticket: {
  category: string | null; taskType: string | null; subject: string; taskLinks: TaskLink[];
}) {
  const category = label(ticket.category);
  if (category === "adaptation") return "Adequação";
  if (category === "improvement") return "Melhoria";
  if (!category && (isBug(ticket.category, ticket.taskType) ||
      ticket.taskLinks.some(link => norm(link.type) === "correcao clientes"))) return null;
  const signals = [category, label(ticket.taskType), titleNature(ticket.subject), ...ticket.taskLinks.map(l => l.nature)];
  const kinds = new Set(signals.filter(n => n === "adaptation" || n === "improvement"));
  if (kinds.size === 1) return kinds.has("adaptation") ? "Adequação" : "Melhoria";
  return signals.some(Boolean) ? "A classificar" : null;
}

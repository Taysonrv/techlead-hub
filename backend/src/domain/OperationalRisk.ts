import { solutionSlaSignals, slaAlertLabels } from "./SolutionSlaAlerts";
import {
  linkedTaskIsActive, hasOverdueCustomerReturn, overdueQualityFirstResponse,
  qualityTaskActive, qualityTaskCompleted, qualityTicketOpen, qualityTicketIsWaiting, hasQualityDeliveryVersion, isQualitySupportTask,
} from "./OperationalQualityEvidence";
import { normalizeOperationalText } from "./OperationalLifecycleRules";

type Ticket = Omit<Parameters<typeof solutionSlaSignals>[0], "ownerHistories"> &
  Parameters<typeof overdueQualityFirstResponse>[0] & Parameters<typeof hasOverdueCustomerReturn>[0] & {
    owner: string | null; taskNumber: number | null; taskStatus: string | null;
  };
type Task = {
  workItemType: string; deliveredVersion: string | null; id: number; state: string; blockedProcess: boolean | null; assignedToName: string | null;
  criticality: string | null; prioritized: boolean | null; stateChangedAt: Date | null; azureChangedAt: Date | null;
};
type Evidence = { level: "critico" | "atencao" | "vencido"; source: "movidesk" | "azure"; label: string };

export function operationalRisk(ticket: Ticket, task: Task | null, ambiguousLink: boolean, now: Date): Evidence[] {
  const evidence: Evidence[] = [];
  if (!qualityTicketOpen(ticket) || ticket.createdDate > now) return evidence;

  for (const signal of solutionSlaSignals({ ...ticket, ownerHistories: [] }, now)) {
    if (signal.band === "handoff") continue;
    const level = signal.band === "overdue" ? "vencido" : signal.band === "critical" ? "critico" : "atencao";
    evidence.push({ source: "movidesk", level, label: slaAlertLabels[signal.band] });
  }
  if (overdueQualityFirstResponse(ticket, now)) {
    evidence.push({ source: "movidesk", level: "vencido", label: "Primeira resposta vencida" });
  }
  if (hasOverdueCustomerReturn(ticket, now)) {
    evidence.push({ source: "movidesk", level: "atencao", label: "Aguardando retorno do cliente há pelo menos 72h sem movimentação" });
  }
  if (!ticket.owner?.trim()) evidence.push({ source: "movidesk", level: "atencao", label: "Atendimento sem responsável" });
  const azure = (level: Evidence["level"], label: string) => evidence.push({ source: "azure", level, label });
  if (!task) {
    if (ambiguousLink) azure("atencao", "Mais de uma tarefa vinculada sem indicação da principal");
    else if (ticket.taskNumber && (!ticket.taskStatus || qualityTaskActive(ticket.taskStatus))) {
      azure("atencao", "Tarefa vinculada sem registro no recorte do Azure");
    }
    return evidence;
  }
  if (qualityTaskCompleted(task.state) && !isQualitySupportTask(task) && hasQualityDeliveryVersion(task.deliveredVersion)
      && !qualityTicketIsWaiting(ticket) && (!ticket.taskStatus || ticket.taskNumber !== task.id || qualityTaskCompleted(ticket.taskStatus))) {
    azure("atencao", "Tarefa concluída com versão " + task.deliveredVersion + " e atendimento em aberto");
  }
  if (!linkedTaskIsActive(ticket, task)) return evidence;
  if (task.blockedProcess) azure("critico", "Tarefa ativa com processo bloqueado");
  if (!task.assignedToName?.trim()) azure("atencao", "Tarefa ativa sem responsável");
  if (["alta", "critica"].includes(normalizeOperationalText(task.criticality))) azure("critico", "Tarefa ativa com criticidade " + task.criticality);
  const lastChange = Math.max(Number(task.stateChangedAt), Number(task.azureChangedAt));
  const days = Math.floor((+now - lastChange) / 86_400_000);
  if (task.prioritized && lastChange > 0 && days >= 7) azure("critico", "Tarefa priorizada sem movimentação há " + days + " dias");
  return evidence;
}

export type NotificationKind = "APP_VERSION" | "SIMER_VERSION" | "AZURE_COMPLETED" | "AZURE_UPDATED"
  | "USER_ONLINE" | "CHAT_MESSAGE" | "CHAT_MENTION" | "OPERATION_ALERT" | "KNOWN_PROBLEM"
  | "MEETING_REMINDER" | "TEAM_ACTION";
export type NoticeKind = NotificationKind | "SUCCESS" | "ERROR" | "CRITICAL";

const colors = {
  green: ["#08734e", "#50deb1"], blue: ["#145cb2", "#7eb8ff"], violet: ["#6642be", "#c2a5ff"],
  gold: ["#905307", "#ffc46c"], red: ["#bd2d3f", "#ff8796"], teal: ["#026d79", "#58d5e7"],
} as const;

const styles = {
  APP_VERSION: ["Atualização do Hub", "blue"], SIMER_VERSION: ["Versões", "blue"],
  AZURE_COMPLETED: ["Conclusão", "green"], AZURE_UPDATED: ["Desenvolvimento", "blue"],
  USER_ONLINE: ["Presença", "teal"], CHAT_MESSAGE: ["Chat", "teal"], CHAT_MENTION: ["Menção", "violet"],
  OPERATION_ALERT: ["Atenção", "gold"], KNOWN_PROBLEM: ["Conhecimento", "gold"],
  MEETING_REMINDER: ["Agenda", "violet"], TEAM_ACTION: ["Equipe", "blue"],
  SUCCESS: ["Concluído", "green"], ERROR: ["Falha", "red"], CRITICAL: ["Prioridade alta", "red"],
} as const;

export function notificationStyle(kind: NoticeKind, title: string, dark: boolean) {
  let key = kind;
  if (kind === "OPERATION_ALERT" || kind === "AZURE_UPDATED" || kind === "TEAM_ACTION") {
    const text = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (/\b(vencid[oa]s?|atrasad[oa]s?|critic[oa]s?|bloquead[oa]s?|cancelad[oa]s?)\b/.test(text)) key = "CRITICAL";
    else if (/\b(concluid[oa]|resolvid[oa]|entregue)\b/.test(text)) key = "AZURE_COMPLETED";
  }
  const [label, tone] = styles[key] ?? styles.OPERATION_ALERT;
  return { key, label, color: colors[tone][dark ? 1 : 0], urgent: tone === "red" };
}

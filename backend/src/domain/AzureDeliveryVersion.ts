import { normalizeDomainText } from "./TicketClassificationRules";

export function deliveryVersions(value: string | null) {
  return [...new Set(normalizeDomainText(value).match(/\b\d+(?:\.\d+){1,3}(?:-[a-z][a-z0-9]*(?:\.\d+)*)?\b/g) ?? [])];
}

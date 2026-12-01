export type CoordinationSlaHealth = {
  score: number;
  status: "stable" | "attention" | "critical";
  formula: string;
  components: Array<{ key: string; label: string; score: number; weight: number; detail: string }>;
  alerts: Array<{ severity: "warning" | "error"; title: string; detail: string }>;
};

export function slaComplianceRate(within: number, total: number) {
  return total > 0 ? Math.round(within / total * 1_000) / 10 : null;
}

export function formatSlaCompliance(within: number, total: number) {
  const rate = slaComplianceRate(within, total);
  return rate === null ? "N/D" : `${rate.toLocaleString("pt-BR")}%`;
}

export function resolveCoordinationSlaHealth(
  health: CoordinationSlaHealth | undefined,
  { factoryWithinOla, bugsWithTask }: { factoryWithinOla: number; bugsWithTask: number },
): CoordinationSlaHealth | undefined {
  if (!health || !health.components.some(component => component.key === "factory")) return health;
  // Respostas antigas dividiram as Tasks dentro do OLA apenas pelas concluídas.
  const factoryScore = slaComplianceRate(factoryWithinOla, bugsWithTask) ?? 0;
  const components = health.components.map(component => component.key === "factory"
    ? {
      ...component, label: "OLA Desenvolvimento", score: factoryScore,
      detail: `${factoryWithinOla} de ${bugsWithTask} dentro do limite`,
    }
    : component);
  const score = Math.round(components.reduce((sum, item) => sum + item.score * item.weight, 0) / 10) / 10;
  return {
    ...health,
    components,
    score,
    status: score >= 85 ? "stable" : score >= 70 ? "attention" : "critical",
    formula: health.formula.replace("OLA Fábrica", "OLA Desenvolvimento"),
  };
}

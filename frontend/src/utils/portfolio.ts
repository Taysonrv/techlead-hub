export const portfolioLabels = {
  production: "Produção",
  implementation: "Implantação",
  all: "Produção e implantação",
} as const;

export type Portfolio = keyof typeof portfolioLabels;

export function portfolioFromUrl(value: string | null): Portfolio {
  if (value === "implantacao") return "implementation";
  if (value === "todas") return "all";
  return "production";
}

export function portfolioUrlValue(value: Portfolio) {
  return value === "all" ? "todas" : value === "implementation" ? "implantacao" : "";
}

export function portfolioPath(path: string, portfolio: Portfolio) {
  const value = portfolioUrlValue(portfolio);
  return value ? path + (path.includes("?") ? "&" : "?") + "carteira=" + value : path;
}

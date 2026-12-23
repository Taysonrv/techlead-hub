import type { Config } from "./portfolio";

export const products = ["SIMER", "AGROSYS", "A confirmar"];
export const modes = ["Presencial", "Remoto", "Híbrido", "A confirmar"];
export const emptyAllocation = {
  projeto: "", produto: "A confirmar", previsao: "", chegada: "", modalidade: "A confirmar",
  consultores: "", apoio: "", importacao: "", vinculo: "",
};
export type Allocation = typeof emptyAllocation;
const fields = Object.keys(emptyAllocation) as (keyof Allocation)[];
function projectName(name: string) {
  const normalized = name.trim().toLocaleUpperCase("pt-BR");
  return normalized === "DEX" ? "DEX SEEDS" : normalized === "COPERMUTUM" ? "COOPERMUTUM" : normalized;
}
const key = (a: Allocation) => JSON.stringify([projectName(a.projeto), a.produto]);

export function parseSchedule(source: string, config: Config) {
  const file = JSON.parse(source.replace(/^\uFEFF/, ""));
  if (file?.formato !== "hub-go-live-v1" || !Array.isArray(file.alocacoes) || !file.alocacoes.length || file.alocacoes.length > 100)
    throw new Error("Arquivo de escala inválido. Use o modelo JSON do Hub.");
  const seen = new Set<string>();
  const merged = new Map((config.schedule ?? []).map(a => [key(a), a]));
  for (const row of file.alocacoes) {
    if (!fields.every(f => typeof row?.[f] === "string" && row[f].length <= 400)
      || !row.projeto.trim() || !products.includes(row.produto) || !modes.includes(row.modalidade))
      throw new Error("Confira os campos de cada alocação.");
    const item = { ...emptyAllocation };
    for (const f of fields) item[f] = row[f].trim();
    if (["COOPERMUTUM", "DEX SEEDS"].includes(projectName(item.projeto))) {
      item.projeto = projectName(item.projeto);
      if (item.projeto === "DEX SEEDS" && item.produto === "A confirmar") item.produto = "SIMER";
      if (item.produto === "SIMER" && (!item.vinculo || projectName(item.vinculo) === item.projeto)) {
        item.vinculo = merged.get(key(item))?.vinculo || item.projeto;
      }
    }
    if (seen.has(key(item))) throw new Error("Há linhas repetidas para o mesmo projeto e produto.");
    seen.add(key(item));
    if (item.produto !== "SIMER" || !config.projects.some(p => p.client === item.vinculo)) item.vinculo = "";
    merged.set(key(item), item);
  }
  if (merged.size > 100) throw new Error("Limite de 100 alocações por escala.");
  return [...merged.values()];
}

// Copy only a fully specified date into an empty forecast, never into the actual go-live.
export function withForecasts(config: Config, schedule: Allocation[]) {
  return config.projects.map(p => {
    const date = schedule.find(a => a.produto === "SIMER" && a.vinculo === p.client)?.previsao;
    if (p.live || p.forecast || !date || !/^\d{2}\/\d{2}\/\d{4}$/.test(date)) return p;
    return { ...p, forecast: date.split("/").reverse().join("-") };
  });
}

import fs from "node:fs";
import { measures, initial, ages, ageIndex } from "../src/pages/indicators/model.ts";
const feed = JSON.parse(fs.readFileSync(process.argv[2]));
for (const [m, name] of [
  ["11", "novembro"],
  ["12", "dezembro"],
]) {
  const s = measures(
    feed,
    initial,
  )({ from: "2026-" + m + "-01", to: "2026-" + m + (m === "11" ? "-30" : "-31") });
  const actual = new Map([...s.open, ...s.done, ...s.back].map((t) => [t.ticket, t]));
  let errors = 0;
  for (const l of fs
    .readFileSync(process.argv[3] + "/tickets-" + name + "-2026.csv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)) {
    const [id, ...row] = l.split(";"),
      t = actual.get(id);
    actual.delete(id);
    if (!t) {
      console.log(name, "ausente", id);
      errors++;
      continue;
    }
    const a = s.open.some((x) => x.ticket === id),
      r = s.done.some((x) => x.ticket === id),
      b = s.back.find((x) => x.ticket === id);
    const vals = [
      t.cliente,
      t.equipe,
      t.categoria,
      t.aberto_em,
      t.resolvido_em,
      +a,
      +r,
      r ? t.sla_solucao : "",
      a ? t.sla_resposta : "",
      r ? t.fechado_por : "",
      +!!b,
      b?.controle,
      b?.idade,
      b ? ages[ageIndex(b)] : "",
    ];
    if (row.join(";") !== vals.join(";")) {
      errors++;
      console.log(id, row.join(";"), vals.join(";"));
    }
  }
  for (const id of actual.keys()) console.log(name, "excedente", id);
  console.log(name, errors, actual.size);
  if (errors || actual.size) process.exitCode = 1;
}

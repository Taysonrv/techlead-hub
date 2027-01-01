// Dados externos da conferência ficam fora do repositório.
import fs from "node:fs";
import assert from "node:assert/strict";
import { initial, measures, group, ages, ageIndex, onTime, answered } from "../src/pages/indicators/model.ts";
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const [file, reference] = process.argv.slice(2);
const feed = read(file);
let failures = 0;
for (const c of read(reference).cenarios) {
  const measure = measures(feed, { ...initial, ...c.filtros });
  const calc = ({ de: from, ate: to }) => measure({ from, to });
  const s = calc(c.periodo),
    p = calc(c.comparacao);
  const variation = (k) => (p[k].length ? Math.round(100 * (s[k].length / p[k].length - 1)) : null);
  const split = (key) => Object.fromEntries(group(s.open, key).map(([name, rows]) => [name, rows.length]));
  const sla = (k, match) => {
    const no_prazo = s[k].filter(match).length;
    return {
      pct: s.ratios[k],
      no_prazo,
      fora: s[k].length - no_prazo,
      variacao_pp:
        p.ratios[k] == null || s.ratios[k] == null ? null : Math.round(10 * (s.ratios[k] - p.ratios[k])) / 10,
    };
  };
  const count = (v) => s.done.filter((t) => t.fechado_por === v).length;
  const actual = {
    abertos: s.open.length,
    resolvidos: s.done.length,
    saldo: s.done.length - s.open.length,
    variacao_abertos_pct: variation("open"),
    variacao_resolvidos_pct: variation("done"),
    abertos_por_cliente: split("cliente"),
    abertos_por_categoria: split("categoria"),
    sla_solucao: sla("sla", onTime),
    sla_primeira_resposta: sla("resp", answered),
    efetividade: {
      pct: s.ratios.ef,
      horas_apontadas: Math.round(s.hours),
      horas_disponiveis: Math.round(s.available),
    },
    csat: {
      pct: s.ratios.csat,
      respostas: s.csat.length,
      nota_media: s.csat.length
        ? Number((s.csat.reduce((sum, r) => sum + r.nota, 0) / s.csat.length).toFixed(2))
        : null,
      por_nota: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, s.csat.filter((r) => r.nota === n).length])),
    },
    resolucao_por_agente_total: {
      resolvidos: group(s.done, "responsavel").reduce((a, [, r]) => a + r.length, 0),
      aceitos_pelo_cliente: count("cliente"),
      fechados_pelo_sistema: count("sistema"),
      fechados_pela_equipe: count("equipe"),
      aguardando_aceite: count("aguardando"),
      reabertos_pelo_cliente: s.reopen.filter((r) => r.por === "cliente").length,
      reabertos_pelo_agente: s.reopen.filter((r) => r.por === "agente").length,
    },
    backlog: {
      total: s.back.length,
      com_suporte: s.support.length,
      com_cliente: s.back.filter((t) => t.controle === "Cliente").length,
      periodo_anterior: p.back.length,
      suporte_acima_30_dias: s.old.length,
      suporte_acima_30_dias_pct: s.ratios.aging,
      suporte_idade_mediana: s.median,
      suporte_mais_antigo_dias: s.support.at(-1)?.idade ?? null,
      faixas: ages.map((faixa, i) => {
        const rows = s.back.filter((t) => ageIndex(t) === i),
          suporte = rows.filter((r) => r.controle === "Suporte").length;
        return { faixa, suporte, cliente: rows.length - suporte, total: rows.length };
      }),
    },
  };
  let pass = true;
  for (const [key, value] of Object.entries(actual))
    try {
      assert.deepEqual(value, c[key]);
    } catch (e) {
      pass = false;
      failures++;
      console.error(c.cenario, key, e.message.slice(0, 450));
    }
  console.log(
    c.cenario,
    pass ? "OK" : "Divergente",
    ...["abertos", "resolvidos"].map((k) => c[k] + "/" + actual[k]),
    c.backlog.total + "/" + s.back.length,
  );
}
if (failures) process.exitCode = 1;

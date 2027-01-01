import test from "node:test";
import assert from "node:assert/strict";
import {
  indicatorOptions,
  operationalRows,
  personLabels,
  matches,
  selectableOwner,
} from "../src/pages/indicators/filterOptions.ts";
import { initial, interval } from "../src/pages/indicators/model.ts";

const ticket = { conta_indicador: true, ticket: "42", cliente: "COAP", equipe: "N1", responsavel: "João" };

test("pessoas fora da equipe não reaparecem pela autoria de apontamentos e o histórico é preservado", () => {
  const names = [" Dayane Lemos Silva ", "GLAYCON BRENNER CUNHA SOARES REIS", "João Victor Garcia e Silva"];
  const tickets = [ticket, ...names.map((responsavel) => ({ ...ticket, responsavel }))];
  const feed = { tickets, apont_ticket: [...names, "Ana"].map((pessoa) => ({ pessoa })) };
  assert.deepEqual(indicatorOptions(feed).responsavel, ["Ana", "João"]);
  assert.equal(feed.tickets.length, 4);
  assert.ok(selectableOwner("João Victor"));
  assert.ok(!selectableOwner("JOAO  VICTOR GARCIA E SILVA"));
});

test("carteira e indicadores conciliam identificadores e mantêm filtros combinados", () => {
  const [mapped, fallback] = operationalRows(
    [
      { movideskId: 42, client: "COAP - MT", ownerTeam: "Suporte", owner: "JOAO" },
      { movideskId: 10, client: "Cliente", team: "N1" },
    ],
    { tickets: [ticket] },
  );
  const filters = { cliente: ["COAP", "Cliente"], equipe: ["N1"], responsavel: ["João"] };
  assert.ok(matches(mapped, filters));
  assert.ok(!matches(fallback, filters));
  assert.ok(matches(fallback, { ...filters, responsavel: [] }));
  assert.ok(!matches(mapped, { ...filters, equipe: ["N2"] }));
});

test("semanas parciais comparam os mesmos dias e a semana passada termina no domingo", () => {
  const ranges = (period) => interval("2026-12-31", { ...initial, period });
  assert.deepEqual(ranges("week").current, { from: "2026-12-28", to: "2026-12-31" });
  assert.deepEqual(ranges("week").previous, { from: "2026-12-21", to: "2026-12-24" });
  assert.deepEqual(ranges("lastWeek").current, { from: "2026-12-21", to: "2026-12-27" });
  assert.deepEqual(ranges("mes").previous, { from: "2026-11-01", to: "2026-11-30" });
});

test("nomes curtos preservam acentos e distinguem pessoas com mesmo nome e sobrenome", () => {
  const names = [
    "JOÃO DE SÁ",
    "Ana Luiza Costa",
    "Ana Maria Costa",
    "Agente 01",
    "Sem responsável",
    "JOÃO DE SÁ",
  ];
  const labels = personLabels(names);
  assert.deepEqual(
    [...labels.values()],
    ["João Sá", "Ana Luiza Costa", "Ana Maria Costa", "Agente 01", "Sem responsável"],
  );
});

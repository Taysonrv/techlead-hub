import test from "node:test";
import assert from "node:assert/strict";
import { parseSchedule, withForecasts, emptyAllocation } from "../src/pages/implementation/goLive.ts";

const config = { projects: [{ client: "Projeto A", forecast: "", live: "" }] };
const row = { ...emptyAllocation, projeto: "Exemplo", produto: "SIMER", previsao: "01/03/2027", vinculo: "Projeto A" };
const json = (...alocacoes) => JSON.stringify({ formato: "hub-go-live-v1", alocacoes });

test("reimportação atualiza a frente correta e mantém outras alocações", () => {
  const schedule = parseSchedule(json(row, { ...row, produto: "AGROSYS" }), config);
  const result = parseSchedule(json({ ...row, apoio: "Pessoa A" }), { ...config, schedule });
  assert.equal(result.length, 2);
  assert.equal(result[0].apoio, "Pessoa A");
  assert.equal(result[1].vinculo, "");
  assert.equal(result[1].apoio, "");
  assert.equal(parseSchedule(json({ ...row, vinculo: "Ausente" }), config)[0].vinculo, "");
});
test("uma previsão só preenche uma data em branco com mês, dia e ano do SIMER", () => {
  assert.deepEqual(withForecasts(config, [row]), [{ ...config.projects[0], forecast: "2027-03-01" }]);
  for (const patch of [{ previsao: "01/03" }, { produto: "AGROSYS" }, { vinculo: "" }])
    assert.deepEqual(withForecasts(config, [{ ...row, ...patch }]), config.projects);
  for (const patch of [{ live: "2026-03-01" }, { forecast: "2027-01-15" }]) {
    const projects = [{ ...config.projects[0], ...patch }];
    assert.deepEqual(withForecasts({ projects }, [row]), projects);
  }
});
test("recusa arquivos incompatíveis e frentes duplicadas", () => {
  for (const file of [json(row, row), "[]", json({}), json({ ...row, apoio: 1 }), json({ ...row, modalidade: "inexistente" })])
    assert.throws(() => parseSchedule(file, config));
});

test("escala anterior e nova grafia da Coopermutum identificam um projeto com duas frentes", () => {
  const projects = [{ client: "COOPERMUTUM", forecast: "", live: "" }];
  const old = { ...row, projeto: "COPERMUTUM", vinculo: "" };
  const other = { ...old, produto: "AGROSYS" };
  const rows = parseSchedule(json(old, other), { projects });
  assert.deepEqual(rows.map(a => a.vinculo), ["COOPERMUTUM", ""]);
  assert.equal(withForecasts({ projects }, rows)[0].forecast, "2027-03-01");
  const updated = parseSchedule(json({ ...old, projeto: "Coopermutum" }), { projects, schedule: [old, other] });
  assert.equal(updated.length, 2);
  assert.equal(updated[0].vinculo, "COOPERMUTUM");
  assert.equal(updated[1].vinculo, "");
});

test("escala DEX antiga vincula uma vez ao projeto SIMER sem converter a data parcial", () => {
  const config = { projects: [{client:"DEX SEEDS",forecast:"",live:""}] };
  const dex = {...row,projeto:"DEX",produto:"A confirmar",previsao:"16/12",vinculo:""};
  const schedule = parseSchedule(json(dex),config);
  assert.equal(schedule[0].vinculo,"DEX SEEDS");
  assert.equal(withForecasts(config,schedule)[0].forecast,"");
  assert.equal(parseSchedule(json(dex),{...config,schedule}).length,1);
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TableCell, TableRow } from "@mui/material";
import ts from "typescript";

const read = file => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
const compile = file => ts.transpileModule(read(file), {
  compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/from "(?!\.)([^"]+)"/g, (_, dependency) => "from " + JSON.stringify(import.meta.resolve(dependency)));
const url = code => "data:text/javascript," + encodeURIComponent(code);
const { AnalystTable, AnalystIdentity } = await import(url(compile("components/AnalystTable.tsx")
  .replace('"../config/supportAnalysts"', JSON.stringify(url(compile("config/supportAnalysts.ts"))))));
const { CorrectionTaskTable } = await import(url(compile("components/CorrectionTaskTable.tsx")
  .replace('import "./CorrectionTaskTable.css";', "")));
const h = React.createElement;
const inert = () => {};

test("as três tabelas dimensionam o nome e preservam todos os squads em uma única linha de dados", () => {
  const teams = ["SUPORTE SIMER | N2", "SUPORTE SIMER | LEGISLAÇÃO | N3", "SUPORTE SIMER | BDS"];
  for (const [view, count] of [["hours", 7], ["performance", 13], ["productivity", 11]]) {
    const html = renderToStaticMarkup(h(AnalystTable, { view },
      h(TableRow, null, h(AnalystIdentity, { name: "ALAN KARDEK DA SILVA BARROS NETO", teams: view === "performance" ? teams : undefined, onOpen: inert }),
        ...Array.from({ length: count - 1 }, (_, i) => h(TableCell, { key: i }, i)))));
    assert.equal(html.match(/scope="col"/g)?.length, count);
    assert.equal(html.match(/scope="row"/g)?.length, 1);
    assert.ok(html.includes("Alan Kardek da Silva Barros Neto"));
    assert.ok(html.includes("table-layout:fixed") && html.includes("@container"));
    if (view === "performance") {
      assert.ok(html.includes("<summary>3 squads</summary>"));
      for (const name of teams) assert.ok(html.includes(name));
      assert.ok(html.includes("Risco Azure"));
    }
  }
});

const task = {
  id: 27942, title: "Lentidão na pesquisa Global de Central de Pedidos de Venda",
  client: "BOM JESUS COOPERATIVA AGROINDUSTRIAL - LAPA-PR", createdBy: "Tayson Araujo",
  assignedTo: "Emerson Massochim", remoteUrl: "https://example.org/task/27942",
  status: "Concluído", urgency: "Alta", prioritized: false,
  createdAt: "2026-11-05T20:16:00Z", lastStateChangedAt: null, terminalAt: "2026-12-01T12:39:00Z",
};
const tasks = rows => renderToStaticMarkup(h(CorrectionTaskTable, { rows, onInspect: inert, onOpen: inert }));

test("ID, link do Azure, cliente, datas de São Paulo e responsáveis aparecem na task", () => {
  const html = tasks([task]);
  assert.ok(html.includes('href="' + task.remoteUrl + '"'));
  assert.ok(html.includes(">27942<"));
  for (const value of [task.client, task.title, task.createdBy, task.assignedTo, "05/11/2026", "17:16", "01/12/2026", "09:39", "Não priorizada"]) {
    assert.ok(html.includes(value), value);
  }
  assert.equal(html.match(/scope="col"/g)?.length, 9);
  assert.equal(html.match(/data-label=/g)?.length, 7);
});

test("task em andamento usa o acesso interno e não exibe uma data de encerramento", () => {
  const html = tasks([{ ...task, remoteUrl: null, status: "Desenvolvimento", prioritized: true }]);
  assert.ok(html.includes('aria-label="Abrir task 27942"'));
  assert.ok(!html.includes(task.remoteUrl) && !html.includes("01/12/2026"));
  assert.ok(html.includes("Priorizada"));
  assert.ok(tasks([]).includes("Nenhuma task encontrada"));
});

test("menu de Análises mantém as duas permissões individuais e substitui Cadastros", () => {
  const source = read("components/Sidebar.tsx");
  const menu = source.slice(source.indexOf("const analysisMenu"), source.indexOf("const developmentMenu"));
  assert.match(menu, /canAccess\("analysts"\).*"\/analistas"/);
  assert.match(menu, /canAccess\("clients"\).*"\/clientes"/);
  assert.doesNotMatch(source, /registrationMenu|title="Cadastros"/);
});

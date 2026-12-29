import assert from "node:assert/strict";
import test from "node:test";
import { taskPublication } from "../src/services/KnownProblemSync";
import { problemResult, problemTerms } from "../src/services/KnownProblemSearch";

const now = new Date("2026-12-28T10:00:00Z");
const task: Parameters<typeof taskPublication>[0] = {
  id: 121,
  client: "COAP - SORRISO-MT",
  workItemType: "Correção Clientes",
  state: "Ativa",
  title: "Importação AgriQ",
  module: "Insumos",
  process: "Cadastro",
  criticality: "Crítica",
  description: "<p>Falha de comunicação.</p>",
  workaround: "<div>Revisar o cadastro.</div>",
  technicalSolution: null,
  tags: null,
  movideskTicket: 859043,
  registeredVersion: "7.19.1",
  deliveredVersion: null,
  azureCreatedAt: now,
  azureChangedAt: now,
  updatedAt: now,
};
const ticket = { movideskId: 859043, subject: "Importar produtos", client: task.client, taskNumber: 121 };

test("a tarefa gera conhecimento pesquisável sem promover o paliativo a solução", () => {
  const record = taskPublication(task, ticket)!;
  assert.equal(record.severity, "CRITICA");
  assert.equal(record.status, "CORRECAO_ANDAMENTO");
  assert.equal(record.ticket, "859043");
  assert.equal(record.symptom, "Falha de comunicação. · Importar produtos");
  assert.equal(record.workaround, "Revisar o cadastro.");
  assert.equal(record.solution, "");
  assert.equal(record.service, "Insumos › Cadastro");
});

test("tarefas concluídas usam a solução e versão entregues, cancelamentos ficam fora", () => {
  const record = taskPublication({
    ...task,
    state: "Concluído",
    technicalSolution: "<p>Ajuste no filtro</p>",
    deliveredVersion: "7.19.2",
  })!;
  assert.equal(record.solution, "Ajuste no filtro");
  assert.equal(record.version, "7.19.2");
  assert.equal(record.status, "RESOLVIDO");
  assert.equal(taskPublication({ ...task, state: "Cancelado" }), null);
  assert.equal(taskPublication({ ...task, workItemType: "APOIO" })?.status, "INVESTIGANDO");
  assert.equal(taskPublication({ ...task, workItemType: "Evolução" })?.status, "INVESTIGANDO");
});

test("não transfere dados de outro cliente nem expõe credenciais do relato", () => {
  const record = taskPublication(
    { ...task, description: "<p>Senha: exemplo</p>", technicalSolution: "token=teste" },
    { ...ticket, client: "Fora da carteira" },
  )!;
  assert.equal(record.symptom, task.title);
  assert.equal(record.ticket, null);
  assert.equal(record.solution, "");
  assert.equal(taskPublication({ ...task, client: "Fora da carteira" }), null);
});

test("a pesquisa preserva versões e números, ignora acentos e termos repetidos", () => {
  assert.deepEqual(problemTerms("Importação de AGriQ, importação #859043"), ["importacao", "agriq", "859043"]);
  assert.deepEqual(problemTerms("versão 7.19.2"), ["versao", "7", "19", "2"]);
  assert.deepEqual(problemTerms("de / para"), []);
});

test("a busca global abre a publicação correta e identifica o que está pendente", () => {
  const item = problemResult({
    id: 67,
    title: task.title,
    client: task.client,
    azureWorkItem: "121",
    movideskTicket: "859043",
    pending: true,
    status: "RESOLVIDO",
    version: null,
    pinned: false,
    severity: "ALTA",
  });
  assert.equal(item.path, "/problemas-conhecidos?problem=67");
  assert.match(item.subtitle, /A revisar.*Tarefa concluída.*Tarefa #121.*Ticket #859043/);
});

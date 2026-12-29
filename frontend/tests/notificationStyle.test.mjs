import test from "node:test";
import assert from "node:assert/strict";
import { notificationStyle } from "../src/utils/notificationStyle.ts";

test("alertas críticos usam o mesmo sinal visual em tarefas e operação", () => {
  for (const dark of [true, false]) {
    const late = notificationStyle("OPERATION_ALERT", "Prazo vencido na sua operação", dark);
    assert.equal(late.urgent, true);
    assert.equal(late.key, "CRITICAL");
    assert.equal(late.color, notificationStyle("AZURE_UPDATED", "Implantação · Tarefa bloqueada", dark).color);
    assert.notEqual(late.color, notificationStyle("OPERATION_ALERT", "SLA próximo do vencimento", dark).color);
    assert.equal(notificationStyle("OPERATION_ALERT", "Atendimento resolvido", dark).key, "AZURE_COMPLETED");
  }
});

test("chat, agenda, conclusão, atualização, conhecimento e falhas têm identificação própria nos dois temas", () => {
  const kinds = ["CHAT_MESSAGE", "MEETING_REMINDER", "AZURE_COMPLETED", "AZURE_UPDATED", "KNOWN_PROBLEM", "ERROR"];
  for (const dark of [true, false]) {
    const styles = kinds.map(kind => notificationStyle(kind, "", dark));
    assert.equal(new Set(styles.map(s => s.color)).size, kinds.length);
    assert.equal(new Set(styles.map(s => s.label)).size, kinds.length);
    assert.equal(notificationStyle("KNOWN_PROBLEM", "Relatório de vencidos", dark).urgent, false);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { validDeliveryCursor } from "../src/services/ChatService";

test("o chat aceita a leitura inicial e retoma os eventos com o ID decimal do PostgreSQL", () => {
  for (const cursor of ["0", "1", "12145", "9007199254740993", "9223372036854775807"])
    assert.equal(validDeliveryCursor(cursor), true);
  for (const cursor of [null, undefined, 0, "", "1.2", "1a", "\\d", "-1", " 0", "9223372036854775808"])
    assert.equal(validDeliveryCursor(cursor), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { canAccessRoutine, canConfigureImplementation, isImplementationWorkspace } from "../src/utils/routineAccess.ts";

test("gestão permanece oculta para analistas mesmo com uma lista de permissões antiga",()=>{
  const user={role:"ANALISTA",permissions:["dashboard","management","technical-leadership","coordination"]};
  for(const key of user.permissions.slice(1))assert.equal(canAccessRoutine(user,key),false);
  assert.equal(canAccessRoutine(user,"dashboard"),true);
  assert.equal(canAccessRoutine({role:"COORDENADOR"},"management"),true);
});

test("liderança de implantação administra sua carteira sem permissão administrativa",()=>{
  for(const role of ["implementation-consultant","implementation-lead"]){
    const user={role:"ANALISTA",permissions:[role]};
    assert.ok(isImplementationWorkspace(user));
    assert.ok(canAccessRoutine(user,"knowledge"));
    assert.equal(canConfigureImplementation(user),role==="implementation-lead");
    assert.equal(canAccessRoutine(user,"management"),false);
  }
});

const defaultRoutinePermissions = [
  "dashboard", "tickets", "my-operation", "known-problems", "attention", "data-quality", "clients",
  "simer-map", "performance", "reports", "corrections", "evolutions", "support", "versions", "knowledge",
];

type RoutineUser = { role: string; permissions?: string[] | null };

export function isImplementationWorkspace(user?: RoutineUser | null) {
  return !!user && user.role !== "ADMIN" &&
    !!user.permissions?.some(p => p === "implementation-lead" || p === "implementation-consultant");
}

export function canConfigureImplementation(user?: RoutineUser | null) {
  return !!user && (user.role === "ADMIN" || (!user.permissions?.includes("implementation-consultant") &&
    (user.role === "COORDENADOR" || user.permissions?.includes("implementation-lead") === true)));
}

export function canAccessRoutine(user: RoutineUser, permission: string) {
  if (permission === "implementation") {
    return user.role === "ADMIN" || user.role === "COORDENADOR" || isImplementationWorkspace(user);
  }
  if (user.role === "ADMIN" || permission==="knowledge") return true;
  if(permission==="management" || permission==="coordination")
    return user.role==="COORDENADOR" && !isImplementationWorkspace(user) && (!Array.isArray(user.permissions)
      || user.permissions.includes("coordination") || (permission==="management" && user.permissions.includes("dashboard")));
  if(permission==="technical-leadership" && user.role!=="COORDENADOR") return false;
  if (Array.isArray(user.permissions)) return user.permissions.includes(permission);
  return (user.role === "COORDENADOR" && !["coordination", "technical-leadership"].includes(permission))
    || defaultRoutinePermissions.includes(permission);
}

export function analysisPortfolio(user: RoutineUser | null | undefined, requested: string | null) {
  const dedicated = isImplementationWorkspace(user);
  const implementation = canConfigureImplementation(user);
  const production = !dedicated || user?.permissions?.includes("implementation-production") === true;
  const phase = implementation && (requested === "implantacao" || (dedicated && (!production || requested !== "producao")))
    ? "implementation" : "production";
  const scoped = dedicated || phase === "implementation";
  return {phase, scoped, switchable:implementation && production, dedicated,
    label:phase==="implementation"?"Implantação":"Produção",
    endpoint:scoped?"/implementation/analytics/"+phase:""} as const;
}

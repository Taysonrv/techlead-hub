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
  if (user.role === "ADMIN") return true;
  if (Array.isArray(user.permissions)) return user.permissions.includes(permission);
  return (user.role === "COORDENADOR" && !["coordination", "technical-leadership"].includes(permission))
    || defaultRoutinePermissions.includes(permission);
}

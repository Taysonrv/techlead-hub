const defaultRoutinePermissions = [
  "dashboard", "tickets", "my-operation", "known-problems", "attention", "data-quality", "clients",
  "simer-map", "performance", "reports", "corrections", "evolutions", "support", "versions", "knowledge",
];

export function canAccessRoutine(user: { role: string; permissions?: string[] | null }, permission: string) {
  if (user.role === "ADMIN") return true;
  if (Array.isArray(user.permissions)) return user.permissions.includes(permission);
  return (user.role === "COORDENADOR" && !["coordination", "technical-leadership"].includes(permission))
    || defaultRoutinePermissions.includes(permission);
}

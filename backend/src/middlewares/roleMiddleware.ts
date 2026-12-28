import type { NextFunction, Response } from "express";
import type {
  AuthenticatedRequest,
  AuthenticatedUserRole,
} from "./authMiddleware";

export function requireRoles(
  ...allowedRoles: AuthenticatedUserRole[]
) {
  const allowed = new Set(allowedRoles);

  return (
    request: AuthenticatedRequest,
    response: Response,
    next: NextFunction,
  ) => {
    const role = request.auth?.role;

    if (!role) {
      return response.status(401).json({
        message: "Autenticação necessária.",
      });
    }

    if (!allowed.has(role)) {
      return response.status(403).json({
        message: "Você não possui permissão para executar esta operação.",
      });
    }

    return next();
  };
}


const DEFAULT_ANALYST_PERMISSIONS = new Set([
  "dashboard","tickets","my-operation","known-problems","attention","data-quality","clients",
  "simer-map","performance","reports","corrections","evolutions","support","versions","knowledge",
]);

export function canAccessRoutine(
  { role, permissions }: { role: AuthenticatedUserRole; permissions: unknown },
  permission: string,
) {
  if (role === "ADMIN" || permission==="knowledge") return true;
  if (permission==="management" || permission==="coordination")
    return role==="COORDENADOR" && (!Array.isArray(permissions) || permissions.includes("coordination") ||
      (permission==="management" && permissions.includes("dashboard")));
  if(permission==="technical-leadership" && role!=="COORDENADOR") return false;
  return Array.isArray(permissions)
    ? permissions.includes(permission)
    : (role === "COORDENADOR" && !["coordination", "technical-leadership"].includes(permission))
      || DEFAULT_ANALYST_PERMISSIONS.has(permission);
}

export function requirePermission(permission: string) {
  return (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    const auth = request.auth;
    if (!auth) return response.status(401).json({ message: "Autenticação necessária." });
    if (!canAccessRoutine(auth, permission)) {
      return response.status(403).json({
        message: "Você não possui permissão para acessar esta rotina.",
        permission,
      });
    }
    return next();
  };
}

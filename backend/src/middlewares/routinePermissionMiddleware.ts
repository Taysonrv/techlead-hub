import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "./authMiddleware";

import { canAccessRoutine } from "./roleMiddleware";

export function hasRoutinePermission(request: AuthenticatedRequest, permission: string) {
  return !!request.auth && canAccessRoutine(request.auth,permission);
}

export function requireAnyPermission(...permissions: string[]) {
  return (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    if (!request.auth) return response.status(401).json({ message: "Autenticação necessária." });
    if (permissions.some((permission) => hasRoutinePermission(request, permission))) return next();
    return response.status(403).json({
      message: "Você não possui permissão para acessar esta rotina. Procure um administrador para solicitar a liberação do acesso.",
      permissions,
    });
  };
}

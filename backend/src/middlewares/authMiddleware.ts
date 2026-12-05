import type {
  NextFunction,
  Request,
  Response,
} from "express";

import {
  prisma,
  ensureDatabaseAvailable,
  reportDatabaseFailure,
} from "../database/prisma";

import {
  hashSessionToken,
  verifyAccessToken,
} from "../utils/auth";

/* =========================================================
   TIPOS
========================================================= */

export type AuthenticatedUserRole =
  | "ADMIN"
  | "COORDENADOR"
  | "ANALISTA";

export type AuthenticatedRequest =
  Request & {
    auth?: {
      userId: number;

      sessionToken: string;
      sessionId: number;
      clientType: string;

      username: string;

      role:
        AuthenticatedUserRole;

      permissions:
        string[] | null;
    };
  };

/* =========================================================
   RESPOSTAS
========================================================= */

function unauthorized(
  response: Response,
  message =
    "Sessão expirada ou inválida."
) {
  return response
    .status(401)
    .json({
      message,
    });
}

/* =========================================================
   MIDDLEWARE DE AUTENTICAÇÃO
========================================================= */

export async function authMiddleware(
  request:
    AuthenticatedRequest,

  response:
    Response,

  next:
    NextFunction
) {
  try {
    if (!(await ensureDatabaseAvailable())) {
      return response.status(503).json({ message: "Banco de dados temporariamente indisponível. Tente novamente em instantes." });
    }
    /* =====================================================
       AUTHORIZATION HEADER
    ===================================================== */

    const authorization =
      request.headers
        .authorization;

    if (!authorization) {
      return unauthorized(
        response,
        "Autenticação necessária."
      );
    }

    /*
     * Aceita somente:
     *
     * Authorization: Bearer <token>
     */

    const match =
      authorization.match(
        /^Bearer\s+(.+)$/i
      );

    const token =
      match?.[1]?.trim();

    if (!token) {
      return unauthorized(
        response,
        "Token de autenticação inválido."
      );
    }

    /* =====================================================
       JWT
    ===================================================== */

    const payload =
      verifyAccessToken(
        token
      );

    const userId =
      Number(
        payload.sub
      );

    if (
      !Number.isSafeInteger(
        userId
      ) ||
      userId <= 0
    ) {
      return unauthorized(
        response,
        "Token de autenticação inválido."
      );
    }

    /*
     * sid representa a sessão persistida no banco.
     *
     * Não basta possuir um JWT válido. A sessão também
     * precisa continuar válida no PostgreSQL.
     */

    if (
      typeof payload.sid !==
        "string" ||
      !payload.sid.trim()
    ) {
      return unauthorized(
        response,
        "Token de autenticação inválido."
      );
    }

    /* =====================================================
       SESSÃO + ESTADO ATUAL DO USUÁRIO
    ===================================================== */

    const tokenHash =
      hashSessionToken(
        payload.sid
      );

    const session =
      await prisma.userSession.findUnique({
        where: {
          tokenHash,
        },

        select: {
          userId: true,
          id: true,

          revokedAt: true,

          expiresAt: true,
          lastActivityAt: true,
          clientType: true,

          user: {
            select: {
              id: true,

              username: true,

              role: true,

              permissions: true,

              active: true,

              approvalStatus:
                true,
            },
          },
        },
      });

    if (!session) {
      return unauthorized(
        response
      );
    }

    /* =====================================================
       CONSISTÊNCIA JWT x SESSÃO
    ===================================================== */

    if (
      session.userId !==
        userId ||
      session.user.id !==
        userId
    ) {
      return unauthorized(
        response
      );
    }

    /* =====================================================
       SESSÃO REVOGADA
    ===================================================== */

    if (
      session.revokedAt
    ) {
      return unauthorized(
        response
      );
    }

    /* =====================================================
       EXPIRAÇÃO
    ===================================================== */

    const now =
      new Date();

    if (
      session.expiresAt <=
      now
    ) {
      return unauthorized(
        response
      );
    }

    const configuredIdleTimeoutMs = Number(process.env.SESSION_IDLE_TIMEOUT_MS ?? 8 * 60 * 60 * 1_000);
    const idleTimeoutMs = Number.isFinite(configuredIdleTimeoutMs) && configuredIdleTimeoutMs >= 60_000
      ? configuredIdleTimeoutMs
      : 8 * 60 * 60 * 1_000;
    if (session.lastActivityAt.getTime() <= now.getTime() - idleTimeoutMs) {
      await prisma.userSession.update({ where: { id: session.id }, data: { revokedAt: now } });
      return unauthorized(response, "Sessão encerrada por inatividade.");
    }

    /* =====================================================
       USUÁRIO ATIVO
    ===================================================== */

    if (
      !session.user.active
    ) {
      return unauthorized(
        response
      );
    }

    /* =====================================================
       APROVAÇÃO ADMINISTRATIVA
    ===================================================== */

    if (
      session.user
        .approvalStatus !==
      "APPROVED"
    ) {
      return unauthorized(
        response
      );
    }

    /* =====================================================
       REQUEST AUTENTICADA

       O perfil é obtido do banco e não do JWT.

       Assim, uma eventual mudança de perfil passa a valer
       imediatamente para a sessão existente.
    ===================================================== */

    const activityUpdateIntervalMs = Number(process.env.SESSION_ACTIVITY_UPDATE_INTERVAL_MS ?? 60_000);
    if (session.lastActivityAt.getTime() <= now.getTime() - activityUpdateIntervalMs) {
      void prisma.userSession.update({
        where: { id: session.id },
        data: { lastActivityAt: now },
      }).catch((error) => console.warn("[auth] Não foi possível atualizar a atividade da sessão:", error));
    }

    request.auth = {
      userId,

      sessionToken:
        payload.sid,
      sessionId: session.id,
      clientType: session.clientType,

      username:
        session.user
          .username,

      role:
        session.user.role,

      permissions:
        Array.isArray(session.user.permissions)
          ? session.user.permissions.filter((item): item is string => typeof item === "string")
          : null,
    };

    return next();
  } catch (error) {
    if (reportDatabaseFailure(error)) {
      return response.status(503).json({ message: "Banco de dados temporariamente indisponível. Tente novamente em instantes." });
    }
    /*
     * Não expomos detalhes de JWT ou sessão para o cliente.
     */
    return unauthorized(response);
  }
}

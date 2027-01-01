import { movideskPosition } from "../services/SupportIndicatorsService";
import { backlogSpans, canceled, norm, resolvedWhere, supportMetrics, terminal } from "../domain/SupportMetrics";
import { supportCustomer, supportCustomers } from "../domain/OperationalScope";
import { isEvolution, withDeliveryScope } from "../domain/AzureDelivery";
import { operationalRisk } from "../domain/OperationalRisk";
import { qualityTicketOpen } from "../domain/OperationalQualityEvidence";
import { scopedTicketWhere, scopedAzureWhere, parsePortfolio, movideskDashboardScope } from "../domain/OperationalScope";
import type {
  Request,
  Response,
} from "express";

import { Prisma } from "@prisma/client";

import { prisma } from "../database/prisma";
import { analyzeMovideskPayload } from "../services/MovideskPayloadAnalytics";

import {
  ticketOperationalScope,

} from "../domain/OperationalScope";

export class DashboardController {
  /* =========================================================
     RESUMO
  ========================================================= */

  async summary(
    req: Request,
    res: Response
  ) {
    try {
      const period =
        getPeriod(req);

      const snapshotWhere =
        await getLatestSnapshotWhere();

      const createdDateWhere =
        period
          ? {
              createdDate: {
                gte: period.start,
                lt: period.end,
              },
            }
          : {};

      const dates = period ? { gte: period.start, lt: period.end } : { not: null };
      const resolvedDateWhere = resolvedWhere(dates);
      const closedDateWhere = { resolvedDate: dates, baseStatus: "Closed" };

      /*
       * IMPORTANTE:
       *
       * "Abertos", "Resolvidos" e "Fechados" são indicadores
       * de fluxo e possuem datas de referência diferentes:
       *
       * Abertos    -> createdDate
       * Resolvidos -> resolvedDate
       * Fechados   -> resolvedDate com status Fechado
       *
       * "Pendentes" considera tickets públicos atualmente abertos,
       * cuja criação ocorreu no período. "Backlog atual" é o estoque
       * público independentemente da data de abertura.
       */
      const [
        totalTickets,
        abertos,
        pendentes,
        backlogAtual,
        novos,
        emAtendimento,
        parados,
        resolvidos,
        fechados,
        criticos,
      ] = await Promise.all([
        prisma.ticket.count({
          where: dashboardWhere(snapshotWhere),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ...createdDateWhere,
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ticketType: 2,
            ...createdDateWhere,
            baseStatus: { in: ["New", "InAttendance", "Stopped"] },
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ticketType: 2,
            baseStatus: { in: ["New", "InAttendance", "Stopped"] },
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ticketType: 2,
            baseStatus: "New",
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ticketType: 2,
            baseStatus:
              "InAttendance",
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ticketType: 2,
            baseStatus:
              "Stopped",
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ...resolvedDateWhere,
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ...closedDateWhere,
          }),
        }),

        prisma.ticket.count({
          where: dashboardWhere({
            ...snapshotWhere,
            ticketType: 2,
            urgency: "Crítica",

            baseStatus: {
              in: [
                "New",
                "InAttendance",
                "Stopped",
              ],
            },
          }),
        }),
      ]);

      return res.json({
        totalTickets,

        /*
         * Fluxo do período selecionado.
         */
        abertos,
        resolvidos,
        fechados,

        /*
         * Pendentes públicos abertos no período e backlog público atual.
         */
        pendentes,
        backlogAtual,
        novos,
        emAtendimento,
        parados,
        criticos,

        period:
          period
            ? {
                start:
                  period.start,
                endExclusive:
                  period.end,
              }
            : null,
      });
    } catch (error) {
      console.error(
        "Erro ao gerar dashboard:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível gerar os indicadores.",
        });
    }
  }

  /* =========================================================
     CATEGORIAS
  ========================================================= */

  async categories(
    req: Request,
    res: Response
  ) {
    try {
      const snapshotWhere =
        await getLatestSnapshotWhere();

      const categories =
        await prisma.ticket.groupBy(
          {
            by: [
              "category",
            ],

            where: scopedTicketWhere(snapshotWhere),

            _count: {
              id: true,
            },

            orderBy: {
              _count: {
                id: "desc",
              },
            },
          }
        );

      const result =
        categories.map(
          (item) => ({
            category:
              item.category ??
              "Sem categoria",

            total:
              item._count.id,
          })
        );

      return res.json(
        result
      );
    } catch (error) {
      console.error(
        "Erro ao buscar tickets por categoria:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível gerar os indicadores por categoria.",
        });
    }
  }

  /* =========================================================
     CLASSIFICAÇÕES MOVIEDESK — CAUSA / MOTIVO
     Consulta server-side para não depender de cache ou transformação
     do snapshot utilizado pelos demais cards do Dashboard.
  ========================================================= */

  async classifications(req: Request, res: Response) {
    try {
      const period = getPeriod(req);
      const dateWhere = period
        ? { createdDate: { gte: period.start, lt: period.end } }
        : {};
      const scope = await getLatestSnapshotWhere();
      const rows = await prisma.ticket.findMany({
        where: scopedTicketWhere({
          ...scope,
          ...dateWhere,
          category: { in: ["Problema", "Dúvida", "Duvida"], mode: "insensitive" },
        }),
        select: { id: true, category: true, cause: true, reason: true, rawData: true },
      });
      const norm = (value?: string | null) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
      const canonicalCause = (value?: string | null) => {
        const v = norm(value);
        if (!v || v.includes("bug no produto / erp")) return null;
        if (v.includes("erro operacional")) return "Erro operacional";
        if (v.includes("configuracao")) return "Configuração";
        if (v.includes("nao identificada")) return "Não identificada";
        if (v.includes("resolvido pelo usuario")) return "Resolvido pelo usuário";
        if (v.includes("sefaz") || v.includes("aplicativo")) return "SEFAZ ou aplicativo de terceiros";
        return null;
      };
      const canonicalReason = (value?: string | null) => {
        const v = norm(value);
        if (v.includes("apoio processos operacionais")) return "Apoio processos operacionais";
        if (v.includes("configuracao")) return "Configuração";
        if (v.includes("duvida interna")) return "Dúvida interna";
        if (v.includes("inexperiencia do usuario")) return "Inexperiência do usuário";
        if (v.includes("informacao")) return "Informação";
        if (v.includes("integracao com terceiros")) return "Integração com terceiros";
        if (v.includes("priorizacao")) return "Priorização";
        return null;
      };
      const aggregate = (items: Array<{ id: number; label: string }>) => {
        const grouped = new Map<string, { label: string; total: number; ticketIds: number[] }>();
        for (const item of items) {
          const current = grouped.get(item.label) ?? { label: item.label, total: 0, ticketIds: [] };
          current.total += 1;
          current.ticketIds.push(item.id);
          grouped.set(item.label, current);
        }
        return [...grouped.values()].sort((a,b) => b.total - a.total);
      };
      const problemRows = rows.filter((row) => norm(row.category) === "problema");
      const doubtRows = rows.filter((row) => norm(row.category) === "duvida");
      const causes = aggregate(problemRows.flatMap((row) => {
        const label = canonicalCause(row.cause);
        return label ? [{ id: row.id, label }] : [];
      }));
      const reasons = aggregate(doubtRows.flatMap((row) => {
        const label = canonicalReason(row.reason);
        return label ? [{ id: row.id, label }] : [];
      }));
      return res.json({
        causes,
        reasons,
        diagnostics: {
          problemTotal: problemRows.length,
          problemClassified: causes.reduce((sum,item) => sum + item.total, 0),
          doubtTotal: doubtRows.length,
          doubtClassified: reasons.reduce((sum,item) => sum + item.total, 0),
          source: "official-fields-only",
        },
      });
    } catch (error) {
      console.error("Erro ao buscar classificações do Dashboard:", error);
      return res.status(500).json({ error: "Não foi possível carregar Causas e Motivos." });
    }
  }

  /* =========================================================
     PONTOS DE ATENÇÃO
  ========================================================= */

  async attention(
    req: Request,
    res: Response
  ) {
    try {
      const snapshotWhere =
        await getLatestSnapshotWhere();

      const tickets =
        await prisma.ticket.findMany(
          {
            where: scopedTicketWhere({
              ...snapshotWhere,
              baseStatus: {
                in: [
                  "New",
                  "InAttendance",
                  "Stopped",
                ],
              },
            }),

            omit: {
              rawData: true,
            },

            orderBy: {
              createdDate:
                "asc",
            },
          }
        );

      const now =
        new Date();

      const attentionTickets =
        tickets.map(
          (ticket) => {
            const ageHours =
              Math.max(
                0,
                Math.floor(
                  (now.getTime() -
                    ticket.createdDate.getTime()) /
                    (1000 *
                      60 *
                      60)
                )
              );

            const reasons:
              string[] = [];

            const urgency =
              normalize(
                ticket.urgency
              );

            if (
              urgency ===
              "critica"
            ) {
              reasons.push(
                "Urgência crítica"
              );
            }

            if (
              ticket.baseStatus ===
              "Stopped"
            ) {
              reasons.push(
                "Ticket parado"
              );
            }

            if (
              ageHours >= 48
            ) {
              reasons.push(
                "Aberto há mais de 48 horas"
              );
            }

            if (
              ticket.stoppedMinutes !==
                null &&
              ticket.stoppedMinutes >=
                1440
            ) {
              reasons.push(
                "Mais de 24 horas parado"
              );
            }

            if (
              !ticket.owner
            ) {
              reasons.push(
                "Sem responsável"
              );
            }

            const dueDateExpired =
              Boolean(
                ticket.dueDate &&
                ticket.dueDate.getTime() <
                  now.getTime()
              );

            if (dueDateExpired) {
              reasons.push(
                "Prazo vencido"
              );
            }

            const firstResponseExpired =
              Boolean(
                ticket.firstResponseDueDate &&
                !ticket.firstResponseDate &&
                ticket.firstResponseDueDate.getTime() <
                  now.getTime()
              );

            if (firstResponseExpired) {
              reasons.push(
                "Primeira resposta vencida"
              );
            }

            let level:
              | "baixo"
              | "medio"
              | "alto"
              | "critico" =
              "baixo";

            if (
              urgency ===
                "critica" ||
              firstResponseExpired
            ) {
              level =
                "critico";
            } else if (
              ticket.baseStatus ===
                "Stopped" ||
              ageHours >= 72 ||
              !ticket.owner ||
              dueDateExpired
            ) {
              level =
                "alto";
            } else if (
              ageHours >= 48
            ) {
              level =
                "medio";
            }

            return {
              id:
                ticket.id,

              movideskId:
                ticket.movideskId,

              protocol:
                ticket.protocol,

              subject:
                ticket.subject,

              client:
                ticket.client,

              contact:
                ticket.contact,

              owner:
                ticket.owner,

              team:
                ticket.ownerTeam,

              category:
                ticket.category,

              cause:
                ticket.cause,

              urgency:
                ticket.urgency,

              status:
                ticket.status,

              baseStatus:
                ticket.baseStatus,

              justification:
                ticket.justification,

              service:
                ticket.service,

              department:
                ticket.department,

              createdDate:
                ticket.createdDate,

              dueDate:
                ticket.dueDate,

              firstResponseDueDate:
                ticket.firstResponseDueDate,

              firstResponseDate:
                ticket.firstResponseDate,

              resolvedDate:
                ticket.resolvedDate,

              closedDate:
                ticket.closedDate,

              lifetimeMinutes:
                ticket.lifetimeMinutes,

              stoppedMinutes:
                ticket.stoppedMinutes,

              taskNumber:
                ticket.taskNumber,

              taskStatus:
                ticket.taskStatus,

              deliveredVersion:
                ticket.deliveredVersion,

              importSource:
                ticket.importSource,

              importedAt:
                ticket.importedAt,

              importBatch:
                ticket.importBatch,

              ageHours,

              level,

              reasons,
            };
          }
        );

      const filtered =
        attentionTickets
          .filter(
            (ticket) =>
              ticket.reasons.length >
              0
          )
          .sort(
            (a, b) => {
              const priority:
                Record<
                  string,
                  number
                > = {
                critico: 4,
                alto: 3,
                medio: 2,
                baixo: 1,
              };

              const levelDiff =
                (priority[
                  b.level
                ] ?? 0) -
                (priority[
                  a.level
                ] ?? 0);

              if (
                levelDiff !==
                0
              ) {
                return levelDiff;
              }

              return (
                b.ageHours -
                a.ageHours
              );
            }
          );

      const summary = {
        total:
          filtered.length,

        criticos:
          filtered.filter(
            (ticket) =>
              ticket.level ===
              "critico"
          ).length,

        altos:
          filtered.filter(
            (ticket) =>
              ticket.level ===
              "alto"
          ).length,

        medios:
          filtered.filter(
            (ticket) =>
              ticket.level ===
              "medio"
          ).length,
      };

      return res.json({
        summary,

        tickets:
          filtered,
      });
    } catch (error) {
      console.error(
        "Erro ao gerar pontos de atenção:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível gerar os pontos de atenção.",
        });
    }
  }

  /* =========================================================
     RESPONSÁVEIS
  ========================================================= */

  async owners(
    req: Request,
    res: Response
  ) {
    try {
      const snapshotWhere =
        await getLatestSnapshotWhere();

      const owners =
        await prisma.ticket.groupBy(
          {
            by: [
              "owner",
            ],

            where: scopedTicketWhere(snapshotWhere),

            _count: {
              id: true,
            },

            orderBy: {
              _count: {
                id: "desc",
              },
            },
          }
        );

      const result =
        owners.map(
          (item) => ({
            owner:
              item.owner ??
              "Sem responsável",

            total:
              item._count.id,
          })
        );

      return res.json(
        result
      );
    } catch (error) {
      console.error(
        "Erro ao buscar tickets por responsável:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível gerar os indicadores por responsável.",
        });
    }
  }

  /* =========================================================
     CLIENTES
  ========================================================= */

  async clients(
    req: Request,
    res: Response
  ) {
    try {
      const snapshotWhere =
        await getLatestSnapshotWhere();

      const clients =
        await prisma.ticket.groupBy(
          {
            by: [
              "client",
            ],

            where: scopedTicketWhere(snapshotWhere),

            _count: {
              id: true,
            },

            orderBy: {
              _count: {
                id: "desc",
              },
            },
          }
        );

      const result =
        clients.map(
          (item) => ({
            client:
              item.client ??
              "Sem cliente",

            total:
              item._count.id,
          })
        );

      return res.json(
        result
      );
    } catch (error) {
      console.error(
        "Erro ao buscar tickets por cliente:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível gerar os indicadores por cliente.",
        });
    }
  }

  /* =========================================================
     TENDÊNCIA
  ========================================================= */

  async trends(
    req: Request,
    res: Response
  ) {
    try {
      const snapshotWhere =
        await getLatestSnapshotWhere();

      const tickets =
        await prisma.ticket.findMany(
          {
            where: scopedTicketWhere(snapshotWhere),

            select: {
              createdDate:
                true,
            },

            orderBy: {
              createdDate:
                "asc",
            },
          }
        );

      const grouped =
        tickets.reduce<
          Record<
            string,
            number
          >
        >(
          (
            acc,
            ticket
          ) => {
            const date =
              ticket.createdDate
                .toISOString()
                .slice(0, 10);

            acc[date] =
              (acc[date] ??
                0) + 1;

            return acc;
          },
          {}
        );

      const result =
        Object.entries(
          grouped
        ).map(
          ([
            date,
            total,
          ]) => ({
            date,
            total,
          })
        );

      return res.json(
        result
      );
    } catch (error) {
      console.error(
        "Erro ao gerar tendência:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível gerar a tendência de tickets.",
        });
    }
  }

  /* =========================================================
     PENDÊNCIAS / PONTOS DE ATENÇÃO - PAYLOAD ENXUTO

     A tela de Pendências não precisa carregar todo o histórico de tickets.
     Restringimos no banco aos atendimentos abertos e retornamos somente
     os campos utilizados pela análise de risco.
  ========================================================= */

  async pendingTickets(
    _req: Request,
    res: Response
  ) {
    try {
      const tickets = await prisma.ticket.findMany({
        where: scopedTicketWhere({
          OR: [{ baseStatus: { in: ["New", "InAttendance", "Stopped"] } }, { baseStatus: null }],
        }),
        select: {
          id: true, movideskId: true, protocol: true, subject: true,
          client: true, contact: true, owner: true, ownerTeam: true,
          category: true, cause: true, reason: true, causeDetail: true, urgency: true, status: true,
          baseStatus: true, justification: true, service: true,
          department: true, createdDate: true, dueDate: true, ticketType: true, reopenedDate: true,
          lastActionDate: true, lastUpdate: true, slaPaused: true, responseSlaIndicator: true,
          slaRealResponseDate: true, slaSolutionDueDate: true, slaResponseDueDate: true, stoppedWorkingMinutes: true,
          firstResponseDueDate: true, firstResponseDate: true,
          resolvedDate: true, closedDate: true, lifetimeMinutes: true,
          stoppedMinutes: true, taskNumber: true, taskStatus: true,
          deliveredVersion: true,
        },
        orderBy: { createdDate: "asc" },
      });

      const taskNumbers = Array.from(new Set(
        tickets.map((ticket) => ticket.taskNumber)
          .filter((value): value is number => typeof value === "number" && Number.isInteger(value) && value > 0)
      ));
      const movideskIds = tickets.map((ticket) => ticket.movideskId);

      const directAzure = taskNumbers.length || movideskIds.length
        ? await prisma.azureWorkItem.findMany({
            where: scopedAzureWhere({
              OR: [
                ...(taskNumbers.length ? [{ id: { in: taskNumbers } }] : []),
                ...(movideskIds.length ? [{ movideskTicket: { in: movideskIds } }] : []),
              ],
            }),
            select: {
              id: true, workItemType: true, iterationPath:true, title: true, state: true,
              assignedToName: true, client: true, criticality: true,
              module: true, process: true, movideskTicket: true,
              deliveredVersion: true, prioritized: true, blockedProcess: true,
              azureChangedAt: true, azureClosedAt: true, stateChangedAt: true, syncedAt: true,
            },
          })
        : [];

      const byId = new Map(directAzure.map((item) => [item.id, item]));
      const byMovidesk = new Map<number, (typeof directAzure)[number] | null>();
      for (const item of directAzure) {
        if (item.movideskTicket) byMovidesk.set(item.movideskTicket, byMovidesk.has(item.movideskTicket) ? null : item);
      }

      const now = new Date();
      return res.json(tickets.filter(qualityTicketOpen).map(ticket => {
        const reverse = byMovidesk.get(ticket.movideskId);
        const task = (ticket.taskNumber ? byId.get(ticket.taskNumber) : reverse) ?? null;
        return {
          ...ticket, team: ticket.ownerTeam, isWithSimer: true, azureWorkItem: task && withDeliveryScope(task),
          dueDate: isEvolution(ticket.category) ? null : ticket.slaSolutionDueDate ?? ticket.dueDate,
          ...(isEvolution(ticket.category)?{slaSolutionDueDate:null,slaPaused:false}:{}),
          firstResponseDueDate: ticket.slaResponseDueDate ?? ticket.firstResponseDueDate,
          firstResponseDate: ticket.slaRealResponseDate ?? ticket.firstResponseDate,
          riskEvidence: operationalRisk(ticket, task, !ticket.taskNumber && reverse === null, now),
        };
      }));
    } catch (error) {
      console.error("Erro ao buscar pendências:", error);
      return res.status(500).json({ error: "Não foi possível buscar as pendências." });
    }
  }

  /* =========================================================
     TODOS OS TICKETS

     id         = ID técnico do PostgreSQL
     movideskId = número real do chamado
  ========================================================= */

  async tickets(
    req: Request,
    res: Response
  ) {
    try {
      const phase = parsePortfolio(req.query.portfolio);
      if (!phase) return res.status(400).json({ error: "Carteira inválida." });

      const cutoff = phase === "production" ? (await movideskPosition()).position : null;
      const position = cutoff ?? new Date();
      const tickets = await prisma.ticket.findMany({
            where: cutoff ? scopedTicketWhere({ createdDate: { lte: cutoff } }) : movideskDashboardScope(phase),

            /* O payload completo é carregado somente no detalhe. */
            select: {
              id: true, movideskId: true, ticketType: true, protocol: true, subject: true,
              category: true, cause: true, reason: true, causeDetail: true, urgency: true, status: true,
              baseStatus: true, justification: true, client: true,
              contact: true, owner: true, ownerTeam: true, service: true,
              department: true, serviceFirstLevel: true,
              serviceSecondLevel: true, serviceThirdLevel: true,
              businessArea: true, createdDate: true, dueDate: true, slaSolutionDueDate: true, slaPaused: true,
              firstResponseDueDate: true, firstResponseDate: true,
              slaResponseDueDate: true, slaRealResponseDate: true,
              statusHistories: phase === "implementation" ? false : {
                select: { changedDate: true, status: true, justification: true },
                orderBy: [{ changedDate: "asc" }, { id: "asc" }],
              },
              resolvedDate: true, closedDate: true, canceledDate: true,
              reopenedDate: true, lastActionDate: true, lastUpdate: true,
              actionCount: true, resolvedInFirstCall: true,
              lifetimeMinutes: true, stoppedMinutes: true, taskNumber: true,
              taskStatus: true, taskTitle: true, taskType: true, taskUrl: true,
              registeredVersion: true, deliveredVersion: true,
              importSource: true, importedAt: true, importBatch: true,
            },

            orderBy: {
              createdDate:
                "desc",
            },
          }
        );

      /*
       * A relação canônica entre atendimento e Azure é:
       * Ticket.taskNumber === AzureWorkItem.id
       *
       * Carregamos todos os Work Items relacionados em uma única
       * consulta para evitar N+1 no frontend e no backend.
       */
      const taskNumbers =
        Array.from(
          new Set(
            tickets
              .map(
                (ticket) =>
                  ticket.taskNumber
              )
              .filter(
                (
                  taskNumber
                ): taskNumber is number =>
                  typeof taskNumber ===
                    "number" &&
                  Number.isInteger(
                    taskNumber
                  ) &&
                  taskNumber >
                    0
              )
          )
        );

      const ticketMovideskIds = tickets.map((ticket) => ticket.movideskId);
      const unlinkedMovideskIds = tickets.filter((ticket) => !ticket.taskNumber).map((ticket) => ticket.movideskId);
      const csatResponses = ticketMovideskIds.length ? await prisma.movideskSurveyResponse.findMany({
        where: { ticketId: { in: ticketMovideskIds }, type: 2 },
        orderBy: [{ ticketId: "asc" }, { responseDate: "desc" }],

        select: { ticketId:true, value:true, commentary:true, responseDate:true },
      }) : [];
      const surveys = new Map<number, { value: number; responseDate: Date }[]>();
      const csatByTicket = new Map<number, (typeof csatResponses)[number]>();
      for (const response of csatResponses) {
        if (response.ticketId && response.responseDate && response.value != null && response.value >= 1 && response.value <= 5 && (!cutoff || response.responseDate <= cutoff)) {
          const votes = surveys.get(response.ticketId) ?? [];
          votes.push({ value: response.value, responseDate: response.responseDate });
          surveys.set(response.ticketId, votes);
        }
        if (response.ticketId && !csatByTicket.has(response.ticketId)) csatByTicket.set(response.ticketId, response);
      }
      const azureWorkItems =
        taskNumbers.length > 0 || unlinkedMovideskIds.length > 0
          ? await prisma.azureWorkItem.findMany({
              where: scopedAzureWhere({
                OR: [
                  ...(taskNumbers.length ? [{ id: { in: taskNumbers } }] : []),
                  ...(unlinkedMovideskIds.length ? [{ movideskTicket: { in: unlinkedMovideskIds } }] : []),
                ],
              }, phase),
              select: {
                id:
                  true,
                workItemType:
                  true,
                iterationPath: true,
                title:
                  true,
                state:
                  true,
                assignedToName:
                  true,
                client:
                  true,
                criticality:
                  true,
                module:
                  true,
                process:
                  true,
                movideskTicket:
                  true,
                deliveredVersion:
                  true,
                prioritized:
                  true,
                blockedProcess:
                  true,
                azureChangedAt:
                  true,
                azureClosedAt:
                  true,
                stateChangedAt:
                  true,
                syncedAt:
                  true,
              },
            })
          : [];

      const azureById =
        new Map(
          azureWorkItems.map(withDeliveryScope).map(
            (workItem) => [
              workItem.id,
              workItem,
            ]
          )
        );
      const azureByMovideskId = new Map<number, (typeof azureWorkItems)[number]>();
      azureWorkItems.forEach((workItem) => {
        if (workItem.movideskTicket) azureByMovideskId.set(workItem.movideskTicket, withDeliveryScope(workItem));
      });

      const customers = supportCustomers();
      const result =
        tickets.map(
          (ticket) => {
            const support = phase === "production" || (phase === "all" && !!supportCustomer({ ...ticket, isDeleted: false }, customers));
            const state = norm(ticket.baseStatus || ticket.status);
            const categoryKey = normalize(ticket.category ?? "");
            const cause = categoryKey === "problema" ? ticket.cause ?? null : null;
            const reason = categoryKey === "duvida" ? ticket.reason ?? null : null;
            return ({
            /*
             * Nunca mais substituímos o ID técnico
             * pelo número do Movidesk.
             */

            id:
              ticket.id,

            movideskId:
              ticket.movideskId,

            ticketType:
              ticket.ticketType,

            protocol:
              ticket.protocol,

            /* Atendimento */

            subject:
              ticket.subject,

            category:
              ticket.category,

            cause,

            reason,

            causeDetail:
              ticket.causeDetail,

            urgency:
              ticket.urgency,

            status:
              ticket.status,

            baseStatus:
              ticket.baseStatus,

            justification:
              ticket.justification,

            /* Cliente */

            client:
              ticket.client,

            contact:
              ticket.contact,

            /* Responsável */

            owner:
              ticket.owner,

            team:
              ticket.ownerTeam,

            /*
             * Responsabilidade operacional atual. Este campo pertence ao
             * contrato do snapshot consumido pelo Dashboard.
             */
            isWithSimer:
              true,

            /* Produto / serviço */

            service:
              ticket.service,

            department:
              ticket.department,

            serviceFirstLevel:
              ticket.serviceFirstLevel,

            serviceSecondLevel:
              ticket.serviceSecondLevel,

            serviceThirdLevel:
              ticket.serviceThirdLevel,

            businessArea:
              ticket.businessArea,

            /* Datas */
            ...(support ? {
              supportMetrics: supportMetrics(ticket),
              supportSpans: backlogSpans(ticket.statusHistories ?? [], terminal(state) || canceled(state), position),
            } : {}),
            createdDate:
              ticket.createdDate,

            dueDate: categoryKey==="evolucao" ? null : support ? ticket.slaSolutionDueDate ?? ticket.dueDate : ticket.dueDate,
            slaSolutionDueDate: categoryKey==="evolucao" ? null : ticket.slaSolutionDueDate,
            slaPaused: categoryKey!=="evolucao" && ticket.slaPaused,

            firstResponseDueDate:
              support ? ticket.slaResponseDueDate : ticket.firstResponseDueDate,

            firstResponseDate:
              support ? ticket.slaRealResponseDate : ticket.firstResponseDate,

            resolvedDate:
              ticket.resolvedDate,

            closedDate:
              ticket.closedDate,

            canceledDate:
              ticket.canceledDate,

            reopenedDate:
              ticket.reopenedDate,

            lastActionDate:
              ticket.lastActionDate,

            lastUpdate:
              ticket.lastUpdate,

            actionCount:
              ticket.actionCount,

            resolvedInFirstCall:
              ticket.resolvedInFirstCall,

            surveyResponses: surveys.get(ticket.movideskId) ?? [],
            satisfactionScore:
              csatByTicket.get(ticket.movideskId)?.value ?? null,

            satisfactionComment:
              csatByTicket.get(ticket.movideskId)?.commentary ?? null,

            satisfactionDate:
              csatByTicket.get(ticket.movideskId)?.responseDate ?? null,

            /* Tempos */

            lifetimeMinutes:
              ticket.lifetimeMinutes,

            stoppedMinutes:
              ticket.stoppedMinutes,

            /* Task */

            taskNumber:
              ticket.taskNumber,

            taskStatus:
              ticket.taskStatus,

            taskTitle:
              ticket.taskTitle,

            taskType:
              ticket.taskType,

            taskUrl:
              ticket.taskUrl,

            registeredVersion:
              ticket.registeredVersion,

            deliveredVersion:
              ticket.deliveredVersion,

            /*
             * Resumo atual da Task no Azure DevOps.
             * null = sem Task vinculada ou Task ainda não sincronizada.
             */
            azureWorkItem:
              (ticket.taskNumber ? azureById.get(ticket.taskNumber) : null) ??
              azureByMovideskId.get(ticket.movideskId) ??
              null,

            /* Importação */

            importSource:
              ticket.importSource,

            importedAt:
              ticket.importedAt,

            importBatch:
              ticket.importBatch,

            });
          }
        );

      return res.json(
        result
      );
    } catch (error) {
      console.error(
        "Erro ao buscar tickets:",
        error
      );

      return res
        .status(500)
        .json({
          error:
            "Não foi possível buscar os tickets.",
        });
    }
  }

  /**
   * Analytics disponíveis do atendimento carregados sob demanda. O payload legado
   * pode conter eventos; CSAT vem da API de Pesquisa de Satisfação persistida.
   */
  async ticketAnalytics(
    req: Request,
    res: Response
  ) {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Atendimento inválido." });
      }

      const phase = parsePortfolio(req.query.portfolio);
      if (!phase) return res.status(400).json({ error: "Carteira inválida." });
      const ticket = await prisma.ticket.findFirst({
        where: { AND: [movideskDashboardScope(phase), { id }] },
        select: {
          movideskId: true,
          rawData: true,
        },
      });

      if (!ticket) {
        return res.status(404).json({ error: "Atendimento não encontrado." });
      }

      const analytics = analyzeMovideskPayload(ticket.rawData);
      const [csat, actions, ownerHistories, statusHistories] = await Promise.all([
        prisma.movideskSurveyResponse.findFirst({
          where: { ticketId: ticket.movideskId, type: 2 },
          orderBy: { responseDate: "desc" },
          select: { value:true, commentary:true, responseDate:true },
        }),
        prisma.movideskTicketAction.findMany({
          where: { ticketId: id, isDeleted: false },
          orderBy: { createdDate: "asc" },
          include: {
            timeAppointments: {
              orderBy: [{ date: "asc" }, { movideskAppointmentId: "asc" }],
            },
          },
        }),
        prisma.movideskOwnerHistory.findMany({
          where: { ticketId: id },
          orderBy: [{ changedDate: "asc" }, { id: "asc" }],
        }),
        prisma.movideskStatusHistory.findMany({
          where: { ticketId: id },
          orderBy: [{ changedDate: "asc" }, { id: "asc" }],
        }),
      ]);

      const timeAppointments = actions.flatMap((action) =>
        action.timeAppointments.map((appointment) => ({
          ...appointment,
          accountedTime: appointment.accountedTime != null ? Number(appointment.accountedTime) : null,
          movideskActionId: action.movideskActionId,
          actionCreatedDate: action.createdDate,
        }))
      );

      return res.json({
        ...analytics,
        actions,
        ownerHistories,
        statusHistories,
        historySummary: {
          ownerChanges: ownerHistories.length,
          statusChanges: statusHistories.length,
          ownerWorkingHours: ownerHistories.reduce((sum, item) => sum + ((item.permanencyTimeWorkingSeconds ?? 0) / 3600), 0),
          statusWorkingHours: statusHistories.reduce((sum, item) => sum + ((item.permanencyTimeWorkingSeconds ?? 0) / 3600), 0),
        },
        timeAppointments,
        timeAppointmentSummary: {
          count: timeAppointments.length,
          accountedHours: timeAppointments.reduce((sum, item) => sum + (item.accountedTime ?? 0), 0),
        },
        satisfactionScore: csat?.value ?? analytics.satisfactionScore ?? null,
        satisfactionComment: csat?.commentary ?? analytics.satisfactionComment ?? null,
        satisfactionDate: csat?.responseDate ?? null,
        satisfactionSource: csat ? "MovideskSurveyResponse" : null,
      });
    } catch (error) {
      console.error("Erro ao buscar histórico do atendimento:", error);
      return res.status(500).json({
        error: "Não foi possível carregar o histórico do atendimento.",
      });
    }
  }
}


function isKnownSimerCause(value: string) {
  const normalized = normalize(value);
  return normalized.includes("erro operacional")
    || normalized.includes("configuracao")
    || normalized.includes("solucao de contorno")
    || normalized.includes("nao identificada")
    || (normalized.includes("sefaz") && (normalized.includes("terceir") || normalized.includes("aplicativ")));
}

function recoverCauseFromRawData(rawData: Prisma.JsonValue | null): string | null {
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) return null;
  const row = rawData as Record<string, Prisma.JsonValue>;

  const directCandidates = [row.cause, row.causa, row.Causa];
  for (const candidate of directCandidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }

  const customFields = row.customFieldValues;
  if (!Array.isArray(customFields)) return null;

  for (const field of customFields) {
    if (!field || typeof field !== "object" || Array.isArray(field)) continue;
    const record = field as Record<string, Prisma.JsonValue>;
    const values: string[] = [];

    if (typeof record.value === "string" && record.value.trim()) values.push(record.value.trim());
    if (Array.isArray(record.items)) {
      for (const item of record.items) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const itemRecord = item as Record<string, Prisma.JsonValue>;
        if (typeof itemRecord.customFieldItem === "string" && itemRecord.customFieldItem.trim()) {
          values.push(itemRecord.customFieldItem.trim());
        }
      }
    }

    for (const value of values) {
      if (isKnownSimerCause(value)) return value;
    }
  }

  return null;
}

type SnapshotWhere =
  Prisma.TicketWhereInput;

/**
 * Snapshot operacional = tickets vistos na última importação completa
 * e bem-sucedida do Movidesk. O histórico permanece preservado.
 */
function dashboardWhere(where: Prisma.TicketWhereInput = {}): Prisma.TicketWhereInput {
  return { AND: [movideskDashboardScope(), where] };
}

async function getLatestSnapshotWhere(): Promise<SnapshotWhere> {
  // Limita a abertura pela mesma posição dos Indicadores, sem descartar lotes antigos.
  // AND preserva esse limite quando a consulta também filtra a data de abertura.
  const { position } = await movideskPosition();
  return position ? { AND: [{ createdDate: { lte: position } }] } : {};
}

type DashboardPeriod = {
  start: Date;
  end: Date;
};

/**
 * Obtém o período solicitado pelo frontend.
 *
 * Formatos aceitos:
 * - ?month=2026-08
 * - ?startDate=2026-08-01&endDate=2026-08-31
 *
 * O limite final é sempre exclusivo para evitar problemas
 * com horários no último dia do período.
 */
function getPeriod(
  req: Request
): DashboardPeriod | null {
  const month =
    queryString(
      req.query.month
    );

  if (
    month &&
    /^\d{4}-\d{2}$/.test(
      month
    )
  ) {
    const [
      yearText,
      monthText,
    ] =
      month.split("-");

    const year =
      Number(yearText);

    const monthIndex =
      Number(monthText) - 1;

    if (
      Number.isInteger(year) &&
      monthIndex >= 0 &&
      monthIndex <= 11
    ) {
      return {
        start: new Date(Date.UTC(year, monthIndex, 1, 3)),
        end: new Date(Date.UTC(year, monthIndex + 1, 1, 3)),
      };
    }
  }

  const startDate =
    queryString(
      req.query.startDate
    );

  const endDate =
    queryString(
      req.query.endDate
    );

  if (
    !startDate ||
    !endDate
  ) {
    return null;
  }

  const start =
    parseDateOnly(
      startDate
    );

  const endInclusive =
    parseDateOnly(
      endDate
    );

  if (
    !start ||
    !endInclusive
  ) {
    return null;
  }

  const end =
    new Date(
      endInclusive
    );

  end.setUTCDate(
    end.getUTCDate() + 1
  );

  if (
    start.getTime() >=
    end.getTime()
  ) {
    return null;
  }

  return {
    start,
    end,
  };
}

function queryString(
  value: unknown
) {
  if (
    typeof value === "string"
  ) {
    return value.trim();
  }

  if (
    Array.isArray(value) &&
    typeof value[0] ===
      "string"
  ) {
    return value[0].trim();
  }

  return null;
}

function parseDateOnly(
  value: string
) {
  const match =
    value.match(
      /^(\d{4})-(\d{2})-(\d{2})$/
    );

  if (!match) {
    return null;
  }

  const year =
    Number(match[1]);

  const month =
    Number(match[2]);

  const day =
    Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day, 3));
  if (date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

/* =========================================================
   NORMALIZAÇÃO
========================================================= */

function normalize(
  value:
    | string
    | null
    | undefined
) {
  if (!value) {
    return "";
  }

  return value
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .trim()
    .toLowerCase();
}

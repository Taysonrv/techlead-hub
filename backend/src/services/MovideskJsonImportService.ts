import { isDeepStrictEqual } from "node:util";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "../database/prisma";
import { observeTicketCategory } from "./TicketCategoryHistoryService";
import {
  areMovideskTeamsAlertsEnabled,
  isMovideskNewTicketStatus,
  shouldAlertForMovideskSubject,
} from "./MovideskAlertMatcher";
import { enqueueNewSupportTicket } from "./TeamsWorkflowEvents";
import { systemConfigurationService } from "./SystemConfigurationService";
import { isInOperationalSimerSupportPortfolio } from "../domain/OperationalScope";

type JsonObject = Record<string, unknown>;

type ImportResult = {
  batchId: string;
  totalRows: number;
  created: number;
  updated: number;
  ignored: number;
  errors: number;
  analysts: string[];
  clients: string[];
  categories: string[];
  services: string[];
  errorDetails: { row: number; message: string }[];
};

type CustomField = {
  customFieldId?: number | string | null;
  value?: unknown;
  items?: Array<{
    customFieldItem?: unknown;
    personId?: unknown;
    clientId?: unknown;
    team?: unknown;
  }> | null;
};

const CUSTOM_FIELDS = {
  registeredVersion: 45621,
  cause: 52401,
  reason: 52413,
  taskNumber: 84851,
  taskStatus: 170521,
  taskRequestType: 170529,
  taskTitle: 178747,
  taskType: 178749,
  taskUrl: 178974,
  deliveredVersion: 178975,
  businessArea: 207467,
} as const;

export class MovideskJsonImportService {
  async execute(
    fileBuffer: Buffer,
    options: {
      fileName?: string | null;
      fileHash?: string | null;
      userId?: number | null;
      source?: "MOVIDESK_JSON" | "MOVIDESK_API";
      workflowEventSince?: Date | null;
    } = {},
  ): Promise<ImportResult> {
    if (!fileBuffer?.length) {
      throw new Error("O arquivo JSON enviado está vazio.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(fileBuffer.toString("utf8").replace(/^\uFEFF/, ""));
    } catch {
      throw new Error("O arquivo não contém um JSON válido.");
    }

    const rows = this.resolveRows(parsed);
    if (!rows.length) {
      throw new Error("O JSON não possui tickets para importar.");
    }
    if (rows.length > 10_000) {
      throw new Error("O arquivo excede o limite de 10.000 tickets por lote.");
    }

    const source = options.source ?? "MOVIDESK_JSON";
    if (options.workflowEventSince) await systemConfigurationService.refreshTeamsWorkflows();
    const fileHash = options.fileHash ?? crypto.createHash("sha256").update(fileBuffer).digest("hex");
    const batchId = crypto.randomUUID();
    const importRun = await prisma.importRun.create({
      data: {
        batch: batchId,
        source,
        fileName: options.fileName ?? null,
        fileHash,
        userId: options.userId ?? null,
        status: "PROCESSING",
        totalRows: rows.length,
      },
    });

    let created = 0;
    let updated = 0;
    let ignored = 0;
    let errors = 0;
    const analysts = new Set<string>();
    const clients = new Set<string>();
    const categories = new Set<string>();
    const services = new Set<string>();
    const errorDetails: { row: number; message: string }[] = [];
    const seen = new Set<number>();
    // A janela de segurança lê várias vezes os mesmos tickets. Só dispense a
    // transação se tanto o JSON quanto todos os campos projetados coincidirem.
    const unchanged = new Set<number>();
    if(source==="MOVIDESK_API" && options.workflowEventSince) {
      const candidates = new Map<number,ReturnType<MovideskJsonImportService["mapTicket"]>>();
      for(const row of rows){
        try {
          const ticket=this.mapTicket(row);
          if(!candidates.has(ticket.movideskId))candidates.set(ticket.movideskId,ticket);
        } catch { /* a validação por linha abaixo registra o erro */ }
      }
      const ids=[...candidates.keys()];
      for(let offset=0;offset<ids.length;offset+=100){
        const stored=await prisma.ticket.findMany({where:{movideskId:{in:ids.slice(offset,offset+100)},importSource:source}});
        for(const row of stored) {
          const next=candidates.get(row.movideskId);
          if(next && Object.entries(next).every(([k,v])=>isDeepStrictEqual(row[k as keyof typeof row],v)))
            unchanged.add(row.movideskId);
        }
      }
    }

    for (let index = 0; index < rows.length; index += 1) {
      try {
        const ticket = this.mapTicket(rows[index]!);
        if (seen.has(ticket.movideskId)) {
          ignored += 1;
          errorDetails.push({
            row: index + 1,
            message: `Ticket ${ticket.movideskId} duplicado no arquivo e ignorado.`,
          });
          continue;
        }
        seen.add(ticket.movideskId);

        if (ticket.owner) analysts.add(ticket.owner);
        if (ticket.client) clients.add(ticket.client);
        if (ticket.category) categories.add(ticket.category);
        if (ticket.service) services.add(ticket.service);

        if(unchanged.has(ticket.movideskId)){ ignored++; continue; }
        const existing = await prisma.$transaction(async (tx) => {
          const previous = await tx.ticket.findUnique({
            where: { movideskId: ticket.movideskId },
            select: {
              id: true, ticketType: true, cause: true, reason: true, businessArea: true, category: true, lastUpdate: true,
              createdDate: true, client: true, owner: true, service: true,
              serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
              ownerTeam: true, isDeleted: true,
            },
          });
          const previouslyInPortfolio = previous
            ? isInOperationalSimerSupportPortfolio(previous)
            : false;

          const staleCategoryPayload = Boolean(previous?.lastUpdate && (!ticket.lastUpdate || ticket.lastUpdate < previous.lastUpdate));
          const observedCategory = staleCategoryPayload || !ticket.category?.trim()
            ? previous?.category ?? ticket.category
            : ticket.category;
          const savedTicket = await tx.ticket.upsert({
            where: { movideskId: ticket.movideskId },
            create: {
              ...ticket,
              importSource: source,
              importBatch: batchId,
              importedAt: new Date(),
              importRunId: importRun.id,
            },
            update: {
              ...ticket,
              category: observedCategory,
              lastUpdate: staleCategoryPayload ? previous?.lastUpdate : ticket.lastUpdate,
              // Payloads parciais não devem apagar o tipo oficial já identificado.
              ticketType: ticket.ticketType ?? previous?.ticketType ?? null,
              // A API pode deixar de devolver customFieldValues históricos. Não
              // apagamos uma classificação oficial já persistida só porque o
              // campo deixou de vir no payload atual.
              cause: this.isCategory(observedCategory, "problema") ? (ticket.cause ?? previous?.cause ?? null) : null,
              reason: this.isCategory(observedCategory, "duvida") ? (ticket.reason ?? previous?.reason ?? null) : null,
              businessArea: ticket.businessArea ?? previous?.businessArea ?? null,
              importSource: source,
              importBatch: batchId,
              importedAt: new Date(),
              importRunId: importRun.id,
            },
          });

          await observeTicketCategory(tx, {
            ticketId: savedTicket.id,
            previousCategory: previous?.category ?? null,
            category: observedCategory,
            source,
            sourceLastUpdate: staleCategoryPayload ? previous?.lastUpdate : ticket.lastUpdate,
          });

          // Só a primeira inserção do ticket gera evento. A chave única protege
          // contra concorrência/reprocessamento e a fila é gravada atomicamente.
          if (
            areMovideskTeamsAlertsEnabled() &&
            !previous &&
            isMovideskNewTicketStatus(ticket.status) &&
            shouldAlertForMovideskSubject(ticket.subject)
          ) {
            await tx.teamsAlertOutbox.createMany({
              data: [{
                movideskId: ticket.movideskId,
                eventType: "NEW_TICKET",
                subject: ticket.subject,
                client: ticket.client ?? null,
                createdDate: ticket.createdDate,
                urgency: ticket.urgency ?? null,
              }],
              skipDuplicates: true,
            });
          }
          const eventWithinIncrementalWindow = Boolean(
            options.workflowEventSince
            && (ticket.lastUpdate ?? ticket.createdDate) >= options.workflowEventSince,
          );
          await enqueueNewSupportTicket(tx, previouslyInPortfolio, eventWithinIncrementalWindow, {
              movideskId: ticket.movideskId,
              subject: ticket.subject,
              client: ticket.client ?? null,
              createdDate: ticket.createdDate,
              urgency: ticket.urgency ?? null,
              status: ticket.status,
              owner: ticket.owner ?? null,
              ownerTeam: ticket.ownerTeam ?? null,
          });
          return previous;
        });

        if (existing) updated += 1;
        else created += 1;
      } catch (error) {
        errors += 1;
        errorDetails.push({
          row: index + 1,
          message: error instanceof Error ? error.message : "Erro desconhecido.",
        });
      }
    }

    const status = errors > 0 ? "PARTIAL" : "SUCCESS";
    await prisma.importRun.update({
      where: { id: importRun.id },
      data: {
        status,
        insertedRows: created,
        updatedRows: updated,
        skippedRows: ignored,
        errorRows: errors,
        finishedAt: new Date(),
        message:
          errors > 0
            ? `Importação JSON concluída com ${errors} erro(s).`
            : ignored > 0
              ? `Importação JSON concluída com ${ignored} registro(s) ignorado(s).`
              : `${source === "MOVIDESK_API" ? "Sincronização da API" : "Importação JSON"} concluída com sucesso.`,
        errorDetails: errorDetails.slice(0, 500) as Prisma.InputJsonValue,
      },
    });

    if (options.userId) {
      await prisma.auditLog.create({
        data: {
          userId: options.userId,
          action: "MOVIDESK_IMPORT_COMPLETED",
          entity: "ImportRun",
          entityId: String(importRun.id),
          metadata: { source, fileName: options.fileName ?? null, totalRows: rows.length, created, updated, ignored, errors },
        },
      });
    }

    return {
      batchId,
      totalRows: rows.length,
      created,
      updated,
      ignored,
      errors,
      analysts: [...analysts].sort(),
      clients: [...clients].sort(),
      categories: [...categories].sort(),
      services: [...services].sort(),
      errorDetails: errorDetails.slice(0, 100),
    };
  }

  private resolveRows(parsed: unknown): JsonObject[] {
    if (Array.isArray(parsed)) {
      return parsed.filter(this.isObject);
    }
    if (!this.isObject(parsed)) return [];
    const candidates = [parsed.items, parsed.tickets, parsed.data, parsed.value];
    const rows = candidates.find(Array.isArray);
    return Array.isArray(rows) ? rows.filter(this.isObject) : [];
  }

  private isObject(value: unknown): value is JsonObject {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private mapTicket(row: JsonObject) {
    const movideskId = this.toInteger(row.id);
    if (!movideskId) throw new Error("Ticket sem identificador válido.");

    const subject = this.toText(row.subject);
    if (!subject) throw new Error(`Ticket ${movideskId}: assunto não informado.`);

    const createdDate = this.toDate(row.createdDate);
    if (!createdDate) throw new Error(`Ticket ${movideskId}: data de abertura inválida.`);

    const owner = this.personName(row.owner);
    const createdBy = this.personName(row.createdBy);
    const clientInfo = this.primaryClient(row.clients);
    const status = this.toText(row.status) ?? "Não informado";
    const customFields = Array.isArray(row.customFieldValues)
      ? row.customFieldValues.filter(this.isObject) as CustomField[]
      : [];

    return {
      movideskId,
      ticketType: [1, 2].includes(Number(row.type)) ? Number(row.type) : null,
      protocol: this.toText(row.protocol) ?? String(movideskId),
      subject,
      category: this.toText(row.category),
      cause:
        this.isCategory(this.toText(row.category), "problema")
          ? this.normalizeCause(this.customValue(customFields, CUSTOM_FIELDS.cause))
          : null,
      reason:
        this.isCategory(this.toText(row.category), "duvida")
          ? this.normalizeReason(this.customValue(customFields, CUSTOM_FIELDS.reason))
          : null,
      causeDetail:
        this.toText(row.causeDetail) ??
        this.toText(row.detalheCausa),
      urgency: this.toText(row.urgency),
      status,
      baseStatus: this.toText(row.baseStatus) ?? this.mapBaseStatus(status),
      justification: this.toText(row.justification),
      client: clientInfo.organization,
      contact: clientInfo.contact,
      owner,
      ownerTeam: this.toText(row.ownerTeam),
      service: this.toText(row.serviceSecondLevel),
      department: this.toText(row.serviceFirstLevel),
      serviceFirstLevel: this.toText(row.serviceFirstLevel),
      serviceSecondLevel: this.toText(row.serviceSecondLevel),
      serviceThirdLevel: this.toText(row.serviceThirdLevel),
      businessArea: this.customValue(customFields, CUSTOM_FIELDS.businessArea),
      origin: this.toInteger(row.origin),
      isDeleted: Boolean(row.isDeleted),
      createdBy,
      createdDate,
      dueDate: this.toDate(row.slaSolutionDate),
      firstResponseDueDate: this.toDate(row.slaResponseDate),
      firstResponseDate: this.toDate(row.slaRealResponseDate),
      resolvedDate: this.toDate(row.resolvedIn),
      closedDate: this.toDate(row.closedIn),
      canceledDate: this.toDate(row.canceledIn),
      reopenedDate: this.toDate(row.reopenedIn),
      lastActionDate: this.toDate(row.lastActionDate),
      lastUpdate: this.toDate(row.lastUpdate),
      actionCount: this.toInteger(row.actionCount),
      resolvedInFirstCall:
        typeof row.resolvedInFirstCall === "boolean" ? row.resolvedInFirstCall : null,
      lifetimeMinutes: this.toInteger(row.lifeTimeWorkingTime),
      stoppedMinutes: this.toInteger(row.stoppedTime),
      stoppedWorkingMinutes: this.toInteger(row.stoppedTimeWorkingTime),
      slaAgreement: this.toText(row.slaAgreement),
      slaAgreementRule: this.toText(row.slaAgreementRule),
      slaSolutionTimeMinutes: this.toInteger(row.slaSolutionTime),
      slaResponseTimeMinutes: this.toInteger(row.slaResponseTime),
      slaSolutionDueDate: this.toDate(row.slaSolutionDate),
      slaResponseDueDate: this.toDate(row.slaResponseDate),
      slaRealResponseDate: this.toDate(row.slaRealResponseDate),
      slaPaused:
        typeof row.slaSolutionDateIsPaused === "boolean"
          ? row.slaSolutionDateIsPaused
          : null,
      taskNumber: this.toInteger(this.customValue(customFields, CUSTOM_FIELDS.taskNumber)),
      taskStatus: this.customValue(customFields, CUSTOM_FIELDS.taskStatus),
      taskTitle: this.customValue(customFields, CUSTOM_FIELDS.taskTitle),
      taskType:
        this.customValue(customFields, CUSTOM_FIELDS.taskType) ??
        this.customValue(customFields, CUSTOM_FIELDS.taskRequestType),
      taskUrl: this.customValue(customFields, CUSTOM_FIELDS.taskUrl),
      registeredVersion: this.customValue(customFields, CUSTOM_FIELDS.registeredVersion),
      deliveredVersion: this.customValue(customFields, CUSTOM_FIELDS.deliveredVersion),
      rawData: row as Prisma.InputJsonValue,
    };
  }

  private primaryClient(value: unknown) {
    const clients = Array.isArray(value) ? value.filter(this.isObject) : [];
    if (!clients.length) return { organization: null, contact: null };

    for (const client of clients) {
      if (!this.isObject(client.organization)) continue;
      const organization = this.toText(client.organization.businessName);
      if (!organization) continue;
      return {
        organization,
        contact: this.toText(client.businessName),
      };
    }

    const first = clients[0]!;
    return {
      organization: this.toText(first.businessName),
      contact: null,
    };
  }

  private personName(value: unknown) {
    return this.isObject(value) ? this.toText(value.businessName) : null;
  }

  private isCategory(value: string | null, expected: string) {
    if (!value) return false;
    const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
    return normalized === expected;
  }

  private normalizeClassification(value: string | null) {
    return value?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR") ?? "";
  }

  private normalizeCause(value: string | null) {
    const normalized = this.normalizeClassification(value);
    if (normalized === "configuracao") return "Configuração";
    if (normalized === "erro operacional") return "Erro operacional";
    if (normalized === "nao identificada") return "Não identificada";
    if (normalized === "resolvido pelo usuario") return "Resolvido pelo usuário";
    if (normalized === "sefaz ou aplicativo de terceiros" || normalized === "sefaz ou aplicativos de terceiros") return "SEFAZ ou aplicativo de terceiros";
    return null;
  }

  private normalizeReason(value: string | null) {
    const normalized = this.normalizeClassification(value);
    if (normalized === "apoio processos operacionais") return "Apoio processos operacionais";
    if (normalized === "configuracao") return "Configuração";
    if (normalized === "duvida interna") return "Dúvida interna";
    if (normalized === "inexperiencia do usuario") return "Inexperiência do usuário";
    if (normalized === "informacao") return "Informação";
    if (normalized === "integracao com terceiros") return "Integração com terceiros";
    if (normalized === "priorizacao") return "Priorização";
    return null;
  }

  private customValue(fields: CustomField[], id: number) {
    const matches = fields.filter((field) => Number(field.customFieldId) === id);
    const values: string[] = [];
    for (const field of matches) {
      const direct = this.toText(field.value);
      if (direct) values.push(direct);
      for (const item of field.items ?? []) {
        const value =
          this.toText(item.customFieldItem) ??
          this.toText(item.personId) ??
          this.toText(item.clientId) ??
          this.toText(item.team);
        if (value) values.push(value);
      }
    }
    return [...new Set(values)].join("; ") || null;
  }

  private toText(value: unknown) {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text || null;
  }

  private toInteger(value: unknown) {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }

  private toDate(value: unknown) {
    const text = this.toText(value);
    if (!text) return null;
    // O Movidesk pode retornar DateTime sem sufixo de fuso. Esses valores
    // representam UTC; sem normalização, o Node os interpreta como horário
    // local do servidor e o card do Teams volta a aplicar America/Sao_Paulo,
    // deslocando a abertura em três horas.
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
    const normalized = hasTimezone
      ? text
      : /^\d{4}-\d{2}-\d{2} \d{2}:/.test(text)
        ? `${text.replace(" ", "T")}Z`
        : /T\d{2}:\d{2}/.test(text)
          ? `${text}Z`
          : text;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private mapBaseStatus(status: string) {
    const normalized = status.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (normalized.includes("cancel")) return "Canceled";
    if (normalized.includes("fech")) return "Closed";
    if (normalized.includes("resolv") || normalized.includes("conclu")) return "Resolved";
    if (normalized.includes("aguard") || normalized.includes("paus")) return "Stopped";
    return "New";
  }
}

import { parsePortfolio } from "../domain/OperationalScope";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { WorkspaceService } from "../services/WorkspaceService";
import { isWeeklyQualityTime, weeklyQualityDays, weeklyQualityIssues } from "../domain/WeeklyQualityRules";
import { weeklyQualityReviewService } from "../services/WeeklyQualityReviewService";

export class WorkspaceController {
  private readonly service = new WorkspaceService();

  public myOperation = async (request: AuthenticatedRequest, response: Response) => {
    const userId = request.auth?.userId;
    if (!userId) return response.status(401).json({ message: "Autenticação necessária." });
    const portfolio = parsePortfolio(request.query.portfolio);
    if (!portfolio) return response.status(400).json({ message: "Carteira inválida." });
    return response.json(await this.service.myOperation(userId, {
      portfolio,
      client: typeof request.query.client === "string" ? request.query.client.trim() : null,
      type: typeof request.query.type === "string" ? request.query.type.trim() : null,
      search: typeof request.query.search === "string" ? request.query.search.trim() : null,
      analyst: typeof request.query.analyst === "string" ? request.query.analyst.trim() : null,
      team: typeof request.query.team === "string" ? request.query.team.trim() : null,
    }));
  };

  public analystTimeProductivity = async (request: AuthenticatedRequest, response: Response) =>
    response.json(await this.service.analystTimeProductivity({
      startDate: typeof request.query.startDate === "string" ? request.query.startDate.trim() : null,
      endDate: typeof request.query.endDate === "string" ? request.query.endDate.trim() : null,
      analyst: typeof request.query.analyst === "string" ? request.query.analyst.trim() : null,
    }));

  public technicalLeadership = async (request: AuthenticatedRequest, response: Response) => {
    const startDate = typeof request.query.startDate === "string" ? request.query.startDate.trim() : null;
    const endDate = typeof request.query.endDate === "string" ? request.query.endDate.trim() : null;
    const validDate = (value: string) => {
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    if ((startDate && !validDate(startDate)) || (endDate && !validDate(endDate)) ||
        Boolean(startDate) !== Boolean(endDate) || (startDate && endDate && startDate > endDate)) {
      return response.status(400).json({ message: "Informe datas inicial e final válidas, no formato AAAA-MM-DD e em ordem cronológica." });
    }
    return response.json(await this.service.technicalLeadership({
      client: typeof request.query.client === "string" ? request.query.client.trim() : null,
      user: typeof request.query.user === "string" ? request.query.user.trim() : null,
      days: Number.isFinite(Number(request.query.days)) ? Number(request.query.days) : 30,
      startDate,
      endDate,
    }));
  };

  public dataQuality = async (request: AuthenticatedRequest, response: Response) =>
    response.json(await this.service.dataQuality({
      type: typeof request.query.type === "string" ? request.query.type.trim() : null,
      client: typeof request.query.client === "string" ? request.query.client.trim() : null,
      user: typeof request.query.user === "string" ? request.query.user.trim() : null,
      issue: typeof request.query.issue === "string" ? request.query.issue.trim() : null,
      search: typeof request.query.search === "string" ? request.query.search.trim() : null,
      page: typeof request.query.page === "string" ? Number(request.query.page) : undefined,
      exportAll: request.query.exportAll === "true",
      summaryOnly: request.query.summaryOnly === "true",
    }));

  public weeklyQualityReview = async (request: AuthenticatedRequest, response: Response) => {
    const requestedPage = Number(request.query.page);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const issue = weeklyQualityIssues.find(key => key === request.query.issue);
    return response.json(await weeklyQualityReviewService.forUser(request.auth!.userId, page, issue));
  };

  public weeklyQualitySchedule = async (request: AuthenticatedRequest, response: Response) => {
    const role = request.auth!.role;
    return response.json(await weeklyQualityReviewService.scheduleStatus(role === "ADMIN" || role === "COORDENADOR"));
  };

  public personalQualitySchedule = async (request: AuthenticatedRequest, response: Response) =>
    response.json(await weeklyQualityReviewService.personalScheduleStatus(request.auth!.userId));

  public resetPersonalQualitySchedule = async (request: AuthenticatedRequest, response: Response) =>
    response.json(await weeklyQualityReviewService.setPersonalSchedule(request.auth!.userId, null));

  public updatePersonalQualitySchedule = (request: AuthenticatedRequest, response: Response) =>
    this.saveQualitySchedule(request, response, true);

  public updateWeeklyQualitySchedule = (request: AuthenticatedRequest, response: Response) =>
    this.saveQualitySchedule(request, response, false);

  private saveQualitySchedule = async (request: AuthenticatedRequest, response: Response, personal: boolean) => {
    const { enabled, time } = request.body ?? {};
    const days = request.body?.days === undefined ? undefined : weeklyQualityDays(request.body.days);
    if (typeof enabled !== "boolean" || !isWeeklyQualityTime(time)) {
      return response.status(400).json({ message: "Informe um horário válido no formato HH:mm." });
    }
    if (days === null || (personal && !days)) return response.status(400).json({ message: "Selecione pelo menos um dia da semana válido." });
    if (personal && days) return response.json(await weeklyQualityReviewService.setPersonalSchedule(request.auth!.userId, { enabled, time, days }));
    return response.json(await weeklyQualityReviewService.updateSchedule({ enabled, time, days }, request.auth!.userId));
  };

  public ticketDetail = async (request: AuthenticatedRequest, response: Response) => {
    const userId = request.auth?.userId;
    const portfolio = parsePortfolio(request.query.portfolio);
    if (!portfolio) return response.status(400).json({ message: "Carteira inválida." });
    const ticketId = Number(request.params.id);
    if (!userId) return response.status(401).json({ message: "Autenticação necessária." });
    if (!Number.isSafeInteger(ticketId) || ticketId <= 0) {
      return response.status(400).json({ message: "Atendimento inválido." });
    }
    try {
      return response.json(await this.service.ticketDetail(userId, ticketId, portfolio));
    } catch (error) {
      return response.status(404).json({ message: error instanceof Error ? error.message : "Atendimento não encontrado." });
    }
  };

  public updateTicketStatus = async (request: AuthenticatedRequest, response: Response) => {
    const userId = request.auth?.userId;
    const portfolio = parsePortfolio(request.query.portfolio);
    if (!portfolio) return response.status(400).json({ message: "Carteira inválida." });
    const ticketId = Number(request.params.id);
    const status = typeof request.body?.status === "string" ? request.body.status.trim() : "";
    const justification = typeof request.body?.justification === "string"
      ? request.body.justification.trim()
      : null;
    if (!userId) return response.status(401).json({ message: "Autenticação necessária." });
    if (!Number.isSafeInteger(ticketId) || ticketId <= 0 || !status) {
      return response.status(400).json({ message: "Atendimento e status são obrigatórios." });
    }
    try {
      return response.json(await this.service.updateTicketStatus(userId, ticketId, status, justification, portfolio));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível atualizar o atendimento.";
      return response.status(message.includes("configurada") ? 503 : 400).json({ message });
    }
  };
}

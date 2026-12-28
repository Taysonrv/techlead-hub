
import { prisma, ensureDatabaseAvailable, reportDatabaseFailure } from "../database/prisma";
import { MovideskService } from "../services/MovideskService";
import { MOVIDESK_RECONCILIATION_DAYS, movideskSyncIntervalMinutes } from "../domain/MovideskSyncPolicy";
import { clearMovideskApiPriority, releaseMovideskApi, requestMovideskApiPriority, tryAcquireMovideskApi } from "./MovideskSyncCoordinator";

import { liveInterval,onLiveStart } from "./ImplementationLive";

const DEFAULT_INITIAL_DELAY_SECONDS = 5;

export function movideskNextCycleDelay(intervalMs: number, elapsedMs: number) {
  // Mantém cadência entre inícios, sem sobreposição ou loop imediato.
  return Math.max(30_000, intervalMs - Math.max(0, elapsedMs));
}

export class MovideskSyncScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;

  private unsubscribe?:()=>void;
  private due=0;
  private intervalMs(){
    return liveInterval(this.intervalMinutes()*60_000,process.env.MOVIDESK_SYNC_INTERVAL_MINUTES);
  }
  private enabled() {
    const raw = process.env.MOVIDESK_SYNC_SCHEDULER_ENABLED?.trim().toLowerCase();
    if (raw && ["0","false","no","nao","não","off"].includes(raw)) return false;
    return Boolean(process.env.MOVIDESK_TOKEN?.trim());
  }

  private intervalMinutes() {
    return movideskSyncIntervalMinutes();
  }

  start() {
    if (!this.enabled()) {
      console.log("[movidesk-sync] Scheduler não iniciado: token ausente ou integração desabilitada.");
      return;
    }
    if (this.timer) return;
    this.stopped = false;
    console.log(`[movidesk-sync] Scheduler habilitado: primeira reconciliação em ${DEFAULT_INITIAL_DELAY_SECONDS}s; depois atualização a cada ${this.intervalMinutes()} minuto(s).`);
    this.unsubscribe=onLiveStart(()=>{
      if(!this.timer || this.due<=Date.now()+this.intervalMs())return;
      clearTimeout(this.timer);
      this.schedule(this.intervalMs());
    });
    this.schedule(DEFAULT_INITIAL_DELAY_SECONDS * 1000);
  }

  stop() {
    this.unsubscribe?.();
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    console.log("[movidesk-sync] Scheduler interrompido.");
  }

  private schedule(delay: number) {
    if (this.stopped || !this.enabled()) return;
    this.due=Date.now()+delay;
    this.timer = setTimeout(() => { this.timer = null; void this.runAndReschedule(); }, delay);
    this.timer.unref();
  }

  private async runAndReschedule() {
    const started = Date.now();
    let nextDelay: number | null = null;
    try { nextDelay = await this.execute(); }
    finally {
      const delay = nextDelay ?? movideskNextCycleDelay(this.intervalMs(), Date.now() - started);
      if (!this.stopped) console.log(`[movidesk-sync] Próxima tentativa em ${Math.ceil(delay / 1000)}s.`);
      this.schedule(delay);
    }
  }

  private async execute(): Promise<number | null> {
    if (this.running) return null;
    if (!(await ensureDatabaseAvailable())) {
      console.warn("[movidesk-sync] PostgreSQL indisponível; ciclo adiado sem consumir a API Movidesk.");
      return 60_000;
    }
    if (!tryAcquireMovideskApi("TICKETS")) {
      requestMovideskApiPriority();
      console.log("[movidesk-sync] API ocupada: sincronização principal ganhou prioridade e tentará novamente em 30s.");
      return 30_000;
    }
    this.running = true;
    const started = Date.now();
    try {
      const service = new MovideskService();
      if (!(await service.hasCompletedBaseline())) {
        console.log("[movidesk-sync] Ciclo aguardando baseline FULL manual; nenhuma carga automática foi executada.");
        return null;
      }

      // Não mantenha uma transação Prisma aberta durante toda a sincronização.
      // Uma interactive transaction reserva uma conexão do pool enquanto syncTickets()
      // executa chamadas externas e centenas de operações, podendo bloquear autenticação e Chat.
      // A exclusão local já é garantida por this.running + MovideskSyncCoordinator.
      // O ciclo principal deve permanecer curto e previsível. Metadados
      // analíticos são reconciliados pelo scheduler de enriquecimento, em baixa
      // prioridade, para não atrasar a chegada de tickets novos.
      const s = await service.syncTickets(null, false, false);
      console.log([
        "[movidesk-sync] Sincronização concluída.",
        `modo=${s.mode}`, `desde=${s.since??"baseline"}`,
        `reconciliacao=${s.reconciliation ? `${MOVIDESK_RECONCILIATION_DAYS}d` : "não"}`, `consultas=${s.queriedPages}`,
        `paginas=${s.pages}`, `total=${s.totalRows}`,
        `inseridos=${s.created}`, `atualizados=${s.updated}`,
        `ignorados=${s.ignored}`, `erros=${s.errors}`,
        `duração=${Math.round((Date.now()-started)/1000)}s`
      ].join(" | "));
    } catch (error) {
      if (!reportDatabaseFailure(error)) {
        console.error("[movidesk-sync] Falha na sincronização automática:", error);
        // Sem URL, credenciais ou payload do integrador na evidência compartilhada.
        await prisma.auditLog.create({data:{action:"MOVIDESK_SYNC_FAILED",entity:"Ticket"}})
          .catch(()=>console.warn("[movidesk-sync] Falha ao registrar o estado da sincronização."));
      }
    } finally {
      this.running = false;
      releaseMovideskApi("TICKETS");
      clearMovideskApiPriority();
    }
    return null;
  }
}

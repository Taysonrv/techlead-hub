import { weeklyQualityReviewService } from "../services/WeeklyQualityReviewService";
import { dataQualityService } from "../services/DataQualityService";

export class WeeklyQualityReviewScheduler {
  private timer?: NodeJS.Timeout;
  private started = false;

  start() {
    if (this.started) return;
    this.started = true;
    this.arm(5_000);
  }

  stop() {
    this.started = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private arm(delay: number) {
    this.timer = setTimeout(() => void this.tick(), delay);
    this.timer.unref();
  }

  private async tick() {
    try {
      const now = new Date();
      const [snapshot, review] = await Promise.allSettled([
        dataQualityService.recordDailySnapshot(now),
        weeklyQualityReviewService.publishIfDue(now),
      ]);
      if (snapshot.status === "rejected") console.warn("[weekly-quality] Falha no histórico diário:", snapshot.reason);
      if (review.status === "rejected") throw review.reason;
      if (review.value) console.log(`[weekly-quality] Rodada de ${review.value.scheduledDate.toISOString().slice(0, 10)} publicada para ${review.value.notifiedUsers} usuário(s).`);
    } catch (error) {
      console.warn("[weekly-quality] Falha ao publicar rodada:", error instanceof Error ? error.message : error);
    } finally {
      if (this.started) this.arm(60_000);
    }
  }
}

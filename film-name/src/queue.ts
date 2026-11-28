// Қарапайым процесс ішіндегі кезек: webhook-қа дереу 200 OK қайтарып,
// ұзақ талдауды (20–60 с) фонда жасаймыз. Бір уақытта N тапсырма.
// Cloud Run-да «CPU always allocated» (--no-cpu-throttling) қосулы болуы керек.
// Ауқым өскенде — Cloud Tasks-қа ауыстырамыз (01 құжатындағы жоспар).
export class JobQueue {
  private active = 0;
  private q: (() => Promise<void>)[] = [];
  constructor(private concurrency = 3, private maxQueued = 500) {}

  push(job: () => Promise<void>): boolean {
    if (this.q.length >= this.maxQueued) return false;
    this.q.push(job);
    this.tick();
    return true;
  }

  private tick() {
    while (this.active < this.concurrency && this.q.length) {
      const job = this.q.shift()!;
      this.active++;
      job()
        .catch((e) => console.error("[queue] тапсырма қатесі:", e))
        .finally(() => {
          this.active--;
          this.tick();
        });
    }
  }

  get stats() {
    return { active: this.active, queued: this.q.length };
  }

  /** Тесттер үшін: кезек босағанша күту. */
  async drain(): Promise<void> {
    while (this.active || this.q.length) await new Promise((r) => setTimeout(r, 10));
  }
}

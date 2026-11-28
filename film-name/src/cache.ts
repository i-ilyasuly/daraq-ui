// Нәтиже кэші: бір вирусты рилсті мың адам жібереді — бір-ақ рет талдаймыз.
// Қазір жадта (бір Cloud Run данасы үшін жеткілікті). Келесі кезеңде — Neon Postgres.
export class TtlCache<V> {
  private map = new Map<string, { v: V; exp: number }>();
  constructor(private max = 5000, private ttlMs = 7 * 24 * 3600_000) {}

  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.map.delete(k);
      return undefined;
    }
    // LRU: соңғы қолданылғанды соңына жылжыту
    this.map.delete(k);
    this.map.set(k, e);
    return e.v;
  }

  set(k: string, v: V): void {
    this.map.delete(k);
    this.map.set(k, { v, exp: Date.now() + this.ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }

  get size() {
    return this.map.size;
  }
}

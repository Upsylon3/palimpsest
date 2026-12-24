/** How many settlements' details are held at once: a city's take a few MB. */
const HELD = 6;

/** What was made for the settlements asked for last, each made once while it is held. */
export class LastUsed<T> {
  private readonly held = new Map<number, Promise<T>>();

  constructor(private readonly make: (settlement: number) => Promise<T>) {}

  get(settlement: number): Promise<T> {
    let made = this.held.get(settlement);
    if (made === undefined) {
      made = this.make(settlement);
      // One that failed is tried again when it is asked for again.
      made.catch(() => this.held.delete(settlement));
    }
    this.held.delete(settlement);
    this.held.set(settlement, made);
    const [oldest] = this.held.keys();
    if (this.held.size > HELD) this.held.delete(oldest!);
    return made;
  }
}

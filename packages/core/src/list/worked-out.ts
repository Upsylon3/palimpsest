interface Work<T> {
  steps: Iterator<void, T>;
  done: { value: T } | null;
}

/**
 * What is worked out of something large once and then kept as long as that is, such as an index of
 * the whole log of a world: at once when somebody asks for it, or a few ms at a time before (`ahead`).
 */
export class WorkedOut<K extends object, T> {
  private readonly all = new WeakMap<object, Work<T>>();

  /** `work` stops every few ms. What it gives is kept with what `keyOf` finds in `from`. */
  constructor(
    private readonly work: (from: K) => Iterator<void, T>,
    private readonly keyOf: (from: K) => object = (from) => from,
  ) {}

  /** What came out of it. What is not worked out by now is worked out here. */
  of(from: K): T {
    const it = this.at(from);
    while (it.done === null) this.step(from, it);
    return it.done.value;
  }

  /** Works it out bit by bit. Whoever asks for it meanwhile gets the rest at once. */
  *ahead(from: K): Generator<void, void> {
    const it = this.at(from);
    while (it.done === null) {
      this.step(from, it);
      yield;
    }
  }

  private at(from: K): Work<T> {
    const key = this.keyOf(from);
    let it = this.all.get(key);
    if (it === undefined) this.all.set(key, (it = { steps: this.work(from), done: null }));
    return it;
  }

  private step(from: K, it: Work<T>): void {
    try {
      const next = it.steps.next();
      if (next.done === true) it.done = { value: next.value };
    } catch (error) {
      // The next one to ask gets the error again, and not what a broken work has left.
      this.all.delete(this.keyOf(from));
      throw error;
    }
  }
}

/** So many records of a long list are read before a work stops for a moment. */
const AT_ONCE = 1024;

/** Takes the records of a long list one by one, for a work that stops every few ms. */
export function* oneByOne<T>(list: Iterable<T>, take: (x: T) => void): Generator<void, void> {
  let n = 0;
  for (const x of list) {
    take(x);
    if (++n % AT_ONCE === 0) yield;
  }
}

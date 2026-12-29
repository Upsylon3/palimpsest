/** Records that are read by their number or one after the other, and never changed. */
export interface List<T> extends Iterable<T> {
  readonly length: number;
  /** Undefined for a number without a record: -1 stands for "none" all over a world. */
  get(i: number): T | undefined;
  filter(test: (x: T, i: number) => boolean): T[];
  map<U>(f: (x: T, i: number) => U): U[];
  flatMap<U>(f: (x: T, i: number) => U | readonly U[]): U[];
  find(test: (x: T, i: number) => boolean): T | undefined;
  some(test: (x: T, i: number) => boolean): boolean;
}

/** What follows from `length` and `get`. */
export abstract class Listed<T> implements List<T> {
  abstract readonly length: number;
  abstract get(i: number): T | undefined;

  *[Symbol.iterator](): Generator<T, void> {
    for (let i = 0; i < this.length; i++) yield this.get(i)!;
  }

  filter(test: (x: T, i: number) => boolean): T[] {
    const out: T[] = [];
    for (let i = 0; i < this.length; i++) {
      const x = this.get(i)!;
      if (test(x, i)) out.push(x);
    }
    return out;
  }

  map<U>(f: (x: T, i: number) => U): U[] {
    const out: U[] = [];
    for (let i = 0; i < this.length; i++) out.push(f(this.get(i)!, i));
    return out;
  }

  flatMap<U>(f: (x: T, i: number) => U | readonly U[]): U[] {
    return this.map(f).flat() as U[];
  }

  find(test: (x: T, i: number) => boolean): T | undefined {
    for (let i = 0; i < this.length; i++) {
      const x = this.get(i)!;
      if (test(x, i)) return x;
    }
    return undefined;
  }

  some(test: (x: T, i: number) => boolean): boolean {
    return this.find(test) !== undefined;
  }
}

/** A list in the making: its records are objects and may still change. */
export class ObjectList<T> extends Listed<T> {
  private readonly records: T[] = [];

  get length(): number {
    return this.records.length;
  }

  get(i: number): T | undefined {
    return this.records[i];
  }

  push(record: T): void {
    this.records.push(record);
  }

  /** Hands over all records and forgets each on the way, so that none stands beside its copy. */
  *drain(): Generator<T, void> {
    for (let i = 0; i < this.records.length; i++) {
      const record = this.records[i]!;
      (this.records as unknown[])[i] = undefined;
      yield record;
    }
    this.records.length = 0;
  }
}

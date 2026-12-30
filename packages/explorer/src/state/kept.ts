/**
 * Works something out once for two things together, and keeps it as long as both are there. What
 * the map shows in a year depends on the map, too: the sheets of a planet share its years.
 */
export function onceForBoth<A extends object, B extends object, V extends object>(
  make: (a: A, b: B) => V,
): (a: A, b: B) => V {
  const kept = new WeakMap<A, WeakMap<B, V>>();
  return (a, b) => {
    let ofA = kept.get(a);
    if (ofA === undefined) kept.set(a, (ofA = new WeakMap()));
    let value = ofA.get(b);
    if (value === undefined) ofA.set(b, (value = make(a, b)));
    return value;
  };
}

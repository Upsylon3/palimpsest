/** Whole numbers with their thousands grouped: "12,345". */
export const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Large figures in short: "276.5M". */
export const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** A count and its noun: "1 realm", "1,204 realms". */
export const plural = (n: number, one: string, many: string): string =>
  `${grouped.format(n)} ${n === 1 ? one : many}`;

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const end = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}

/** The text with its first letter in capitals ("the House of X" reads "The House of X"). */
export const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

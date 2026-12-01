/**
 * The skill report's order (K20, PM 총괄 12-02): rows by one number column, the api's own value, nothing computed. Ties
 * keep the api order (its name order), a row without the number (the api sent none) goes last either way, and no
 * direction keeps the api order.
 */
export type SortDir = "asc" | "desc";

export function sortSkills<T>(rows: readonly T[], value: (row: T) => number | null, dir: SortDir | null): T[] {
  if (!dir) return rows.slice();
  return rows
    .map((row, i) => ({ row, i, v: value(row) }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) return a.v == null && b.v == null ? a.i - b.i : a.v == null ? 1 : -1;
      return a.v === b.v ? a.i - b.i : dir === "asc" ? a.v - b.v : b.v - a.v;
    })
    .map((x) => x.row);
}

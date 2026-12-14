/**
 * Reads every row of a table ordered by `id`, without OFFSET.
 *
 * OFFSET pagination makes Postgres walk (and run row-level security on) every
 * earlier row for each page, so the cost of the last page grows with the
 * table. Keyset pages (`id > last seen`) only touch the rows they return.
 *
 * Qadr ids are random UUIDs, so they spread evenly across the id space. After
 * the first page we split the rest of the space into slices and read them in
 * parallel, which turns a long chain of round trips into a few.
 */

export type KeysetBounds = {
  /** Exclusive lower bound (a row id already read). */
  after?: string;
  /** Inclusive lower bound (a slice boundary). */
  from?: string;
  /** Exclusive upper bound (the next slice boundary). */
  before?: string;
};

export type FetchKeysetPage<T> = (bounds: KeysetBounds, limit: number) => Promise<T[]>;

export type KeysetProgress = {
  /** Rows read so far. */
  loaded: number;
  /** Share of the id space read so far, from 0 to 1. */
  fraction: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPACE = 2 ** 32;

/** Position of a UUID in the id space, from its first 32 bits. */
export function idPosition(id: string): number {
  return parseInt(id.slice(0, 8), 16);
}

/** Smallest UUID whose first 32 bits equal `position`. */
export function idBoundary(position: number): string {
  return `${position.toString(16).padStart(8, "0")}-0000-0000-0000-000000000000`;
}

/** Slice boundaries that split the id space after `lastId` into at most `count` parts. */
export function sliceBounds(lastId: string, count: number): KeysetBounds[] {
  const start = idPosition(lastId) + 1;
  const width = (SPACE - start) / Math.max(1, count);
  const cuts: number[] = [];
  for (let i = 1; i < count; i++) {
    const cut = Math.floor(start + i * width);
    if (cut > start && cut < SPACE && cut !== cuts[cuts.length - 1]) cuts.push(cut);
  }
  const bounds: KeysetBounds[] = [];
  let lower: KeysetBounds = { after: lastId };
  for (const cut of cuts) {
    bounds.push({ ...lower, before: idBoundary(cut) });
    lower = { from: idBoundary(cut) };
  }
  bounds.push(lower);
  return bounds;
}

export async function readAllByKeyset<T extends { id: string }>(
  fetchPage: FetchKeysetPage<T>,
  options: {
    pageSize: number;
    maxSlices?: number;
    onProgress?: (progress: KeysetProgress) => void;
  },
): Promise<T[]> {
  const { pageSize, maxSlices = 8, onProgress } = options;
  const first = await fetchPage({}, pageSize);
  if (first.length < pageSize) {
    onProgress?.({ loaded: first.length, fraction: 1 });
    return first;
  }
  const lastId = first[first.length - 1].id;

  if (!UUID.test(lastId)) {
    // Not a UUID table: keyset pages one after another, with no slicing.
    const rows = [...first];
    for (let cursor = lastId; ; ) {
      onProgress?.({ loaded: rows.length, fraction: rows.length / (rows.length + pageSize) });
      const page = await fetchPage({ after: cursor }, pageSize);
      rows.push(...page);
      if (page.length < pageSize) break;
      cursor = page[page.length - 1].id;
    }
    onProgress?.({ loaded: rows.length, fraction: 1 });
    return rows;
  }

  const start = idPosition(lastId) + 1;
  const covered = start / SPACE;
  const estimatedRest = (first.length * (1 - covered)) / covered;
  const slices = Math.min(maxSlices, Math.max(1, Math.ceil(estimatedRest / pageSize)));
  const bounds = sliceBounds(lastId, slices);

  let loaded = first.length;
  // Id space each slice has read past, so progress can be shown as one share.
  const sliceStart = bounds.map((b) => (b.from ? idPosition(b.from) : start));
  const sliceEnd = bounds.map((b, i) => (b.before ? idPosition(b.before) : SPACE));
  const sliceRead = bounds.map(() => 0);
  const report = () => {
    const read = sliceRead.reduce((sum, n) => sum + n, start);
    onProgress?.({ loaded, fraction: Math.min(1, read / SPACE) });
  };
  report();

  const parts = await Promise.all(
    bounds.map(async (bound, i) => {
      const rows: T[] = [];
      let next: KeysetBounds = bound;
      for (;;) {
        const page = await fetchPage(next, pageSize);
        rows.push(...page);
        loaded += page.length;
        if (page.length < pageSize) {
          sliceRead[i] = sliceEnd[i] - sliceStart[i];
          report();
          return rows;
        }
        const cursor = page[page.length - 1].id;
        sliceRead[i] = Math.max(0, Math.min(sliceEnd[i], idPosition(cursor)) - sliceStart[i]);
        report();
        next = { after: cursor, before: bound.before };
      }
    }),
  );
  return first.concat(...parts);
}

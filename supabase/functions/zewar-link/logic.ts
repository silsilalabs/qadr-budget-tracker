// The zewar-link function's decisions, kept apart from Deno so tests can run them in Node.
//
// The browser sends { action, ... } with the person's own session. This side holds Zewar's
// link token, which never goes back to the browser.
//
//   status     { refresh?: boolean }   the link and Zewar's latest totals
//   connect    { code }                trade Zewar's one-time code for a link token
//   attach     { itemId }              remember which Net Worth item shows the total
//   move       { holdings }            add this app's metal holdings to Zewar
//   hide       { ids }                 the Zewar lines this person removed here, so they stay away
//   disconnect {}                      end the link on both sides

export const METALS = ["gold", "silver", "platinum", "palladium"] as const;
export type Metal = (typeof METALS)[number];

/** Totals for one metal and purity, as Zewar sends them. Money is in AED fils. */
export interface ZewarHolding {
  metal: Metal;
  fineness: number;
  pieceCount: number;
  weightMg: number;
  stonesFils: number;
  costFils: number;
}

export const INVESTMENT_KINDS = ["stock", "etf", "property"] as const;
export type InvestmentKind = (typeof INVESTMENT_KINDS)[number];

/**
 * One investment or property, already valued by Zewar in AED fils. valueFils is null while
 * Zewar has no price for it, which is not the same as being worth nothing.
 */
export interface ZewarInvestment {
  id: string;
  kind: InvestmentKind;
  name: string;
  valueFils: number | null;
  costFils: number;
  priceAt: string | null;
}

/** Which kinds this link may see. Null means an older Zewar, which shares jewellery only. */
export interface ZewarShares {
  jewellery: boolean;
  investments: boolean;
  property: boolean;
}

/** Stands for the jewellery item in the hidden list. Everything else there is a Zewar id. */
export const JEWELLERY_LINE = "jewellery";
export const MAX_INVESTMENTS = 1000;

export interface LinkRow {
  token: string;
  item_id: string | null;
  summary: ZewarHolding[];
  can_import: boolean;
  synced_at: string | null;
  shares: ZewarShares | null;
  investments: ZewarInvestment[];
  /** Zewar lines removed in this app. They aren't added again until shown again in Settings. */
  hidden: string[];
}

/** What Zewar's function answered. */
export interface ZewarReply {
  status: number;
  body: unknown;
}

export interface LinkContext {
  now: Date;
  load(): Promise<LinkRow | null>;
  save(row: LinkRow): Promise<void>;
  remove(): Promise<void>;
  ownsItem(itemId: string): Promise<boolean>;
  /**
   * False while the database hasn't had 20270101000100_zewar_investments.sql: then only
   * jewellery works, as before, and nothing about investments is passed on.
   */
  investmentsStored?(): boolean;
  /** Calls Zewar's function. Throws when Zewar can't be reached. */
  zewar(action: string, payload: Record<string, unknown>, token?: string): Promise<ZewarReply>;
}

export interface LinkResult {
  status: number;
  body: Record<string, unknown>;
}

/** How long Zewar's totals are used before asking again. */
export const SYNC_MAX_AGE_MS = 15 * 60 * 1000;
export const MAX_MOVE = 200;

const CODE_RE = /^ZW-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
const TOKEN_RE = /^zwt_[A-Za-z0-9_-]{20,100}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "zw abcd efgh jkmn" -> "ZW-ABCD-EFGH-JKMN", or null when it can't be a Zewar code. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 60) return null;
  const letters = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const body = letters.startsWith("ZW") ? letters.slice(2) : letters;
  if (body.length !== 12) return null;
  const code = `ZW-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8)}`;
  return CODE_RE.test(code) ? code : null;
}

function wholeInRange(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

function parseShares(input: unknown): ZewarShares | null | undefined {
  if (input === undefined) return null;
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const r = input as Record<string, unknown>;
  return { jewellery: r.jewellery === true, investments: r.investments === true, property: r.property === true };
}

function parseInvestment(raw: unknown): ZewarInvestment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" && UUID_RE.test(r.id) ? r.id.toLowerCase() : null;
  const kind = INVESTMENT_KINDS.find((k) => k === r.kind);
  const name = typeof r.name === "string" ? r.name.trim().slice(0, 120) : null;
  const valueFils = r.valueFils === null ? null : wholeInRange(r.valueFils, 0, 1e15);
  const costFils = r.costFils === null || r.costFils === undefined ? 0 : wholeInRange(r.costFils, 0, 1e15);
  const priceAt =
    typeof r.priceAt === "string" && !Number.isNaN(Date.parse(r.priceAt)) ? new Date(r.priceAt).toISOString() : null;
  if (!id || !kind || name === null || (r.valueFils !== null && valueFils === null) || costFils === null) return null;
  return { id, kind, name, valueFils, costFils, priceAt };
}

/** Reads Zewar's summary answer, or null when it isn't one. */
export function parseSummary(
  body: unknown,
): { holdings: ZewarHolding[]; canImport: boolean; shares: ZewarShares | null; investments: ZewarInvestment[] } | null {
  if (!body || typeof body !== "object") return null;
  const root = body as Record<string, unknown>;
  if (!Array.isArray(root.holdings) || root.holdings.length > 100) return null;
  const holdings: ZewarHolding[] = [];
  for (const raw of root.holdings) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const metal = METALS.find((m) => m === r.metal);
    const fineness = wholeInRange(r.fineness, 1, 1000);
    const pieceCount = wholeInRange(r.pieceCount, 0, 1_000_000);
    const weightMg = wholeInRange(r.weightMg, 0, 1e12);
    const stonesFils = wholeInRange(r.stonesFils, 0, 1e15);
    const costFils = wholeInRange(r.costFils, 0, 1e15);
    if (!metal || fineness === null || pieceCount === null || weightMg === null || stonesFils === null || costFils === null)
      return null;
    holdings.push({ metal, fineness, pieceCount, weightMg, stonesFils, costFils });
  }
  const shares = parseShares(root.shares);
  if (shares === undefined) return null;
  // A line that can't be read is never taken as sold, so one bad line keeps the last summary.
  const investments: ZewarInvestment[] = [];
  if (shares && root.investments !== undefined) {
    if (!Array.isArray(root.investments) || root.investments.length > MAX_INVESTMENTS) return null;
    const seen = new Set<string>();
    for (const raw of root.investments) {
      const investment = parseInvestment(raw);
      if (!investment) return null;
      if (seen.has(investment.id)) continue;
      seen.add(investment.id);
      // Only kinds this link shares are kept, whatever else comes.
      if (investment.kind === "property" ? !shares.property : !shares.investments) continue;
      investments.push(investment);
    }
  }
  return {
    holdings: shares && !shares.jewellery ? [] : holdings,
    canImport: root.canImport === true,
    shares,
    investments,
  };
}

/** The hidden list as sent by the browser, or an error to show. */
export function parseHidden(input: unknown): string[] | string {
  if (!Array.isArray(input) || input.length > MAX_INVESTMENTS + 1) return "Choose the Zewar lines to hide.";
  const out = new Set<string>();
  for (const raw of input) {
    if (raw === JEWELLERY_LINE) out.add(JEWELLERY_LINE);
    else if (typeof raw === "string" && UUID_RE.test(raw)) out.add(raw.toLowerCase());
    else return "Choose the Zewar lines to hide.";
  }
  return [...out].sort();
}

/** A holding this app sends to Zewar. The id is the Net Worth item's, so a retry is safe. */
export interface MoveHolding {
  id: string;
  name: string;
  metal: Metal;
  fineness: number;
  weightMg: number;
  costFils: number | null;
}

export function parseMoveHoldings(input: unknown): MoveHolding[] | string {
  if (!Array.isArray(input) || input.length === 0) return "Choose the holdings to move.";
  if (input.length > MAX_MOVE) return `Move up to ${MAX_MOVE} holdings at a time.`;
  const out: MoveHolding[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return "One of the holdings isn't complete.";
    const r = raw as Record<string, unknown>;
    const metal = METALS.find((m) => m === r.metal);
    const fineness = wholeInRange(r.fineness, 1, 1000);
    const weightMg = wholeInRange(r.weightMg, 1, 1_000_000_000);
    const costFils = r.costFils === null || r.costFils === undefined ? null : wholeInRange(r.costFils, 0, 1e15);
    const id = typeof r.id === "string" && UUID_RE.test(r.id) ? r.id.toLowerCase() : null;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 120) : "";
    if (!id || !metal || fineness === null || weightMg === null || (r.costFils != null && costFils === null))
      return "One of the holdings isn't complete.";
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, metal, fineness, weightMg, costFils });
  }
  return out;
}

function view(ctx: LinkContext, row: LinkRow, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const stored = ctx.investmentsStored?.() ?? true;
  return {
    connected: true,
    itemId: row.item_id,
    holdings: row.summary,
    canImport: row.can_import,
    syncedAt: row.synced_at,
    // Without the new columns, investments couldn't be kept or hidden, so none are passed on.
    shares: stored ? row.shares : null,
    investments: stored ? row.investments : [],
    hidden: stored ? row.hidden : [],
    canHide: stored,
    ...extra,
  };
}

const ENDED = { connected: false, ended: true };

function zewarError(reply: ZewarReply, fallback: string): string {
  const body = reply.body as Record<string, unknown> | null;
  const message = body && typeof body.error === "string" ? body.error.trim() : "";
  // Zewar's own messages are short and written for people; anything else gets ours.
  return reply.status === 400 && message && message.length <= 200 ? message : fallback;
}

/** Asks Zewar for fresh totals. Returns null when Zewar ended the link. */
async function sync(ctx: LinkContext, row: LinkRow): Promise<{ row: LinkRow; stale: boolean } | null> {
  let reply: ZewarReply;
  try {
    reply = await ctx.zewar("summary", {}, row.token);
  } catch {
    return { row, stale: true };
  }
  if (reply.status === 401) {
    await ctx.remove();
    return null;
  }
  const parsed = reply.status === 200 ? parseSummary(reply.body) : null;
  if (!parsed) return { row, stale: true };
  // Without the new columns, "jewellery isn't shared" can't be kept, and its empty totals
  // would read as owning nothing. Keep the last totals instead.
  if (ctx.investmentsStored && !ctx.investmentsStored() && parsed.shares && !parsed.shares.jewellery) {
    return { row, stale: true };
  }
  const next: LinkRow = {
    ...row,
    summary: parsed.holdings,
    can_import: parsed.canImport,
    shares: parsed.shares,
    investments: parsed.investments,
    synced_at: ctx.now.toISOString(),
  };
  await ctx.save(next);
  return { row: next, stale: false };
}

function isDue(row: LinkRow, now: Date): boolean {
  return !row.synced_at || now.getTime() - Date.parse(row.synced_at) >= SYNC_MAX_AGE_MS;
}

export async function handleAction(body: Record<string, unknown>, ctx: LinkContext): Promise<LinkResult> {
  const action = body.action;

  if (action === "status") {
    const row = await ctx.load();
    if (!row) return { status: 200, body: { connected: false } };
    if (body.refresh !== true && !isDue(row, ctx.now)) return { status: 200, body: view(ctx, row) };
    const synced = await sync(ctx, row);
    if (!synced) return { status: 200, body: ENDED };
    return { status: 200, body: view(ctx, synced.row, synced.stale ? { stale: true } : {}) };
  }

  if (action === "connect") {
    const code = normalizeCode(body.code);
    if (!code) return { status: 400, body: { error: "Enter the code from Zewar, like ZW-ABCD-EFGH-JKMN." } };
    let reply: ZewarReply;
    try {
      reply = await ctx.zewar("exchange", { code });
    } catch {
      return { status: 502, body: { error: "Zewar couldn't be reached. Try again in a moment." } };
    }
    const token = (reply.body as Record<string, unknown> | null)?.token;
    if (reply.status !== 200 || typeof token !== "string" || !TOKEN_RE.test(token)) {
      return {
        status: reply.status === 400 ? 400 : 502,
        body: { error: zewarError(reply, "Zewar couldn't connect just now. Try again in a moment.") },
      };
    }
    const previous = await ctx.load();
    if (previous && previous.token !== token) {
      try {
        await ctx.zewar("revoke", {}, previous.token);
      } catch {
        // The old link lapses on Zewar's side when the person disconnects there.
      }
    }
    const row: LinkRow = {
      token,
      item_id: previous?.item_id ?? null,
      summary: [],
      can_import: false,
      synced_at: null,
      shares: null,
      investments: [],
      // Lines hidden before stay hidden after connecting again.
      hidden: previous?.hidden ?? [],
    };
    await ctx.save(row);
    const synced = await sync(ctx, row);
    if (!synced) return { status: 200, body: ENDED };
    return { status: 200, body: view(ctx, synced.row, synced.stale ? { stale: true } : {}) };
  }

  if (action === "attach") {
    const itemId = typeof body.itemId === "string" && UUID_RE.test(body.itemId) ? body.itemId.toLowerCase() : null;
    if (!itemId) return { status: 400, body: { error: "Choose a Net Worth item." } };
    const row = await ctx.load();
    if (!row) return { status: 200, body: { connected: false } };
    if (!(await ctx.ownsItem(itemId))) return { status: 403, body: { error: "Choose one of your own items." } };
    const next = { ...row, item_id: itemId };
    await ctx.save(next);
    return { status: 200, body: view(ctx, next) };
  }

  if (action === "move") {
    const holdings = parseMoveHoldings(body.holdings);
    if (typeof holdings === "string") return { status: 400, body: { error: holdings } };
    const row = await ctx.load();
    if (!row) return { status: 200, body: { connected: false } };
    let reply: ZewarReply;
    try {
      reply = await ctx.zewar("import", { holdings }, row.token);
    } catch {
      return { status: 502, body: { error: "Zewar couldn't be reached. Nothing was moved." } };
    }
    if (reply.status === 401) {
      await ctx.remove();
      return { status: 200, body: ENDED };
    }
    const ids = (reply.body as Record<string, unknown> | null)?.ids;
    if (reply.status !== 200 || !Array.isArray(ids)) {
      return {
        status: reply.status === 400 ? 400 : 502,
        body: { error: zewarError(reply, "Zewar couldn't take the holdings just now. Nothing was removed here.") },
      };
    }
    // Only ids this request sent count, so a confused answer can't remove anything else.
    const sent = new Set(holdings.map((h) => h.id));
    const moved = [...new Set(ids.filter((id): id is string => typeof id === "string").map((id) => id.toLowerCase()))].filter(
      (id) => sent.has(id),
    );
    const synced = await sync(ctx, row);
    if (!synced) return { status: 200, body: { ...ENDED, moved } };
    return { status: 200, body: view(ctx, synced.row, { moved, ...(synced.stale ? { stale: true } : {}) }) };
  }

  if (action === "hide") {
    const hidden = parseHidden(body.ids);
    if (typeof hidden === "string") return { status: 400, body: { error: hidden } };
    const row = await ctx.load();
    if (!row) return { status: 200, body: { connected: false } };
    if (ctx.investmentsStored && !ctx.investmentsStored()) {
      return { status: 400, body: { error: "Removing one Zewar line needs a database update first." } };
    }
    const next = { ...row, hidden };
    await ctx.save(next);
    return { status: 200, body: view(ctx, next) };
  }

  if (action === "disconnect") {
    const row = await ctx.load();
    if (row) {
      try {
        await ctx.zewar("revoke", {}, row.token);
      } catch {
        // Zewar shows the link as unused; it can be removed there too.
      }
      await ctx.remove();
    }
    return { status: 200, body: { connected: false } };
  }

  return { status: 400, body: { error: "Unknown action." } };
}

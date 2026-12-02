import { db } from "@workspace/db";
import { downloadsTable, signinEventsTable, siteVisitEventsTable, usersTable } from "@workspace/db";
import { sql, gte, and, isNotNull, eq } from "drizzle-orm";

export type Range = "day" | "week" | "month" | "year";

interface RangeConfig {
  truncUnit: "hour" | "day" | "week" | "month";
  intervalSql: string;
  bucketCount: number;
}

const RANGES: Record<Range, RangeConfig> = {
  day: { truncUnit: "hour", intervalSql: "24 hours", bucketCount: 24 },
  week: { truncUnit: "day", intervalSql: "7 days", bucketCount: 7 },
  month: { truncUnit: "day", intervalSql: "30 days", bucketCount: 30 },
  year: { truncUnit: "month", intervalSql: "12 months", bucketCount: 12 },
};

export async function getAnalytics(range: Range) {
  const cfg = RANGES[range];
  const since = new Date(Date.now() - intervalToMs(cfg.intervalSql));

  // Bucket each event source by truncated time
  // Keep the unit server-controlled, but render it as a SQL literal. PostgreSQL
  // cannot reliably resolve date_trunc's overloaded first argument when the
  // unit is sent as an untyped bound parameter by the pg driver.
  const trunc = (col: any) => sql<Date>`date_trunc(${sql.raw(`'${cfg.truncUnit}'`)}, ${col})`;

  const [downloads, signups, signins, newSubs, siteVisits] = await Promise.all([
    db
      .select({ bucket: trunc(downloadsTable.createdAt), count: sql<number>`count(*)` })
      .from(downloadsTable)
      .where(gte(downloadsTable.createdAt, since))
      .groupBy(trunc(downloadsTable.createdAt)),
    db
      .select({ bucket: trunc(usersTable.createdAt), count: sql<number>`count(*)` })
      .from(usersTable)
      .where(gte(usersTable.createdAt, since))
      .groupBy(trunc(usersTable.createdAt)),
    db
      .select({ bucket: trunc(signinEventsTable.createdAt), count: sql<number>`count(*)` })
      .from(signinEventsTable)
      .where(gte(signinEventsTable.createdAt, since))
      .groupBy(trunc(signinEventsTable.createdAt)),
    // Count currently active subscribers by when their subscription started.
    // Expiry dates are in the future, so bucketing by expiry made recent
    // subscription activity disappear from the chart's current date range.
    db
      .select({ bucket: trunc(usersTable.subscriptionStartedAt), count: sql<number>`count(*)` })
      .from(usersTable)
      .where(and(
        gte(usersTable.subscriptionStartedAt, since),
        eq(usersTable.isSubscribed, true),
        isNotNull(usersTable.subscriptionPlan),
      ))
      .groupBy(trunc(usersTable.subscriptionStartedAt)),
    db
      .select({ bucket: trunc(siteVisitEventsTable.createdAt), count: sql<number>`count(*)` })
      .from(siteVisitEventsTable)
      .where(gte(siteVisitEventsTable.createdAt, since))
      .groupBy(trunc(siteVisitEventsTable.createdAt)),
  ]);

  // Build full bucket series so chart has zeros for empty periods
  const buckets = generateBucketSeries(since, cfg);

  const fill = (rows: { bucket: Date; count: number }[]) => {
    const map = new Map<string, number>();
    for (const r of rows) map.set(bucketKey(r.bucket, cfg.truncUnit), Number(r.count ?? 0));
    return map;
  };

  const dl = fill(downloads);
  const su = fill(signups);
  const si = fill(signins);
  const ns = fill(newSubs);
  const sv = fill(siteVisits);

  const series = buckets.map((b) => {
    const key = bucketKey(b, cfg.truncUnit);
    return {
      bucket: formatBucket(b, cfg.truncUnit),
      downloads: dl.get(key) ?? 0,
      signups: su.get(key) ?? 0,
      signins: si.get(key) ?? 0,
      newSubscribers: ns.get(key) ?? 0,
      siteVisits: sv.get(key) ?? 0,
    };
  });

  const totals = series.reduce(
    (acc, b) => {
      acc.downloads += b.downloads;
      acc.signups += b.signups;
      acc.signins += b.signins;
      acc.newSubscribers += b.newSubscribers;
      acc.siteVisits += b.siteVisits;
      return acc;
    },
    { downloads: 0, signups: 0, signins: 0, newSubscribers: 0, siteVisits: 0 },
  );

  return { range, buckets: series, totals };
}

function intervalToMs(interval: string): number {
  if (interval.includes("hour")) return 24 * 60 * 60 * 1000;
  if (interval.includes("days")) return parseInt(interval) * 24 * 60 * 60 * 1000;
  if (interval.includes("months")) return parseInt(interval) * 30 * 24 * 60 * 60 * 1000;
  return 24 * 60 * 60 * 1000;
}

function generateBucketSeries(since: Date, cfg: RangeConfig): Date[] {
  const buckets: Date[] = [];
  const now = new Date();
  const start = truncate(since, cfg.truncUnit);

  let cursor = start;
  while (cursor <= now && buckets.length < cfg.bucketCount + 5) {
    buckets.push(cursor);
    cursor = advance(cursor, cfg.truncUnit);
  }
  return buckets;
}

function truncate(d: Date, unit: RangeConfig["truncUnit"]): Date {
  const c = new Date(d);
  c.setSeconds(0, 0);
  if (unit === "hour") {
    c.setMinutes(0);
  } else if (unit === "day") {
    c.setMinutes(0); c.setHours(0);
  } else if (unit === "week") {
    c.setMinutes(0); c.setHours(0);
    const day = c.getDay();
    c.setDate(c.getDate() - day);
  } else if (unit === "month") {
    c.setMinutes(0); c.setHours(0); c.setDate(1);
  }
  return c;
}

function advance(d: Date, unit: RangeConfig["truncUnit"]): Date {
  const c = new Date(d);
  if (unit === "hour") c.setHours(c.getHours() + 1);
  else if (unit === "day") c.setDate(c.getDate() + 1);
  else if (unit === "week") c.setDate(c.getDate() + 7);
  else if (unit === "month") c.setMonth(c.getMonth() + 1);
  return c;
}

function bucketKey(d: Date, unit: RangeConfig["truncUnit"]): string {
  const t = truncate(d, unit);
  return t.toISOString();
}

function formatBucket(d: Date, unit: RangeConfig["truncUnit"]): string {
  if (unit === "hour") {
    return d.toLocaleTimeString("en-US", { hour: "numeric", hour12: true });
  }
  if (unit === "month") {
    return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

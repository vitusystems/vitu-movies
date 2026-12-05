import { eq } from "drizzle-orm";
import { db, siteSettingsTable } from "@workspace/db";

export const DEFAULT_DEVELOPER_API_PRICE_UGX = 70_000;
export const DEVELOPER_API_PRICE_SETTING_KEY = "developer_api_price_ugx";

export function getDeveloperApiPriceUgx(
  customPriceUgx: number | null | undefined,
  standardPriceUgx = DEFAULT_DEVELOPER_API_PRICE_UGX,
): number {
  return customPriceUgx ?? standardPriceUgx;
}

export async function getDeveloperApiBasePriceUgx(): Promise<number> {
  const [setting] = await db.select({ value: siteSettingsTable.value })
    .from(siteSettingsTable)
    .where(eq(siteSettingsTable.key, DEVELOPER_API_PRICE_SETTING_KEY))
    .limit(1);
  const value = Number(setting?.value);
  return Number.isSafeInteger(value) && value >= 1 && value <= 1_000_000_000
    ? value
    : DEFAULT_DEVELOPER_API_PRICE_UGX;
}

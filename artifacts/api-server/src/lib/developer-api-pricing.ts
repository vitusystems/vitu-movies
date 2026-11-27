export const DEFAULT_DEVELOPER_API_PRICE_UGX = 70_000;

export function getDeveloperApiPriceUgx(customPriceUgx: number | null | undefined): number {
  return customPriceUgx ?? DEFAULT_DEVELOPER_API_PRICE_UGX;
}

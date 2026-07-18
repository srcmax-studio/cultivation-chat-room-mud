import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { ItemDefinitionData } from "../../content/catalog/ContentTypes.js";

export interface ShopQuote {
  unitPrice: bigint;
  economyId: string | null;
  supplyBps: number;
  demandBps: number;
  taxBps: number;
}

function divideCeiling(value: bigint, divisor: bigint): bigint {
  return (value + divisor - 1n) / divisor;
}

export class ShopEconomyService {
  constructor(private readonly catalog: ContentCatalog) {}

  quote(item: ItemDefinitionData): ShopQuote {
    const economy = this.catalog.shopEconomyForItem(item.id);
    if (!economy) {
      return {
        unitPrice: BigInt(item.price),
        economyId: null,
        supplyBps: 10_000,
        demandBps: 10_000,
        taxBps: 0,
      };
    }
    const marketPrice = divideCeiling(
      BigInt(item.price) * BigInt(economy.demandBps),
      BigInt(economy.supplyBps),
    );
    return {
      unitPrice: divideCeiling(
        marketPrice * BigInt(10_000 + economy.taxBps),
        10_000n,
      ),
      economyId: economy.id,
      supplyBps: economy.supplyBps,
      demandBps: economy.demandBps,
      taxBps: economy.taxBps,
    };
  }
}

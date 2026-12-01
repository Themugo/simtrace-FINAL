import { CellTowerProvider, CellTowerQuery, CellTowerRecord } from "../../providers/cell-tower.provider.js";

/**
 * Provider registry for authoritative cell-tower datasets/APIs.
 * The cleanup deliberately fails closed when no provider is configured; it never
 * substitutes invented/sample tower coordinates for production intelligence.
 */
export class CellTowerService {
  private readonly providers = new Map<string, CellTowerProvider>();

  register(provider: CellTowerProvider): void {
    this.providers.set(provider.id, provider);
  }

  async lookup(query: CellTowerQuery): Promise<CellTowerRecord[]> {
    const providers = [...this.providers.values()];
    if (providers.length === 0) {
      throw new Error("No cell-tower data provider is configured");
    }

    let lastError: unknown;
    for (const provider of providers) {
      try {
        const result = await provider.lookup(query);
        if (result.length) return result;
      } catch (error) {
        lastError = error;
      }
    }

    if (lastError) throw lastError;
    return [];
  }

  async health(): Promise<Record<string, { healthy: boolean; latencyMs?: number }>> {
    const entries = await Promise.all(
      [...this.providers.values()].map(async (provider) => [provider.id, await provider.healthCheck()] as const)
    );
    return Object.fromEntries(entries);
  }
}

export const cellTowerService = new CellTowerService();

export interface CellTowerQuery {
  organizationId: string;
  countryCode?: string;
  mcc?: string;
  mnc?: string;
  lac?: string;
  cellId?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
}

export interface CellTowerRecord {
  towerId: string;
  mcc?: string;
  mnc?: string;
  lac?: string;
  cellId?: string;
  latitude: number;
  longitude: number;
  operator?: string;
  source: string;
  observedAt?: Date;
}

export interface CellTowerProvider {
  readonly id: string;
  readonly displayName: string;
  lookup(query: CellTowerQuery): Promise<CellTowerRecord[]>;
  healthCheck(): Promise<{ healthy: boolean; latencyMs?: number }>;
}

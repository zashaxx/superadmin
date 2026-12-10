import type { AdminData } from "../domain/models";

export interface AdminSnapshot {
  data: AdminData;
  failures: string[];
  unavailable: boolean;
}
export interface AdminRepository {
  loadSnapshot(
    permissions: readonly string[],
    previous: AdminData,
    signal: AbortSignal,
  ): Promise<AdminSnapshot>;
}

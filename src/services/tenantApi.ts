// Stable facade for existing feature imports. HTTP concerns live in the adapter.

export { resourcePaths } from "../adapters/http/resourcePaths";
export type { RequestOptions } from "../adapters/http/TenantApi";
export {
  ApiError,
  createIdempotencyKey,
  TenantApi,
} from "../adapters/http/TenantApi";
export { legalNextAction, tripActions, tripStages } from "../domain/trip";

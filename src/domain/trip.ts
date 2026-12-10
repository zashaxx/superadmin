export const tripStages = [
  "ASSIGNED",
  "PREPARING_TO_DEPART",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_AT_PICKUP",
  "PATIENT_ON_BOARD",
  "EN_ROUTE_TO_DESTINATION",
  "ARRIVED_AT_DESTINATION",
  "COMPLETED",
] as const;
export const tripActions = [
  "preparation",
  "departure-to-pickup",
  "arrival-at-pickup",
  "patient-boarding",
  "departure-to-destination",
  "arrival-at-destination",
  "completion",
] as const;
export function legalNextAction(status: string): string | undefined {
  const index = tripStages.indexOf(status as (typeof tripStages)[number]);
  return index >= 0 ? tripActions[index] : undefined;
}

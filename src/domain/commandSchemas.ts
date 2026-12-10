import { z } from "zod";

export const reasonSchema = z.string().trim().min(3);
const integerString = z.string().regex(/^\d+$/);
export const cashCollectionSchema = z.object({ amountMinor: integerString });
export const maintenanceFields = z.object({
  maintenanceType: z.string(),
  status: z.string(),
  scheduledFor: z.string(),
  notes: z.string(),
  odometerMeters: z.number().exactOptional(),
});
export const tripCompletionSchema = z.object({
  distanceMeters: integerString,
  finalFareMinor: integerString,
  pickupOdometerMeters: integerString,
  completionOdometerMeters: integerString,
  finalFareCurrency: z.literal("NPR"),
  finalFareProvenance: z.string().min(1),
});
export const uploadFileSchema = z.object({
  size: z
    .number()
    .positive()
    .max(15 * 1024 * 1024),
  type: z.enum(["application/pdf", "image/jpeg", "image/png"]),
});

import { Ambulance, ClipboardList, UserRound } from "lucide-react";
import { humanize } from "../lib/format";
import type { Ambulance as AmbulanceRecord, Booking, Driver } from "../types";
import { allItems, permits } from "./routes";

export function searchCommands(
  query: string,
  data: {
    can: (permission: string) => boolean;
    bookings: Booking[];
    ambulances: AmbulanceRecord[];
    drivers: Driver[];
  },
) {
  const q = query.trim().toLowerCase();
  const items = allItems
    .filter(
      (item) => item.id !== "signout" && permits(item.permission, data.can),
    )
    .filter((item) => item.label.toLowerCase().includes(q))
    .map((item) => ({ ...item, key: `page:${item.id}`, detail: "Navigate" }));
  if (q.length < 2) return items;

  if (data.can("booking.read"))
    items.push(
      ...data.bookings
        .filter((item) => item.bookingReference.toLowerCase().includes(q))
        .slice(0, 4)
        .map((item) => ({
          id: "bookings",
          key: `booking:${item.id}`,
          label: item.bookingReference,
          icon: ClipboardList,
          detail: humanize(item.status),
        })),
    );
  if (data.can("ambulance.read"))
    items.push(
      ...data.ambulances
        .filter((item) => item.plateNumber.toLowerCase().includes(q))
        .slice(0, 4)
        .map((item) => ({
          id: "ambulances",
          key: `ambulance:${item.id}`,
          label: item.plateNumber,
          icon: Ambulance,
          detail: humanize(item.operationalStatus),
        })),
    );
  if (data.can("driver.read"))
    items.push(
      ...data.drivers
        .filter((item) =>
          (item.displayName ?? item.name ?? "").toLowerCase().includes(q),
        )
        .slice(0, 4)
        .map((item) => ({
          id: "drivers",
          key: `driver:${item.id}`,
          label: item.displayName ?? item.name ?? item.id,
          icon: UserRound,
          detail: humanize(item.dutyStatus),
        })),
    );
  return items;
}

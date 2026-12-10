"use client";

import { Radio, RefreshCw } from "lucide-react";
import { useState } from "react";
import { trackingLocation } from "../domain/geography";
import { useAdmin } from "../state/AdminContext";
import AmbulanceCommunications from "./AmbulanceCommunications";
import OperationsMap from "./OperationsMap";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  NativeSelect,
  PageHeading,
} from "./ui";

export default function LiveTrackingScreen() {
  const { trips, ambulances, drivers, now, mode, connection, can, refresh } =
    useAdmin();
  const [selectedId, setSelectedId] = useState("");
  const active = trips.filter(
    (trip) => !["COMPLETED", "CANCELLED"].includes(trip.status),
  );
  const selected = active.find((trip) => trip.id === selectedId) ?? active[0];
  const ambulance = ambulances.find(
    (item) => item.id === selected?.ambulanceId,
  );
  const driver = drivers.find((item) => item.id === selected?.driverId);
  const location = trackingLocation(selected?.tracking, now);
  return (
    <div className="tracking-workspace">
      <PageHeading
        eyebrow="DISPATCH / TRACKING"
        title="Live response map"
        description="Track ambulance GPS, view front and back cameras, and speak to the assigned driver."
        actions={
          <>
            <Chip tone={connection === "LIVE" ? "teal" : "warning"}>
              <Radio size={16} />
              {mode === "demo" ? "DEMO TRACKING" : connection}
            </Chip>
            <Button
              compact
              variant="secondary"
              onClick={() => {
                void refresh();
              }}
            >
              <RefreshCw size={16} />
              Refresh positions
            </Button>
          </>
        }
      />
      {!can("trip.read") ? (
        <Card>
          <EmptyState
            title="Trip access required"
            description="Your staff profile needs trip access to select an ambulance."
          />
        </Card>
      ) : (
        <>
          <Card className="tracking-selector">
            <Field label="Ambulance to track">
              <NativeSelect
                className="select"
                value={selected?.id ?? ""}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {!active.length && (
                  <option value="">No active ambulance trips</option>
                )}
                {active.map((trip) => (
                  <option key={trip.id} value={trip.id}>
                    {ambulances.find((item) => item.id === trip.ambulanceId)
                      ?.plateNumber ?? trip.ambulanceId}{" "}
                    · {trip.bookingReference ?? trip.id}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {selected && (
              <div className="tracking-selection-summary">
                <strong>
                  {ambulance?.plateNumber ?? "Selected ambulance"}
                </strong>
                <span>
                  Driver:{" "}
                  {driver?.displayName ?? driver?.name ?? selected.driverId}
                </span>
                <Chip tone={location.freshness === "LIVE" ? "teal" : "warning"}>
                  {location.freshness}
                  {location.ageSeconds !== undefined
                    ? ` · ${location.ageSeconds}s old`
                    : ""}
                </Chip>
              </div>
            )}
          </Card>
          <Card>
            <OperationsMap
              large
              {...(selected && { selectedTripId: selected.id })}
              onSelectTrip={setSelectedId}
            />
          </Card>
          <p className="caption muted">
            Positions come from ambulance GPS. The overview refreshes every 10
            seconds; camera and audio connections are separate.
          </p>
          <AmbulanceCommunications {...(selected && { tripId: selected.id })} />
        </>
      )}
    </div>
  );
}

"use client";

import { Camera, Mic, MicOff, Radio, VideoOff } from "lucide-react";
import { useEffect, useRef } from "react";
import type {
  CameraPosition,
  MediaChannelState,
} from "../features/ambulance-media/domain";
import { useAmbulanceMedia } from "../features/ambulance-media/useAmbulanceMedia";
import { useAdmin } from "../state/AdminContext";
import { Button, Card, Chip } from "./ui";

function CameraPanel({
  camera,
  state,
  connect,
  disconnect,
}: {
  camera: CameraPosition;
  state: MediaChannelState<MediaStream>;
  connect: () => void;
  disconnect: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = state.stream ?? null;
    if (state.stream) void element.play().catch(() => undefined);
    return () => {
      element.srcObject = null;
    };
  }, [state.stream]);
  const label = camera === "front" ? "Front camera" : "Back camera";
  const active = state.phase === "live" || state.phase === "reconnecting";
  return (
    <section className="min-w-0 rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 p-4">
        <h3 className="flex items-center gap-2">
          <Camera size={18} />
          {label}
        </h3>
        <Chip
          tone={
            state.phase === "live"
              ? "teal"
              : state.phase === "error"
                ? "danger"
                : "neutral"
          }
        >
          {state.phase === "unconfigured"
            ? "Unavailable"
            : state.phase === "live"
              ? "Live"
              : state.phase === "connecting"
                ? "Connecting"
                : state.phase === "reconnecting"
                  ? "Reconnecting"
                  : "Disconnected"}
        </Chip>
      </div>
      <div className="relative aspect-video overflow-hidden bg-muted">
        <video
          ref={video}
          className="h-full w-full object-contain"
          autoPlay
          playsInline
          muted
          aria-label={`${label} ambulance video`}
        />
        {!active && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center text-muted-foreground">
            <VideoOff size={28} />
            <strong>
              {state.phase === "unconfigured"
                ? "Camera not configured"
                : state.phase === "connecting"
                  ? "Connecting camera…"
                  : state.phase === "error"
                    ? "Camera connection failed"
                    : "Camera disconnected"}
            </strong>
            <span className="text-sm">
              {state.phase === "unconfigured"
                ? "This ambulance has no available camera connection."
                : "Connect to view this ambulance camera."}
            </span>
          </div>
        )}
      </div>
      <div className="space-y-3 p-4">
        {state.error && (
          <p className="text-sm text-destructive" role="alert">
            {state.error}
          </p>
        )}
        <Button
          compact
          variant="secondary"
          disabled={state.phase === "unconfigured"}
          onClick={
            active || state.phase === "connecting" ? disconnect : connect
          }
        >
          {active || state.phase === "connecting"
            ? `Disconnect ${camera} camera`
            : `Connect ${camera} camera`}
        </Button>
      </div>
    </section>
  );
}

function CommunicationsSession({
  tripId,
  ambulanceId,
}: {
  tripId: string;
  ambulanceId: string;
}) {
  const { state, connect, disconnect } = useAmbulanceMedia(tripId, ambulanceId);
  const { can, mode, session } = useAdmin();
  const talkAllowed =
    session.role !== "observer" &&
    (can("dispatch.respond") || can("trip.transition"));
  const talking =
    state.talk.phase === "live" || state.talk.phase === "reconnecting";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(["front", "back"] as const).map((camera) => (
          <CameraPanel
            key={camera}
            camera={camera}
            state={state.cameras[camera]}
            connect={() => {
              void connect(camera);
            }}
            disconnect={() => disconnect(camera)}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border p-4">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2">
            <Radio size={18} />
            Driver communication
          </h3>
          <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            {!talkAllowed
              ? "Your staff profile cannot transmit audio to the driver."
              : state.talk.phase === "unconfigured"
                ? "Driver audio not configured"
                : state.talk.phase === "connecting"
                  ? "Connecting microphone to the driver…"
                  : talking
                    ? "Microphone is transmitting to the driver. Stop talking to end transmission."
                    : "Start talking to send your microphone audio to this trip's driver."}
          </p>
          {state.talk.error && (
            <p className="mt-2 text-sm text-destructive" role="alert">
              {state.talk.error}
            </p>
          )}
        </div>
        <Button
          variant={talking ? "danger" : "primary"}
          disabled={!talkAllowed || state.talk.phase === "unconfigured"}
          onClick={() => {
            if (talking || state.talk.phase === "connecting")
              disconnect("talk");
            else void connect("talk");
          }}
        >
          {talking || state.talk.phase === "connecting" ? (
            <MicOff size={18} />
          ) : (
            <Mic size={18} />
          )}
          {talking || state.talk.phase === "connecting"
            ? "Stop talking"
            : "Talk to driver"}
        </Button>
      </div>
      {mode === "demo" && (
        <p className="text-sm text-muted-foreground">
          Demo mode does not connect ambulance cameras or transmit microphone
          audio.
        </p>
      )}
    </div>
  );
}

export default function AmbulanceCommunications({
  tripId,
  ambulanceId,
}: {
  tripId?: string;
  ambulanceId?: string;
}) {
  const { trips, can } = useAdmin();
  const trip = trips.find(
    (item) =>
      item.id === tripId ||
      (!tripId &&
        item.ambulanceId === ambulanceId &&
        !["COMPLETED", "CANCELLED"].includes(item.status)),
  );
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4">
        <h2>Ambulance cameras & driver audio</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Front and back cameras, with staff microphone transmission to the
          assigned driver.
        </p>
      </div>
      {!can("trip.read") || !can("tracking.read") ? (
        <p className="text-sm text-muted-foreground">
          Your staff profile cannot access this trip's communications.
        </p>
      ) : !trip || ["COMPLETED", "CANCELLED"].includes(trip.status) ? (
        <p className="text-sm text-muted-foreground">
          Select an active ambulance trip to view cameras and contact its
          driver.
        </p>
      ) : (
        <CommunicationsSession
          key={`${trip.id}:${trip.ambulanceId}`}
          tripId={trip.id}
          ambulanceId={trip.ambulanceId}
        />
      )}
    </Card>
  );
}

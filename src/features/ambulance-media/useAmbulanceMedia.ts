"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useAdmin } from "../../state/AdminContext";
import { BrowserWebRtcAdapter } from "./BrowserWebRtcAdapter";
import { readIceConfiguration } from "./configuration";
import { MediaController } from "./MediaController";

const frontWhepUrl = process.env.NEXT_PUBLIC_AMBULANCE_FRONT_WHEP_URL;
const backWhepUrl = process.env.NEXT_PUBLIC_AMBULANCE_BACK_WHEP_URL;
const talkWhipUrl = process.env.NEXT_PUBLIC_AMBULANCE_TALK_WHIP_URL;
const configuration = {
  ...(frontWhepUrl !== undefined && { frontWhepUrl }),
  ...(backWhepUrl !== undefined && { backWhepUrl }),
  useGatewayCookies:
    process.env.NEXT_PUBLIC_AMBULANCE_MEDIA_USE_COOKIES === "true",
  ...readIceConfiguration(process.env.NEXT_PUBLIC_AMBULANCE_ICE_SERVERS),
};
export function useAmbulanceMedia(tripId: string, ambulanceId: string) {
  const { session, mode, can } = useAdmin();
  const readAllowed = can("tracking.read") && can("trip.read");
  const talkAllowed =
    readAllowed &&
    session.role !== "observer" &&
    (can("dispatch.respond") || can("trip.transition"));
  const controller = useMemo(
    () =>
      new MediaController(
        new BrowserWebRtcAdapter(
          mode === "live" && session.token && readAllowed
            ? {
                ...configuration,
                ...(talkAllowed &&
                  talkWhipUrl !== undefined && { talkWhipUrl }),
              }
            : {},
        ),
        {
          tenantId: session.tenantId,
          facilityId: session.facilityId,
          tripId,
          ambulanceId,
        },
      ),
    [
      session.tenantId,
      session.facilityId,
      tripId,
      ambulanceId,
      session.token,
      mode,
      readAllowed,
      talkAllowed,
    ],
  );
  useEffect(() => {
    controller.activate();
    return () => controller.dispose();
  }, [controller]);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  return {
    state,
    connect: (channel: "front" | "back" | "talk") =>
      controller.connect(channel),
    disconnect: (channel: "front" | "back" | "talk") =>
      controller.disconnect(channel),
  };
}

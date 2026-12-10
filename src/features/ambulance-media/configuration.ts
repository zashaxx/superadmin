import { z } from "zod";

const iceUrl = z.string().regex(/^(?:stun|stuns|turn|turns):[^\s]+$/);
const iceServersSchema = z.array(
  z.object({
    urls: z.union([iceUrl.transform((url) => [url]), z.array(iceUrl).min(1)]),
    username: z.string().exactOptional(),
    credential: z.string().exactOptional(),
  }),
);

/** Optional ICE servers for gateways reached through NAT; malformed config never opens capture. */
export function readIceConfiguration(value: string | undefined): {
  rtcConfiguration?: RTCConfiguration;
  configurationError?: string;
} {
  if (!value?.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    const iceServers = iceServersSchema.parse(parsed);
    return { rtcConfiguration: { iceServers } };
  } catch {
    return {
      configurationError:
        "The ambulance media connection configuration is invalid.",
    };
  }
}

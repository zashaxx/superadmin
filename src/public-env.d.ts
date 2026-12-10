// Next inlines statically named NEXT_PUBLIC_ properties in client bundles.
declare namespace NodeJS {
  interface ProcessEnv {
    readonly NEXT_PUBLIC_API_BASE_URL?: string;
    readonly NEXT_PUBLIC_DEMO_MODE?: string;
    readonly NEXT_PUBLIC_MAP_TILE_URL?: string;
    readonly NEXT_PUBLIC_MAP_ATTRIBUTION?: string;
    readonly NEXT_PUBLIC_AMBULANCE_FRONT_WHEP_URL?: string;
    readonly NEXT_PUBLIC_AMBULANCE_BACK_WHEP_URL?: string;
    readonly NEXT_PUBLIC_AMBULANCE_TALK_WHIP_URL?: string;
    readonly NEXT_PUBLIC_AMBULANCE_MEDIA_USE_COOKIES?: string;
    readonly NEXT_PUBLIC_AMBULANCE_ICE_SERVERS?: string;
  }
}

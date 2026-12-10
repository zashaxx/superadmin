// Next substitutes NEXT_PUBLIC_* only for statically named environment reads in client modules.
declare namespace NodeJS {
  interface ProcessEnv {
    readonly RESQ_DOCUMENT_STORAGE_ORIGINS?: string;
    readonly NEXT_PUBLIC_ROOT_DOMAIN?: string;
    readonly NEXT_PUBLIC_PLATFORM_HOST?: string;
    readonly NEXT_PUBLIC_API_BASE_URL?: string;
    readonly NEXT_PUBLIC_DEMO_MODE?: string;
    readonly NEXT_PUBLIC_APP_ENV?: string;
    readonly NEXT_PUBLIC_SUPPORT_URL?: string;
  }
}

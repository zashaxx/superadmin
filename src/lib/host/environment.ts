import { z } from "zod";

const variables = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).optional(),
  NEXT_PUBLIC_APP_ENV: z
    .enum(["development", "production", "staging", "test"])
    .optional(),
  RESQ_ROOT_DOMAIN: z.string().optional(),
  NEXT_PUBLIC_ROOT_DOMAIN: z.string().optional(),
  RESQ_PLATFORM_HOST: z.string().optional(),
  NEXT_PUBLIC_PLATFORM_HOST: z.string().optional(),
  NEXT_PUBLIC_API_BASE_URL: z.string().optional(),
  VITE_API_BASE_URL: z.string().optional(),
  NEXT_PUBLIC_DEMO_MODE: z.enum(["true", "false"]).optional(),
  VITE_DEMO_MODE: z.enum(["true", "false"]).optional(),
  NEXT_PUBLIC_SUPPORT_URL: z.string().optional(),
});

function validRoot(root: string) {
  return (
    root.length <= 253 &&
    root
      .split(".")
      .every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) &&
    (root === "localhost" ||
      root.endsWith(".localhost") ||
      root === "resqnepal.com" ||
      root.endsWith(".resqnepal.com"))
  );
}

export function readWebEnvironment(
  input: Readonly<Record<string, string | undefined>>,
) {
  const vars = variables.parse(input);
  const appEnv = vars.NEXT_PUBLIC_APP_ENV ?? vars.NODE_ENV ?? "development";
  const hosted = appEnv === "production" || appEnv === "staging";
  const root =
    vars.RESQ_ROOT_DOMAIN ??
    vars.NEXT_PUBLIC_ROOT_DOMAIN ??
    (hosted ? "resqnepal.com" : "resq.localhost");
  if (
    !validRoot(root) ||
    (vars.NEXT_PUBLIC_ROOT_DOMAIN && root !== vars.NEXT_PUBLIC_ROOT_DOMAIN)
  )
    throw new Error("Invalid console root domain.");
  const platform = `admin.${root}`;
  if (
    [vars.RESQ_PLATFORM_HOST, vars.NEXT_PUBLIC_PLATFORM_HOST].some(
      (host) => host && host !== platform,
    )
  )
    throw new Error("Platform host must match the console root.");
  const demo = (vars.NEXT_PUBLIC_DEMO_MODE ?? vars.VITE_DEMO_MODE) === "true";
  if (demo && (hosted || vars.NODE_ENV === "production"))
    throw new Error("Demo mode is available only in local development.");
  const localRoot = root === "localhost" || root.endsWith(".localhost");
  const api =
    vars.NEXT_PUBLIC_API_BASE_URL ||
    vars.VITE_API_BASE_URL ||
    (localRoot ? `http://api.${root}:8080` : `https://api.${root}`);
  const parsed = z.url().safeParse(api);
  if (!parsed.success) throw new Error("Invalid API origin.");
  const origin = new URL(parsed.data);
  const demoHost =
    demo &&
    localRoot &&
    (origin.hostname === "127.0.0.1" || origin.hostname.endsWith(`.${root}`));
  if (
    origin.origin !== api ||
    (!demoHost && origin.hostname !== `api.${root}`) ||
    (origin.protocol !== "https:" &&
      !(localRoot && origin.protocol === "http:"))
  )
    throw new Error(
      "The console API must use its configured, same-site origin.",
    );
  const support = vars.NEXT_PUBLIC_SUPPORT_URL || "";
  if (
    support &&
    !(
      support.startsWith("mailto:") &&
      z.email().safeParse(support.slice(7)).success
    )
  ) {
    const help = URL.parse(support);
    if (help?.protocol !== "https:" || help.username || help.password)
      throw new Error("Invalid console support link.");
  }
  return { root, platform, api, demo, appEnv, support };
}

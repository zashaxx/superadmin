import type { paths } from "./generated";

type ParametersOf<Path extends string> =
  Path extends `${string}{${infer Parameter}}${infer Rest}`
    ? Parameter | ParametersOf<Rest>
    : never;

/** Bind a documented resource template without permitting parameter values to introduce path segments. */
export function endpoint<Path extends keyof paths>(
  template: Path,
  parameters: Readonly<Record<ParametersOf<Path>, string>>,
): string;
export function endpoint(
  template: string,
  parameters: Readonly<Record<string, string>>,
): string {
  return template.replace(/\{([^/{}]+)\}/g, (_placeholder, name: string) => {
    const value = parameters[name];
    if (!value || !/^[A-Za-z0-9_-]{1,128}$/.test(value))
      throw new Error("Invalid resource identifier.");
    return encodeURIComponent(value);
  });
}

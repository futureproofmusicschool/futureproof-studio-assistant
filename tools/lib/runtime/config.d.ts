export type DataRootSource = "env" | "pointer" | "external" | "in-checkout";
export interface ResolveOptions {
  env?: Record<string, string | undefined>;
  repoRoot?: string;
  platform?: string;
  homedir?: string;
}
export function defaultDataRoot(): string;
export function resolveDataRoot(options?: ResolveOptions): { path: string; source: DataRootSource };
export function externalDefaultRoot(options?: Omit<ResolveOptions, "repoRoot">): string;
export function hasData(directory: string): boolean;
export function parseEnv(source: string): Record<string, string>;
export const IN_CHECKOUT_DIR: string;

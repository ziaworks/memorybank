/**
 * Sign-in needs these three variables. Without them Auth.js throws on every
 * request, so pages check this first and show a setup notice instead of a 500.
 */
const REQUIRED_AUTH_VARS = ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"] as const;

export function missingAuthVars(): string[] {
  return REQUIRED_AUTH_VARS.filter((name) => !process.env[name]);
}

export function isAuthConfigured(): boolean {
  return missingAuthVars().length === 0;
}

// Where the game server (Cloudflare Worker) lives.
// Production builds get it from VITE_SERVER_URL (set in the GitHub Actions workflow).
const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;

export const SERVER_URL: string | null = fromEnv
  ? fromEnv.replace(/^http/, 'ws').replace(/\/$/, '')
  : import.meta.env.DEV
    ? `ws://${location.hostname}:8787`
    : null;

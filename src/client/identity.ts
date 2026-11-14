// Per-browser identity. The token is a secret that lets you rejoin your seat after a reload.

// In dev, `?p=2` gives a tab its own identity so one browser can play several seats.
const devProfile = import.meta.env.DEV ? new URLSearchParams(location.search).get('p') : null;
const suffix = devProfile ? `.${devProfile}` : '';
const TOKEN_KEY = `frontier.token${suffix}`;
const NAME_KEY = `frontier.name${suffix}`;

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function write(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode: identity lasts for this tab only */
  }
}

let memoryToken: string | null = null;

export function getToken(): string {
  const existing = read(TOKEN_KEY) ?? memoryToken;
  if (existing && existing.length >= 16) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  memoryToken = token;
  write(TOKEN_KEY, token);
  return token;
}

export function getName(): string {
  return read(NAME_KEY) ?? '';
}

export function saveName(name: string) {
  write(NAME_KEY, name);
}

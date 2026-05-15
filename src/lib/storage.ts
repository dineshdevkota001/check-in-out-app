// Per-room identity stored in localStorage so users don't have to
// retype on every reload. Keyed by room code so a single browser
// can be a member of multiple rooms.

const KEY = "check-in-out:identities:v1";

export interface Identity {
  roomCode: string;
  roomId: string;
  memberId: string;
  username: string;
  displayName: string;
}

type Store = Record<string, Identity>;

function read(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function getIdentity(roomCode: string): Identity | null {
  return read()[roomCode.toUpperCase()] ?? null;
}

export function saveIdentity(identity: Identity) {
  const store = read();
  store[identity.roomCode.toUpperCase()] = identity;
  write(store);
}

export function clearIdentity(roomCode: string) {
  const store = read();
  delete store[roomCode.toUpperCase()];
  write(store);
}

const LAST_ROOM_KEY = "check-in-out:last-room";

export function getLastRoom(): string | null {
  return localStorage.getItem(LAST_ROOM_KEY);
}

export function setLastRoom(code: string | null) {
  if (code) localStorage.setItem(LAST_ROOM_KEY, code.toUpperCase());
  else localStorage.removeItem(LAST_ROOM_KEY);
}

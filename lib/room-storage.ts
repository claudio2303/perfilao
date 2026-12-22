type RoomLike = { code: string };
type SupabaseConfig = { url: string; serviceKey: string; anonKey: string };

const globalMemory = typeof globalThis !== 'undefined'
  ? globalThis as typeof globalThis & { __perfilRooms?: Map<string, RoomLike> }
  : undefined;
if (globalMemory && !globalMemory.__perfilRooms) globalMemory.__perfilRooms = new Map();
const memoryRooms = globalMemory?.__perfilRooms;
const memoryLocks = new Map<string, Promise<void>>();
const roomTtlSeconds = 60 * 60 * 24 * 7;

function supabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && serviceKey && anonKey) return { url: url.replace(/\/+$/, ''), serviceKey, anonKey };
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Room storage is not configured. Set Supabase URL, anon key, and service role key.');
  }
  return null;
}

async function supabaseRequest<T>(
  config: SupabaseConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${config.url}${path}`, {
    ...init,
    headers: {
      apikey: config.serviceKey,
      Authorization: `Bearer ${config.serviceKey}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
    cache: 'no-store',
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Supabase request failed (${response.status}): ${body}`);
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return text ? JSON.parse(text) as T : undefined as T;
}

function tablePath(query: string) {
  return `/rest/v1/perfilao_rooms${query}`;
}

export async function publishRoomUpdate(code: string) {
  const config = supabaseConfig();
  if (!config) return;
  await supabaseRequest(config, '/realtime/v1/api/broadcast', {
    method: 'POST',
    body: JSON.stringify({
      messages: [{
        topic: `perfilao:room:${code}`,
        event: 'room-updated',
        payload: { code },
      }],
    }),
  });
}

export async function getRoom<T extends RoomLike>(code: string): Promise<T | undefined> {
  const config = supabaseConfig();
  if (!config) return memoryRooms?.get(code) as T | undefined;
  const rows = await supabaseRequest<Array<{ room: T }>>(
    config,
    tablePath(`?code=eq.${encodeURIComponent(code)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=room`),
  );
  return rows[0]?.room;
}

export async function saveRoom<T extends RoomLike>(room: T) {
  const config = supabaseConfig();
  if (!config) {
    memoryRooms?.set(room.code, room);
    return;
  }
  await supabaseRequest(config, tablePath('?on_conflict=code'), {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      code: room.code,
      room,
      expires_at: new Date(Date.now() + roomTtlSeconds * 1000).toISOString(),
    }),
  });
  await publishRoomUpdate(room.code);
}

export async function createRoom<T extends RoomLike>(room: T) {
  const config = supabaseConfig();
  if (!config) {
    if (!memoryRooms) throw new Error('Local room storage is unavailable.');
    if (memoryRooms.has(room.code)) return false;
    memoryRooms.set(room.code, room);
    return true;
  }
  const rows = await supabaseRequest<Array<{ code: string }>>(config, tablePath('?on_conflict=code'), {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({
      code: room.code,
      room,
      expires_at: new Date(Date.now() + roomTtlSeconds * 1000).toISOString(),
    }),
  });
  return rows.length > 0;
}

export async function deleteRoom(code: string) {
  const config = supabaseConfig();
  if (!config) {
    memoryRooms?.delete(code);
    return;
  }
  await supabaseRequest(config, tablePath(`?code=eq.${encodeURIComponent(code)}`), { method: 'DELETE' });
  await publishRoomUpdate(code);
}

export async function withRoomLock<T>(code: string, operation: () => Promise<T>): Promise<T> {
  const config = supabaseConfig();
  if (!config) {
    const previous = memoryLocks.get(code) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => { release = resolve; });
    memoryLocks.set(code, current);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (memoryLocks.get(code) === current) memoryLocks.delete(code);
    }
  }

  const lockToken = crypto.randomUUID();
  let acquired = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await supabaseRequest<boolean>(config, '/rest/v1/rpc/perfilao_claim_room_lock', {
      method: 'POST',
      body: JSON.stringify({ p_code: code, p_token: lockToken, p_lease_seconds: 30 }),
    });
    if (result) {
      acquired = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!acquired) throw new Error('The room is busy. Please retry the request.');

  try {
    return await operation();
  } finally {
    await supabaseRequest(config, tablePath(`?code=eq.${encodeURIComponent(code)}&lock_token=eq.${encodeURIComponent(lockToken)}`), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ lock_token: null, lock_until: null }),
    });
  }
}

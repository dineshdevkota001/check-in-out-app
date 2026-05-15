import { supabase } from "./supabase";
import type { Room } from "./types";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1

function generateCode(len = 6): string {
  let out = "";
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  for (let i = 0; i < len; i++) out += ALPHABET[buf[i] % ALPHABET.length];
  return out;
}

export async function findRoomByCode(code: string): Promise<Room | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  const { data, error } = await supabase
    .from("rooms")
    .select("*")
    .eq("code", normalized)
    .maybeSingle();
  if (error) throw error;
  return (data as Room | null) ?? null;
}

export async function createRoom(name?: string): Promise<Room> {
  // Try a few times in the (very unlikely) event of a code collision.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const { data, error } = await supabase
      .from("rooms")
      .insert({ code, name: name?.trim() || null })
      .select()
      .single();
    if (!error && data) return data as Room;
    if (error && error.code !== "23505") throw error; // not a unique violation
  }
  throw new Error("Could not allocate a room code, try again.");
}

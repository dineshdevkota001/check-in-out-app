import { useState } from "react";
import { createRoom, findRoomByCode } from "../lib/rooms";
import { getIdentity, type Identity } from "../lib/storage";
import type { Room } from "../lib/types";

interface Props {
  onEnter: (room: Room, identity: Identity | null) => void;
}

export default function RoomEntry({ onEnter }: Props) {
  const [mode, setMode] = useState<"join" | "create">("join");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      let room: Room | null;
      if (mode === "create") {
        room = await createRoom(name);
      } else {
        room = await findRoomByCode(code);
        if (!room) {
          setErr("No room with that code.");
          setBusy(false);
          return;
        }
      }
      const identity = getIdentity(room.code);
      onEnter(room, identity && identity.roomId === room.id ? identity : null);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <div className="mb-3 text-4xl">🏠</div>
        <h1 className="text-2xl font-semibold tracking-tight">Home Check-In</h1>
        <p className="mt-1 text-sm text-slate-500">
          See who's home before you lock the door.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
          <button
            className={`rounded-lg py-2 transition ${
              mode === "join" ? "bg-white text-slate-900 shadow" : "text-slate-500"
            }`}
            onClick={() => setMode("join")}
            type="button"
          >
            Join room
          </button>
          <button
            className={`rounded-lg py-2 transition ${
              mode === "create" ? "bg-white text-slate-900 shadow" : "text-slate-500"
            }`}
            onClick={() => setMode("create")}
            type="button"
          >
            Create room
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "join" ? (
            <Field label="Room code">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ABC123"
                maxLength={12}
                autoFocus
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-lg font-mono tracking-widest uppercase focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </Field>
          ) : (
            <Field label="Room name (optional)">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. The Smith Family"
                autoFocus
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </Field>
          )}

          {err && <div className="text-sm text-rose-600">{err}</div>}

          <button
            type="submit"
            disabled={busy || (mode === "join" && !code.trim())}
            className="w-full rounded-xl bg-slate-900 py-3 text-white font-medium transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "…" : mode === "join" ? "Join" : "Create room"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      {children}
    </label>
  );
}

import { useState } from "react";
import { supabase } from "../lib/supabase";
import { saveIdentity, type Identity } from "../lib/storage";
import {
  STATUS_EMOJI,
  STATUS_LABEL,
  type MemberStatus,
  type Room,
} from "../lib/types";

interface Props {
  room: Room;
  onJoined: (identity: Identity) => void;
  onLeave: () => void;
}

const USERNAME_RE = /^[a-z0-9_-]{2,24}$/;

function suggestUsername(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return base || "guest";
}

export default function JoinRoom({ room, onJoined, onLeave }: Props) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [status, setStatus] = useState<MemberStatus>("in");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const effectiveUsername = (
    usernameTouched ? username : suggestUsername(displayName)
  )
    .trim()
    .toLowerCase();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!displayName.trim()) {
      setErr("Please enter your name.");
      return;
    }
    if (!USERNAME_RE.test(effectiveUsername)) {
      setErr(
        "Username must be 2–24 chars, lowercase letters, numbers, dash or underscore."
      );
      return;
    }
    setBusy(true);
    try {
      const { data: inserted, error } = await supabase
        .from("members")
        .insert({
          room_id: room.id,
          username: effectiveUsername,
          display_name: displayName.trim(),
          status,
          status_description:
            status === "away" ? description.trim() || null : null,
        })
        .select()
        .single();
      const data = inserted as
        | { id: string; username: string; display_name: string }
        | null;
      if (error) {
        if (error.code === "23505") {
          setErr("That username is taken in this room — pick another.");
        } else {
          throw error;
        }
        setBusy(false);
        return;
      }
      if (!data) throw new Error("Member insert returned no row.");
      const identity: Identity = {
        roomCode: room.code,
        roomId: room.id,
        memberId: data.id,
        username: data.username,
        displayName: data.display_name,
      };
      saveIdentity(identity);
      onJoined(identity);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Could not join.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-6 text-center">
        <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
          Joining room
        </div>
        <div className="mt-1 font-mono text-2xl font-semibold tracking-widest">
          {room.code}
        </div>
        {room.name && <div className="text-sm text-slate-500">{room.name}</div>}
      </div>

      <form
        onSubmit={submit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <Field label="Your name" hint="Shown to other members.">
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Alex"
            autoFocus
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 focus:border-slate-900 focus:bg-white focus:outline-none"
          />
        </Field>

        <Field
          label="Username"
          hint="Used to tell devices apart. Two people can share a name; usernames must differ."
        >
          <input
            value={effectiveUsername}
            onChange={(e) => {
              setUsernameTouched(true);
              setUsername(e.target.value.toLowerCase());
            }}
            placeholder="alex-phone"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
          />
        </Field>

        <Field label="Right now I'm…">
          <div className="grid grid-cols-3 gap-2">
            {(["in", "out", "away"] as MemberStatus[]).map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setStatus(s)}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium transition ${
                  status === s
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                }`}
              >
                <span className="text-xl">{STATUS_EMOJI[s]}</span>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </Field>

        {status === "away" && (
          <Field label="Note (optional)">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Staying at a friend's place tonight."
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </Field>
        )}

        {err && <div className="text-sm text-rose-600">{err}</div>}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-slate-900 py-3 font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
        >
          {busy ? "Joining…" : "Join room"}
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="w-full text-sm text-slate-500 hover:text-slate-900"
        >
          ← Use a different room
        </button>
      </form>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      {children}
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </label>
  );
}

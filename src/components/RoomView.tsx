import { useCallback, useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { supabase } from "../lib/supabase";
import { clearIdentity, saveIdentity, type Identity } from "../lib/storage";
import {
  STATUS_EMOJI,
  STATUS_LABEL,
  type Member,
  type MemberStatus,
  type PlannedStatus,
  type Room,
} from "../lib/types";
import PlannedAbsencesEditor from "./PlannedAbsencesEditor";

interface Props {
  room: Room;
  identity: Identity;
  onIdentityChange: (identity: Identity) => void;
  onLeave: () => void;
}

function todayISO() {
  return format(new Date(), "yyyy-MM-dd");
}

const USERNAME_RE = /^[a-z0-9_-]{2,24}$/;

export default function RoomView({
  room,
  identity,
  onIdentityChange,
  onLeave,
}: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [planned, setPlanned] = useState<PlannedStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPlanner, setShowPlanner] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [draftDescription, setDraftDescription] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraftName, setProfileDraftName] = useState("");
  const [profileDraftUsername, setProfileDraftUsername] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const me = members.find((m) => m.id === identity.memberId) ?? null;

  // ---- initial load ---------------------------------------------------
  const loadAll = useCallback(async () => {
    const [membersRes, plannedRes] = await Promise.all([
      supabase
        .from("members")
        .select("*")
        .eq("room_id", room.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("planned_statuses")
        .select("*, members!inner(room_id)")
        .eq("members.room_id", room.id)
        .gte("date", todayISO())
        .order("date", { ascending: true }),
    ]);
    if (membersRes.data) setMembers(membersRes.data as Member[]);
    if (plannedRes.data) {
      // strip the joined members.room_id field
      setPlanned(
        (plannedRes.data as Array<PlannedStatus & { members?: unknown }>).map(
          ({ members: _m, ...rest }) => rest as PlannedStatus,
        ),
      );
    }
    setLoading(false);
  }, [room.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ---- realtime -------------------------------------------------------
  useEffect(() => {
    const channel = supabase
      .channel(`room:${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "members",
          filter: `room_id=eq.${room.id}`,
        },
        (payload) => {
          setMembers((prev) => {
            if (payload.eventType === "INSERT") {
              const row = payload.new as Member;
              if (prev.some((m) => m.id === row.id)) return prev;
              return [...prev, row];
            }
            if (payload.eventType === "UPDATE") {
              const row = payload.new as Member;
              return prev.map((m) => (m.id === row.id ? row : m));
            }
            if (payload.eventType === "DELETE") {
              const row = payload.old as Member;
              return prev.filter((m) => m.id !== row.id);
            }
            return prev;
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "planned_statuses" },
        (payload) => {
          // We can't filter by room on the server (no FK column), so
          // we filter here against the members we know about.
          const memberIds = new Set(
            members.length ? members.map((m) => m.id) : [identity.memberId],
          );
          const row = (payload.new ?? payload.old) as PlannedStatus;
          if (!memberIds.has(row.member_id)) {
            // Could be a new member's plan; safest to refetch lightly.
            loadAll();
            return;
          }
          setPlanned((prev) => {
            if (payload.eventType === "INSERT") {
              const r = payload.new as PlannedStatus;
              if (prev.some((p) => p.id === r.id)) return prev;
              return [...prev, r].sort((a, b) => a.date.localeCompare(b.date));
            }
            if (payload.eventType === "UPDATE") {
              const r = payload.new as PlannedStatus;
              return prev.map((p) => (p.id === r.id ? r : p));
            }
            if (payload.eventType === "DELETE") {
              const r = payload.old as PlannedStatus;
              return prev.filter((p) => p.id !== r.id);
            }
            return prev;
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room.id, identity.memberId, loadAll, members]);

  // ---- mutations ------------------------------------------------------
  async function setMyStatus(
    status: MemberStatus,
    description?: string | null,
  ) {
    if (!me) return;
    // Optimistic
    setMembers((prev) =>
      prev.map((m) =>
        m.id === me.id
          ? {
              ...m,
              status,
              status_description: description ?? null,
              updated_at: new Date().toISOString(),
            }
          : m,
      ),
    );
    const update: Partial<Member> = {
      status,
      status_description: description ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from("members")
      .update(update)
      .eq("id", me.id);
    if (error) console.error(error);
  }

  function openProfileEditor() {
    if (!me) return;
    setProfileDraftName(me.display_name);
    setProfileDraftUsername(me.username);
    setProfileErr(null);
    setEditingProfile(true);
  }

  async function saveProfile() {
    if (!me) return;
    const newName = profileDraftName.trim();
    const newUsername = profileDraftUsername.trim().toLowerCase();
    if (!newName) {
      setProfileErr("Name can't be empty.");
      return;
    }
    if (!USERNAME_RE.test(newUsername)) {
      setProfileErr(
        "Username must be 2–24 chars: lowercase letters, numbers, dash or underscore.",
      );
      return;
    }
    if (newName === me.display_name && newUsername === me.username) {
      setEditingProfile(false);
      return;
    }

    setProfileBusy(true);
    setProfileErr(null);
    const update: Partial<Member> = {
      display_name: newName,
      username: newUsername,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from("members")
      .update(update)
      .eq("id", me.id)
      .select()
      .single();
    setProfileBusy(false);
    if (error) {
      if (error.code === "23505") {
        setProfileErr("That username is already taken in this room.");
      } else {
        setProfileErr(error.message);
      }
      return;
    }
    const updated = data as Member;
    setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    const nextIdentity: Identity = {
      ...identity,
      username: updated.username,
      displayName: updated.display_name,
    };
    saveIdentity(nextIdentity);
    onIdentityChange(nextIdentity);
    setEditingProfile(false);
  }

  // "Sign out" on this device — keeps the member in the room so the
  // same username can log back in from any device.
  function signOut() {
    if (!confirm("Sign out of this room on this device?")) return;
    clearIdentity(room.code);
    onLeave();
  }

  async function deleteMe() {
    if (
      !confirm(
        "Permanently remove your member from this room? This affects every device using this username.",
      )
    )
      return;
    if (me) await supabase.from("members").delete().eq("id", me.id);
    clearIdentity(room.code);
    onLeave();
  }

  // ---- derived --------------------------------------------------------
  const sortedMembers = useMemo(() => {
    const order: Record<MemberStatus, number> = { in: 0, out: 1, away: 2 };
    return [...members].sort(
      (a, b) =>
        order[a.status] - order[b.status] ||
        a.display_name.localeCompare(b.display_name),
    );
  }, [members]);

  const counts = useMemo(() => {
    const c = { in: 0, out: 0, away: 0 } as Record<MemberStatus, number>;
    for (const m of members) c[m.status]++;
    return c;
  }, [members]);

  const myPlanned = useMemo(
    () => planned.filter((p) => p.member_id === identity.memberId),
    [planned, identity.memberId],
  );

  const plannedByMember = useMemo(() => {
    const map = new Map<string, PlannedStatus[]>();
    for (const p of planned) {
      if (!map.has(p.member_id)) map.set(p.member_id, []);
      map.get(p.member_id)!.push(p);
    }
    return map;
  }, [planned]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center text-slate-400">
        Loading room…
      </div>
    );
  }

  if (!me) {
    return (
      <div className="mx-auto max-w-md p-6 pt-20 text-center">
        <p className="mb-4 text-slate-600">
          We couldn't find your member entry in this room — it may have been
          removed.
        </p>
        <button
          onClick={() => {
            clearIdentity(room.code);
            onLeave();
          }}
          className="rounded-xl bg-slate-900 px-5 py-2.5 text-white"
        >
          Rejoin
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24">
      {/* ---- header ---- */}
      <header className="mb-6 flex items-start justify-between">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Room
          </div>
          <div className="font-mono text-xl font-semibold tracking-widest">
            {room.code}
          </div>
          {room.name && (
            <div className="text-sm text-slate-500">{room.name}</div>
          )}
        </div>
        <button
          onClick={signOut}
          className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          title="Sign out on this device. Your member stays in the room and can log in from elsewhere."
        >
          Sign out
        </button>
      </header>

      {/* ---- door status banner ---- */}
      <DoorBanner counts={counts} />

      {/* ---- my card ---- */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-1 text-xs font-medium uppercase tracking-wider text-slate-500">
          You
        </div>
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="text-lg font-semibold">{me.display_name}</div>
              {!editingProfile && (
                <button
                  onClick={openProfileEditor}
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  title="Edit your name and username"
                >
                  Edit
                </button>
              )}
            </div>
            <div className="font-mono text-xs text-slate-400">
              @{me.username}
            </div>
          </div>
          <StatusPill status={me.status} />
        </div>

        {editingProfile && (
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Edit profile
            </div>
            <label className="block">
              <div className="mb-1 text-xs font-medium text-slate-600">
                Display name
              </div>
              <input
                value={profileDraftName}
                onChange={(e) => setProfileDraftName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <div className="mb-1 text-xs font-medium text-slate-600">
                Username
              </div>
              <input
                value={profileDraftUsername}
                onChange={(e) =>
                  setProfileDraftUsername(e.target.value.toLowerCase())
                }
                placeholder="username"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none"
              />
              <div className="mt-1 text-[11px] text-slate-400">
                Used to log back in from another device. Must be unique within
                this room.
              </div>
            </label>
            {profileErr && (
              <div className="text-xs text-rose-600">{profileErr}</div>
            )}
            <div className="flex gap-2">
              <button
                onClick={saveProfile}
                disabled={profileBusy}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
              >
                {profileBusy ? "Saving…" : "Save"}
              </button>
              <button
                onClick={() => setEditingProfile(false)}
                disabled={profileBusy}
                className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(["in", "out", "away"] as MemberStatus[]).map((s) => {
            const active = me.status === s;
            return (
              <button
                key={s}
                onClick={() => {
                  if (s === "away") {
                    setDraftDescription(me.status_description ?? "");
                    setEditingDescription(true);
                    setMyStatus("away", me.status_description ?? null);
                  } else {
                    setMyStatus(s, null);
                    setEditingDescription(false);
                  }
                }}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium transition ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                }`}
              >
                <span className="text-2xl">{STATUS_EMOJI[s]}</span>
                {STATUS_LABEL[s]}
              </button>
            );
          })}
        </div>

        {me.status === "away" && (
          <div className="mt-4">
            {editingDescription ? (
              <div className="space-y-2">
                <textarea
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  rows={2}
                  placeholder="Add a note (e.g. staying at a friend's)…"
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      await setMyStatus(
                        "away",
                        draftDescription.trim() || null,
                      );
                      setEditingDescription(false);
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Save note
                  </button>
                  <button
                    onClick={() => setEditingDescription(false)}
                    className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => {
                  setDraftDescription(me.status_description ?? "");
                  setEditingDescription(true);
                }}
                className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-left text-sm text-slate-600 hover:border-slate-400"
              >
                {me.status_description || (
                  <span className="text-slate-400">+ Add a note</span>
                )}
              </button>
            )}
          </div>
        )}

        <button
          onClick={() => setShowPlanner((v) => !v)}
          className="mt-4 flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 hover:border-slate-300"
        >
          <span>
            Plan upcoming days{" "}
            {myPlanned.length > 0 && (
              <span className="ml-1 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] text-white">
                {myPlanned.length}
              </span>
            )}
          </span>
          <span className="text-slate-400">{showPlanner ? "▲" : "▼"}</span>
        </button>

        {showPlanner && (
          <div className="mt-3">
            <PlannedAbsencesEditor
              memberId={identity.memberId}
              planned={myPlanned}
            />
          </div>
        )}

        <button
          onClick={deleteMe}
          className="mt-4 w-full rounded-lg px-3 py-2 text-xs text-rose-600 hover:bg-rose-50"
        >
          Remove me from this room
        </button>
      </section>

      {/* ---- everyone else ---- */}
      <section className="mt-6">
        <h2 className="mb-2 px-1 text-xs font-medium uppercase tracking-wider text-slate-500">
          Everyone in this room
        </h2>
        <ul className="space-y-2">
          {sortedMembers.map((m) => (
            <li
              key={m.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold">
                    {m.display_name}
                    {m.id === me.id && (
                      <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase tracking-wide text-slate-500">
                        you
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-xs text-slate-400">
                    @{m.username}
                  </div>
                </div>
                <StatusPill status={m.status} />
              </div>
              {m.status === "away" && m.status_description && (
                <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  {m.status_description}
                </div>
              )}
              {(plannedByMember.get(m.id)?.length ?? 0) > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Upcoming
                  </div>
                  <ul className="space-y-1 text-sm">
                    {plannedByMember.get(m.id)!.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center gap-2 text-slate-600"
                      >
                        <span>{STATUS_EMOJI[p.status]}</span>
                        <span className="font-medium text-slate-700">
                          {format(parseISO(p.date), "EEE, MMM d")}
                        </span>
                        <span className="text-slate-400">
                          · {STATUS_LABEL[p.status]}
                        </span>
                        {p.description && (
                          <span className="ml-1 truncate text-slate-500">
                            — {p.description}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function StatusPill({ status }: { status: MemberStatus }) {
  const styles: Record<MemberStatus, string> = {
    in: "bg-emerald-100 text-emerald-700",
    out: "bg-amber-100 text-amber-700",
    away: "bg-slate-200 text-slate-700",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${styles[status]}`}
    >
      <span>{STATUS_EMOJI[status]}</span>
      {STATUS_LABEL[status]}
    </span>
  );
}

function DoorBanner({ counts }: { counts: Record<MemberStatus, number> }) {
  const everyoneAccountedFor = counts.in === 0 && counts.out + counts.away > 0;
  const someoneOut = counts.out > 0;

  let tone = "bg-emerald-50 border-emerald-200 text-emerald-900";
  let icon = "🏠";
  let title = `${counts.in} home`;
  let sub = "Door should stay unlocked.";

  if (everyoneAccountedFor && !someoneOut) {
    tone = "bg-slate-900 border-slate-900 text-white";
    icon = "🔒";
    title = "Everyone is away";
    sub = "Safe to lock up — no one is expected back tonight.";
  } else if (everyoneAccountedFor && someoneOut) {
    tone = "bg-amber-50 border-amber-200 text-amber-900";
    icon = "⚠️";
    title = `Nobody home, ${counts.out} still out`;
    sub = "Don't lock — someone is coming back.";
  } else if (someoneOut) {
    tone = "bg-emerald-50 border-emerald-200 text-emerald-900";
    icon = "🏠";
    title = `${counts.in} home · ${counts.out} out`;
    sub = `${counts.out} expected back today.`;
  }

  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${tone}`}>
      <div className="flex items-center gap-3">
        <div className="text-3xl">{icon}</div>
        <div>
          <div className="text-base font-semibold">{title}</div>
          <div className="text-sm opacity-80">{sub}</div>
        </div>
      </div>
    </div>
  );
}

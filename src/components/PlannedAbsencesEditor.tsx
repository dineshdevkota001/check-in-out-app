import { useMemo, useState } from "react";
import { addDays, format, parseISO } from "date-fns";
import { supabase } from "../lib/supabase";
import {
  STATUS_EMOJI,
  STATUS_LABEL,
  type PlannedStatus,
} from "../lib/types";

interface Props {
  memberId: string;
  planned: PlannedStatus[];
}

type PlanStatus = PlannedStatus["status"];

export default function PlannedAbsencesEditor({ memberId, planned }: Props) {
  const today = useMemo(() => format(new Date(), "yyyy-MM-dd"), []);
  const [showAdd, setShowAdd] = useState(false);
  const [startDate, setStartDate] = useState(format(addDays(new Date(), 1), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(format(addDays(new Date(), 1), "yyyy-MM-dd"));
  const [status, setStatus] = useState<PlanStatus>("away");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function eachDate(start: string, end: string): string[] {
    const out: string[] = [];
    let cur = parseISO(start);
    const last = parseISO(end);
    while (cur <= last) {
      out.push(format(cur, "yyyy-MM-dd"));
      cur = addDays(cur, 1);
    }
    return out;
  }

  async function addRange(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (endDate < startDate) {
      setErr("End date can't be before start date.");
      return;
    }
    if (startDate < today) {
      setErr("Pick today or a future date.");
      return;
    }
    setBusy(true);
    try {
      const dates = eachDate(startDate, endDate);
      const rows = dates.map((d) => ({
        member_id: memberId,
        date: d,
        status,
        description: description.trim() || null,
      }));
      // upsert so re-adding an existing date just updates it
      const { error } = await supabase
        .from("planned_statuses")
        .upsert(rows, { onConflict: "member_id,date" });
      if (error) throw error;
      setShowAdd(false);
      setDescription("");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await supabase.from("planned_statuses").delete().eq("id", id);
  }

  async function updateOne(p: PlannedStatus, patch: Partial<PlannedStatus>) {
    await supabase
      .from("planned_statuses")
      .update(patch as Record<string, unknown>)
      .eq("id", p.id);
  }

  return (
    <div className="space-y-3">
      {planned.length === 0 ? (
        <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
          No upcoming days planned.
        </div>
      ) : (
        <ul className="space-y-2">
          {planned.map((p) => (
            <li
              key={p.id}
              className="rounded-xl border border-slate-200 bg-white p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg">{STATUS_EMOJI[p.status]}</span>
                  <div>
                    <div className="text-sm font-medium">
                      {format(parseISO(p.date), "EEE, MMM d")}
                    </div>
                    <div className="text-xs text-slate-500">
                      {STATUS_LABEL[p.status]}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() =>
                      updateOne(p, {
                        status: p.status === "away" ? "out" : "away",
                      })
                    }
                    title="Switch status"
                    className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                  >
                    Switch
                  </button>
                  <button
                    onClick={() => remove(p.id)}
                    className="rounded-lg px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
              {p.status === "away" && (
                <input
                  defaultValue={p.description ?? ""}
                  onBlur={(e) => {
                    const next = e.target.value.trim() || null;
                    if (next !== (p.description ?? null))
                      updateOne(p, { description: next });
                  }}
                  placeholder="Add a note…"
                  className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {showAdd ? (
        <form
          onSubmit={addRange}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                From
              </div>
              <input
                type="date"
                min={today}
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                To
              </div>
              <input
                type="date"
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["out", "away"] as PlanStatus[]).map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setStatus(s)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition ${
                  status === s
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-600"
                }`}
              >
                <span>{STATUS_EMOJI[s]}</span>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>

          {status === "away" && (
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Note (optional) — applies to all days in range"
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          )}

          {err && <div className="text-xs text-rose-600">{err}</div>}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 rounded-lg bg-slate-900 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {busy ? "Saving…" : "Add days"}
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          onClick={() => setShowAdd(true)}
          className="w-full rounded-xl border border-dashed border-slate-300 bg-white py-3 text-sm font-medium text-slate-600 hover:border-slate-400"
        >
          + Plan days out
        </button>
      )}
    </div>
  );
}

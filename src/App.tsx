import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "./lib/supabase";
import { getIdentity, getLastRoom, setLastRoom, type Identity } from "./lib/storage";
import { findRoomByCode } from "./lib/rooms";
import RoomEntry from "./components/RoomEntry";
import JoinRoom from "./components/JoinRoom";
import RoomView from "./components/RoomView";
import type { Room } from "./lib/types";

type Stage =
  | { kind: "loading" }
  | { kind: "pick-room" }
  | { kind: "join-room"; room: Room }
  | { kind: "in-room"; room: Room; identity: Identity };

export default function App() {
  const [stage, setStage] = useState<Stage>({ kind: "loading" });

  // On boot, try to restore the last room + identity.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setStage({ kind: "pick-room" });
      return;
    }
    (async () => {
      const last = getLastRoom();
      if (!last) {
        setStage({ kind: "pick-room" });
        return;
      }
      try {
        const room = await findRoomByCode(last);
        if (!room) {
          setLastRoom(null);
          setStage({ kind: "pick-room" });
          return;
        }
        const identity = getIdentity(room.code);
        if (identity && identity.roomId === room.id) {
          setStage({ kind: "in-room", room, identity });
        } else {
          setStage({ kind: "join-room", room });
        }
      } catch {
        setStage({ kind: "pick-room" });
      }
    })();
  }, []);

  if (!isSupabaseConfigured) {
    return <ConfigError />;
  }

  return (
    <div className="min-h-full">
      {stage.kind === "loading" && (
        <div className="flex h-screen items-center justify-center text-slate-400">
          Loading…
        </div>
      )}

      {stage.kind === "pick-room" && (
        <RoomEntry
          onEnter={(room, identity) => {
            setLastRoom(room.code);
            if (identity) setStage({ kind: "in-room", room, identity });
            else setStage({ kind: "join-room", room });
          }}
        />
      )}

      {stage.kind === "join-room" && (
        <JoinRoom
          room={stage.room}
          onJoined={(identity) =>
            setStage({ kind: "in-room", room: stage.room, identity })
          }
          onLeave={() => {
            setLastRoom(null);
            setStage({ kind: "pick-room" });
          }}
        />
      )}

      {stage.kind === "in-room" && (
        <RoomView
          room={stage.room}
          identity={stage.identity}
          onIdentityChange={(identity) =>
            setStage({ kind: "in-room", room: stage.room, identity })
          }
          onLeave={() => {
            setLastRoom(null);
            setStage({ kind: "pick-room" });
          }}
        />
      )}
    </div>
  );
}

function ConfigError() {
  return (
    <div className="mx-auto max-w-lg p-6 pt-20">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-900 shadow-sm">
        <h1 className="mb-2 text-lg font-semibold">Supabase not configured</h1>
        <p className="text-sm leading-relaxed">
          Set <code className="rounded bg-white/70 px-1">VITE_SUPABASE_URL</code> and{" "}
          <code className="rounded bg-white/70 px-1">VITE_SUPABASE_ANON_KEY</code> in
          your environment, then rebuild. See <code>README.md</code> for setup.
        </p>
      </div>
    </div>
  );
}

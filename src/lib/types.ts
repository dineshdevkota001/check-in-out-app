export type MemberStatus = "in" | "out" | "away";

export interface Room {
  id: string;
  code: string;
  name: string | null;
  created_at: string;
}

export interface Member {
  id: string;
  room_id: string;
  username: string;
  display_name: string;
  status: MemberStatus;
  status_description: string | null;
  status_until: string | null;
  updated_at: string;
  created_at: string;
}

export interface PlannedStatus {
  id: string;
  member_id: string;
  date: string; // YYYY-MM-DD
  status: Exclude<MemberStatus, "in">;
  description: string | null;
  created_at: string;
}

// Minimal Supabase typing — keeps the client typed without pulling
// in the generated schema file.
export interface Database {
  public: {
    Tables: {
      rooms: {
        Row: Room;
        Insert: Partial<Room> & { code: string };
        Update: Partial<Room>;
      };
      members: {
        Row: Member;
        Insert: Partial<Member> & {
          room_id: string;
          username: string;
          display_name: string;
        };
        Update: Partial<Member>;
      };
      planned_statuses: {
        Row: PlannedStatus;
        Insert: Partial<PlannedStatus> & {
          member_id: string;
          date: string;
          status: PlannedStatus["status"];
        };
        Update: Partial<PlannedStatus>;
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export const STATUS_LABEL: Record<MemberStatus, string> = {
  in: "In home",
  out: "Out of home",
  away: "Not coming today",
};

export const STATUS_EMOJI: Record<MemberStatus, string> = {
  in: "🏠",
  out: "🚶",
  away: "🌙",
};

import type { SheetContent } from "./sheet";

export interface Preferences {
  /** null: not chosen on this account yet. */
  theme: "system" | "light" | "dark" | null;
  accent: string | null;
  task_reminders: boolean;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
  /** Runs this server: sees the Administration page. Missing from older servers. */
  is_admin?: boolean;
  /** Missing from older servers. */
  preferences?: Preferences;
}

export interface MapSummary {
  id: string;
  title: string;
  folder_id: string | null;
  /** Set when the map is in a team's space. */
  team_id?: string | null;
  thumbnail_path: string | null;
  is_starred: boolean;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  revision: number;
  /** Your role on the map; maps shared with you also name their owner. */
  role?: MapRole;
  owner_name?: string | null;
}

export type MapRole = "owner" | "editor" | "viewer";

export type MapSort = "updated_desc" | "updated_asc" | "title_asc" | "title_desc" | "created_desc";
export type MapView = "active" | "starred" | "archived" | "trash" | "shared";

export interface PublicConfig {
  aiEnabled: boolean;
  /** The server's MindForge version. */
  version?: string;
}

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  team_id?: string | null;
  created_at: string;
}

export type TeamRole = "owner" | "member";

export interface Team {
  id: string;
  name: string;
  role: TeamRole;
  member_count: number;
  created_at: string;
}

export interface TeamMember {
  user_id: string;
  display_name: string;
  email: string;
  role: TeamRole;
}

export interface VersionSummary {
  id: string;
  map_id: string;
  created_at: string;
  label: string | null;
  is_auto: boolean;
}

export interface VersionDetail extends VersionSummary {
  sheets: { id: string; title: string; position: number; content: SheetContent }[];
}

export interface TemplateSummary {
  id: string;
  name: string;
  category: string;
  description: string;
  is_builtin: boolean;
  is_skeleton: boolean;
  preview: SheetContent;
  /** Shared with everyone in this team. */
  team_id?: string | null;
  team_name?: string | null;
  /** Yours, or a team template in a team you own. */
  can_delete?: boolean;
}

export interface SearchHit {
  map_id: string;
  map_title: string;
  sheet_id: string;
  sheet_title: string;
  topic_id: string;
  text: string;
  /** The attached file the words were found in; absent for the topic itself. */
  file?: string | null;
}

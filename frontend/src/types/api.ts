export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface MapSummary {
  id: string;
  title: string;
  folder_id: string | null;
  thumbnail_path: string | null;
  is_starred: boolean;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  revision: number;
}

export type MapSort = "updated_desc" | "updated_asc" | "title_asc" | "title_desc" | "created_desc";
export type MapView = "active" | "starred" | "archived" | "trash";

export interface PublicConfig {
  aiEnabled: boolean;
}

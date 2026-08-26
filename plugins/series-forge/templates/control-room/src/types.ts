export type Shot = {
  shot_id: string; scene_id: string; shot_order: number;
  start_time: string; end_time: string; duration_seconds: number;
  location_id: string; time_of_day: string;
  character_ids: string[]; wardrobe_ids: string[]; prop_ids: string[];
  shot_size: string; lens: string; camera_angle: string; camera_movement: string;
  subject_action: string; background_action: string; emotion: string;
  dialogue: string; voiceover: string; sfx: string; music: string;
  continuity_notes: string; start_frame_prompt: string; video_prompt: string;
  transition: string; reveal_stage: string;
};
export type ShotDoc = { episode_id: string; style_lock: string; shots: Shot[] };
export type Episode = {
  id: string; number: number; slug: string; title: string; title_alt: string;
  days: number[]; target_seconds: number; logline: string; pov: string;
  plot_a: string; plot_b?: string; hook: string; inciting_incident: string;
  turn_1: string; midpoint: string; turn_2: string; emotional_decision: string;
  cliffhanger: string; visual_motif: string; audio_motif: string;
  characters: string[]; speaking_characters: string[]; locations: string[];
  reveal_stage?: string;
};
export type Character = {
  id: string; name: string; name_alt: string; role: string; age: number;
  height_cm: number; silhouette_lock: string; arc_season: string; want: string;
  need: string; fear: string; secret: string; self_lie: string;
  identity_short: string; master_identity_prompt: string; negative_prompt: string;
  voice: { register: string; pace: string; texture: string; direction: string };
};
export type Location = {
  id: string; name: string; name_alt: string; story_function: string;
  palette: string; materials: string; light_day: string; light_night: string;
  sound: string; access: string; continuity_states: Record<string, string>;
};
export type Prop = {
  id: string; name: string; name_alt: string; class: string;
  function: string; description: string; continuity_states: string[];
};
export type WardrobeState = {
  id: string; character_id: string; episodes: string[]; garment: string;
  jewelry: string; hair: string; condition: string; injuries: string; carried?: string;
};
export type LedgerEntry = { id: string; ok: boolean; file?: string; costUsd?: number | null; skipped?: boolean };
export type Ledger = { batch: string; entries: Record<string, LedgerEntry>; summary?: { costUsd: number; minutes: number } };
export type Canon = {
  title: string; tagline?: string; season_title?: string; episode_count?: number;
  season_dir?: string; day_label_template?: string;
  limits: Record<string, number>;
  reveal?: { subject_id?: string; stages: string[]; per_episode: Record<string, string> } | null;
};
export type Data = {
  canon: Canon;
  characters: { characters: Character[]; global_negative: string };
  locations: { locations: Location[] };
  props: { props: Prop[] };
  wardrobe: { states: WardrobeState[] };
  relationships: { relationships: any[] };
  episodes: { episodes: Episode[] };
  timeline: { days: any[]; day_zero: any };
  pipeline: any;
  shots: ShotDoc[];
  ledgers: Ledger[];
};

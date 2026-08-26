/**
 * שכבת התצורה של series-forge.
 * מקור אמת יחיד: data/canon.json — כל הכלים קוראים ממנו, שום דבר אינו מקודד קשיח.
 */
import fs from "node:fs";
import path from "node:path";

export const ROOT = process.env.SERIES_ROOT || process.cwd();
export const p = (...s) => path.join(ROOT, ...s);
export const exists = (...s) => fs.existsSync(p(...s));
export const readJSON = (rel) => JSON.parse(fs.readFileSync(p(rel), "utf8"));
export const writeText = (rel, text) => {
  fs.mkdirSync(path.dirname(p(rel)), { recursive: true });
  fs.writeFileSync(p(rel), text);
};

export function loadCanon() {
  if (!exists("data/canon.json")) {
    throw new Error(
      "data/canon.json חסר.\nהרץ קודם:  node scripts/scaffold.mjs \"<שם הסדרה>\"\n" +
      "או ראה את הסקיל series-03-canon."
    );
  }
  const canon = readJSON("data/canon.json");
  // ברירות מחדל שמאפשרות לקאנון מינימלי לעבוד
  canon.limits = {
    episode_max_seconds: 300, episode_min_seconds: 180,
    shots_min: 18, shots_max: 28, max_shot_seconds: 14,
    max_locations_per_episode: 4, max_speaking_per_episode: 5,
    max_dialogue_words_per_line: 16, segment_max_seconds: 12,
    ...(canon.limits || {})
  };
  canon.reveal = canon.reveal || null;
  canon.forbidden = canon.forbidden || [];
  canon.locked_facts = canon.locked_facts || [];
  canon.knowledge_gates = canon.knowledge_gates || {};
  canon.geography = canon.geography || {};
  return canon;
}

/** טוען את כל שכבת הנתונים. חסר = null, כדי שהכלים יידעו לדווח במקום להתרסק. */
export function loadData() {
  const canon = loadCanon();
  const opt = (rel) => (exists(rel) ? readJSON(rel) : null);
  const shotsDir = p("data/shots");
  const shots = fs.existsSync(shotsDir)
    ? fs.readdirSync(shotsDir).filter((f) => f.endsWith(".json")).map((f) => readJSON(`data/shots/${f}`))
    : [];
  const ledgerDir = p("assets/_ledger");
  const ledgers = fs.existsSync(ledgerDir)
    ? fs.readdirSync(ledgerDir).filter((f) => f.endsWith(".json")).map((f) => readJSON(`assets/_ledger/${f}`))
    : [];
  return {
    canon,
    characters: opt("data/characters.json"),
    locations: opt("data/locations.json"),
    props: opt("data/props.json"),
    wardrobe: opt("data/wardrobe.json"),
    relationships: opt("data/relationships.json"),
    episodes: opt("data/episodes.json"),
    timeline: opt("data/timeline.json"),
    pipeline: opt("data/generation-pipeline.json"),
    shots, ledgers
  };
}

/** תיקיית הפרק. נגזרת מן הקאנון — לא מקודדת קשיח. */
export const episodeDir = (canon, ep) =>
  `${canon.season_dir || "seasons/season-01"}/episodes/${ep.id}-${ep.slug}`;

/** מזהי נכסים אחידים: S01E01_SC01_SH001 → s01e01-sc01-sh001 */
export const slug = (id) => id.toLowerCase().replace(/_/g, "-");

export const hms = (sec) => {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};
export const hhmmss = (sec) =>
  [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), Math.floor(sec % 60)]
    .map((n) => String(n).padStart(2, "0")).join(":");
export const toSec = (t) => {
  const a = t.split(":").map(Number);
  return a.length === 3 ? a[0] * 3600 + a[1] * 60 + a[2] : a[0] * 60 + a[1];
};

/** מקטעי גנרציה לשוט ארוך. מעל הסף מודלי וידאו מתחילים למרוף. */
export function segmentsFor(shot, limits) {
  if (shot.duration_seconds <= limits.max_shot_seconds) return null;
  const n = Math.ceil(shot.duration_seconds / limits.segment_max_seconds);
  const each = shot.duration_seconds / n;
  return Array.from({ length: n }, (_, i) => ({
    index: i + 1, of: n, seconds: Number(each.toFixed(1)),
    role: i === 0 ? "פתיחה — מתחיל מפריים הבסיס המאושר"
      : i === n - 1 ? "סיום — מתחיל מן הפריים האחרון של המקטע הקודם, מסיים על END FRAME"
      : "אמצע — מתחיל מן הפריים האחרון של המקטע הקודם"
  }));
}

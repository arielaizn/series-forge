#!/usr/bin/env node
/**
 * series-forge · ולידטור
 * אוכף את data/canon.json על כל שכבת הנתונים והמסמכים.
 * שימוש: node scripts/validate-series.mjs [--json]
 * יציאה 1 אם יש שגיאה קריטית.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT, p, exists, loadData, episodeDir, hms, writeText } from "./lib/config.mjs";

const ERRORS = [], WARNINGS = [], PASSES = [];
const err = (code, msg) => ERRORS.push({ code, msg });
const warn = (code, msg) => WARNINGS.push({ code, msg });
const pass = (m) => PASSES.push(m);

let D;
try { D = loadData(); } catch (e) { console.error(String(e.message)); process.exit(1); }
const { canon } = D;

const need = (v, name) => { if (!v) err("MISSING_DATA", `${name} חסר`); return v; };
const chars = need(D.characters, "data/characters.json");
const locs = need(D.locations, "data/locations.json");
const props = D.props, wardrobe = D.wardrobe, eps = need(D.episodes, "data/episodes.json");
if (!chars || !locs || !eps) {
  console.error("קובצי נתונים קריטיים חסרים — עצירה.");
  process.exit(1);
}

const charIds = new Set(chars.characters.map((c) => c.id));
const locIds = new Set(locs.locations.map((l) => l.id));
const propIds = new Set((props?.props || []).map((x) => x.id));
const wardById = Object.fromEntries((wardrobe?.states || []).map((w) => [w.id, w]));
const L = canon.limits;

/* ── 1. מזהים כפולים ─────────────────────────────────────────── */
const dupes = (arr, label) => {
  const seen = new Set(), dup = new Set();
  arr.forEach((x) => (seen.has(x) ? dup.add(x) : seen.add(x)));
  if (dup.size) err("DUPLICATE_ID", `${label}: ${[...dup].join(", ")}`);
};
dupes(chars.characters.map((c) => c.id), "characters");
dupes(locs.locations.map((l) => l.id), "locations");
dupes((props?.props || []).map((x) => x.id), "props");
dupes((wardrobe?.states || []).map((w) => w.id), "wardrobe");
dupes(eps.episodes.map((e) => e.id), "episodes");
if (!ERRORS.some((e) => e.code === "DUPLICATE_ID")) pass("אין מזהים כפולים");

/* ── 2. שלמות הפניות ─────────────────────────────────────────── */
(wardrobe?.states || []).forEach((w) => {
  if (!charIds.has(w.character_id)) err("REF_BROKEN", `wardrobe ${w.id} → דמות לא קיימת ${w.character_id}`);
});
(D.relationships?.relationships || []).forEach((r) => {
  [r.a, r.b].forEach((c) => { if (!charIds.has(c)) err("REF_BROKEN", `relationship ${r.id} → דמות לא קיימת ${c}`); });
});
eps.episodes.forEach((e) => {
  (e.characters || []).forEach((c) => { if (!charIds.has(c)) err("REF_BROKEN", `${e.id} → דמות לא קיימת ${c}`); });
  (e.locations || []).forEach((l) => { if (!locIds.has(l)) err("REF_BROKEN", `${e.id} → לוקיישן לא קיים ${l}`); });
});

/* ── 3. שדות חובה ────────────────────────────────────────────── */
const REQ_CHAR = ["id","name","role","silhouette_lock","want","need","fear","secret",
  "arc_season","identity_short","master_identity_prompt","negative_prompt"];
chars.characters.forEach((c) => REQ_CHAR.forEach((f) => {
  if (!c[f]) err("CHAR_FIELD", `${c.id} חסר שדה ${f}`);
}));
if (!ERRORS.some((e) => e.code === "CHAR_FIELD")) pass(`כל ${chars.characters.length} הדמויות מלאות`);

chars.characters.forEach((c) => {
  if (!(wardrobe?.states || []).some((w) => w.character_id === c.id)) warn("NO_WARDROBE", `${c.id} ללא מצב לבוש`);
});

const sil = chars.characters.map((c) => c.silhouette_lock);
if (new Set(sil).size !== sil.length) err("SILHOUETTE", "שתי דמויות חולקות נעילת צללית זהה");
else pass("כל הצלליות ייחודיות");

/* ── 4. איסורי טוקנים מן הקאנון ──────────────────────────────── */
const FILES = [];
const walk = (dir) => {
  const abs = p(dir);
  if (!fs.existsSync(abs)) return;
  for (const f of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, f.name);
    if (f.name === "node_modules" || f.name.startsWith(".")) continue;
    if (f.isDirectory()) walk(rel);
    else if (/\.(md|json|csv|srt|txt)$/.test(f.name)) FILES.push(rel);
  }
};
["docs", "data", "seasons", "world", "prompts", "branding", "templates"].forEach(walk);

// data/canon.json מגדיר את הטוקנים האסורים, ולכן תמיד יכיל אותם — הוא פטור תמיד.
const ALWAYS_EXEMPT = ["data/canon.json"];
for (const rule of canon.forbidden) {
  const exempt = [...ALWAYS_EXEMPT, ...(rule.exempt || [])].map((x) => x.replace(/\\/g, "/"));
  let hits = 0;
  for (const f of FILES) {
    const norm = f.replace(/\\/g, "/");
    if (exempt.some((x) => norm.endsWith(x))) continue;
    const txt = fs.readFileSync(p(f), "utf8");
    for (const tok of rule.tokens || []) {
      if (tok && txt.includes(tok)) { err("FORBIDDEN_TOKEN", `${f} מכיל „${tok}” — ${rule.reason || rule.id}`); hits++; }
    }
  }
  if (!hits) pass(`אין הפרות של האיסור „${rule.id}”`);
}

/* ── 5. פרקים ────────────────────────────────────────────────── */
const REQ_EP = ["id","number","slug","title","target_seconds","logline","pov","plot_a",
  "hook","inciting_incident","midpoint","cliffhanger"];
eps.episodes.forEach((e) => {
  REQ_EP.forEach((f) => { if (!e[f]) err("EP_FIELD", `${e.id} חסר שדה ${f}`); });
  if (e.target_seconds > L.episode_max_seconds)
    err("EP_TOO_LONG", `${e.id} — ${e.target_seconds}s עובר את התקרה (${L.episode_max_seconds})`);
  if ((e.locations || []).length > L.max_locations_per_episode)
    err("EP_LOCATIONS", `${e.id} — ${e.locations.length} לוקיישנים (מקסימום ${L.max_locations_per_episode})`);
  if ((e.speaking_characters || []).length > L.max_speaking_per_episode)
    err("EP_SPEAKERS", `${e.id} — ${e.speaking_characters.length} דמויות מדברות (מקסימום ${L.max_speaking_per_episode})`);
});
if (canon.episode_count && eps.episodes.length !== canon.episode_count)
  err("EP_COUNT", `הקאנון קובע ${canon.episode_count} פרקים, נמצאו ${eps.episodes.length}`);
if (!ERRORS.some((e) => e.code.startsWith("EP_"))) pass(`כל ${eps.episodes.length} הפרקים עומדים במגבלות ההפקה`);

/* ── 6. שוטים ────────────────────────────────────────────────── */
const reveal = canon.reveal;
const ORDER = reveal ? Object.fromEntries(reveal.stages.map((s, i) => [s, i])) : null;
const epById = Object.fromEntries(eps.episodes.map((e) => [e.id, e]));
let totalShots = 0;
const summary = [];

for (const doc of D.shots) {
  const epId = doc.episode_id;
  const ep = epById[epId];
  if (!ep) { err("SHOT_EP", `data/shots/${epId}.json → פרק לא קיים`); continue; }
  if (!doc.style_lock) err("SHOT_STYLE", `${epId} ללא style_lock`);

  const ids = new Set();
  let seconds = 0;
  for (const s of doc.shots) {
    totalShots++; seconds += s.duration_seconds || 0;
    if (ids.has(s.shot_id)) err("SHOT_DUP", `${epId}: shot_id כפול ${s.shot_id}`);
    ids.add(s.shot_id);

    if (!s.start_frame_prompt) err("SHOT_NO_IMAGE_PROMPT", `${s.shot_id} ללא פרומפט תמונה`);
    if (!s.video_prompt) err("SHOT_NO_VIDEO_PROMPT", `${s.shot_id} ללא פרומפט וידאו`);
    if (!s.lens) warn("SHOT_NO_LENS", `${s.shot_id} ללא עדשה`);
    if (!s.camera_movement) warn("SHOT_NO_MOVE", `${s.shot_id} ללא תנועת מצלמה`);
    if (!locIds.has(s.location_id)) err("SHOT_LOC", `${s.shot_id} לוקיישן לא רשום: ${s.location_id}`);
    (s.character_ids || []).forEach((c) => { if (!charIds.has(c)) err("SHOT_CHAR", `${s.shot_id} דמות לא רשומה: ${c}`); });
    (s.prop_ids || []).forEach((x) => { if (!propIds.has(x)) err("SHOT_PROP", `${s.shot_id} אביזר לא רשום: ${x}`); });

    (s.wardrobe_ids || []).forEach((w) => {
      const st = wardById[w];
      if (!st) { err("SHOT_WARDROBE", `${s.shot_id} תלבושת לא רשומה: ${w}`); return; }
      if (!(s.character_ids || []).includes(st.character_id))
        err("WARDROBE_MISMATCH", `${s.shot_id} תלבושת ${w} של ${st.character_id} שאינו בשוט`);
      if (st.episodes && !st.episodes.includes(epId))
        err("WARDROBE_EPISODE", `${s.shot_id} תלבושת ${w} אינה מותרת ב-${epId} (מותרת ב: ${st.episodes.join(", ")})`);
    });

    if (reveal) {
      const allowed = reveal.per_episode?.[epId];
      const stage = s.reveal_stage;
      if (!stage) err("SHOT_NO_STAGE", `${s.shot_id} ללא reveal_stage`);
      else if (ORDER[stage] === undefined) err("SHOT_BAD_STAGE", `${s.shot_id} שלב חשיפה לא חוקי: ${stage}`);
      else if (allowed && ORDER[stage] > ORDER[allowed])
        err("REVEAL_BREACH", `🔴 ${s.shot_id} חושף ב-${stage} בעוד ${epId} מתיר ${allowed}`);
      if (reveal.subject_id && (s.character_ids || []).includes(reveal.subject_id) && allowed && ORDER[allowed] === 0)
        err("REVEAL_PRESENT", `🔴 ${s.shot_id} כולל את ${reveal.subject_id} ב-${epId} שבו הוא חייב להיעדר`);
    }

    if (s.duration_seconds > L.max_shot_seconds) {
      const plan = p(`${episodeDir(canon, ep)}/12-edit-plan.md`);
      const planned = fs.existsSync(plan) && fs.readFileSync(plan, "utf8").includes(s.shot_id);
      if (!planned)
        err("SHOT_LONG_UNPLANNED",
          `${s.shot_id} ${s.duration_seconds}s מעל ${L.max_shot_seconds} ואינו מתועד לפירוק במקטעים ב-12-edit-plan.md`);
    }

    const words = (s.dialogue || "").split("/").map((c) => c.split(":").slice(1).join(":").trim())
      .filter(Boolean).map((t) => t.split(/\s+/).length);
    if (words.some((w) => w > L.max_dialogue_words_per_line))
      warn("DIALOGUE_LONG", `${s.shot_id} שורת דיאלוג מעל ${L.max_dialogue_words_per_line} מילים`);
  }

  if (doc.shots.length < L.shots_min) err("SHOT_COUNT_LOW", `${epId} — ${doc.shots.length} שוטים (מינימום ${L.shots_min})`);
  if (doc.shots.length > L.shots_max) err("SHOT_COUNT_HIGH", `${epId} — ${doc.shots.length} שוטים (מקסימום ${L.shots_max})`);
  if (seconds < L.episode_min_seconds) err("EP_SECONDS_LOW", `${epId} — ${seconds}s (מינימום ${L.episode_min_seconds})`);
  if (seconds > L.episode_max_seconds) err("EP_SECONDS_HIGH", `🔴 ${epId} — ${seconds}s עובר את התקרה`);
  if (Math.abs(seconds - ep.target_seconds) > 2)
    warn("EP_SECONDS_DRIFT", `${epId} — סכום שוטים ${seconds}s ≠ יעד ${ep.target_seconds}s`);

  if (canon.motif_regex) {
    const re = new RegExp(canon.motif_regex);
    if (!doc.shots.some((s) => re.test(`${s.sfx} ${s.music} ${s.continuity_notes} ${s.subject_action} ${s.background_action}`)))
      warn("NO_MOTIF", `${epId} ללא המוטיב החוזר של הסדרה`);
  }
  if (!doc.shots.some((s) => !s.dialogue && s.duration_seconds >= 8))
    err("NO_SILENT_BEAT", `${epId} ללא רגע משמעותי ללא דיאלוג`);

  summary.push({ epId, shots: doc.shots.length, seconds, target: ep.target_seconds });
}
if (D.shots.length) pass(`${D.shots.length} פרקים עם שוט־ליסט · ${totalShots} שוטים`);

/* ── 7. קבצי פרק ─────────────────────────────────────────────── */
const REQUIRED_EP_FILES = ["04-screenplay.md"];
const OPTIONAL_EP_FILES = ["00-episode-overview.md","01-logline-and-theme.md","02-beat-sheet.md",
  "03-scene-breakdown.md","05-dialogue-only.md","06-shot-list.csv","07-shot-list.md",
  "08-image-prompts.md","09-video-prompts.md","10-audio-plan.md","11-music-plan.md",
  "12-edit-plan.md","13-continuity.md","14-assets-required.md","15-qc-checklist.md",
  "16-social-teaser.md","subtitles-primary.srt","subtitles-secondary.srt"];
for (const e of eps.episodes) {
  const dir = episodeDir(canon, e);
  if (!exists(dir)) { err("EP_DIR", `תיקיית פרק חסרה: ${dir}`); continue; }
  REQUIRED_EP_FILES.forEach((f) => { if (!exists(path.join(dir, f))) err("EP_FILE", `${e.id} חסר ${f}`); });
  OPTIONAL_EP_FILES.forEach((f) => { if (!exists(path.join(dir, f))) warn("EP_FILE_MISSING", `${e.id} חסר ${f}`); });
}

/* ── 8. Placeholders ─────────────────────────────────────────── */
for (const f of FILES) {
  if (/\bTODO\b|\bTBD\b|LOREM IPSUM|XXX_PLACEHOLDER|\bFIXME\b/i.test(fs.readFileSync(p(f), "utf8")))
    err("PLACEHOLDER", `${f} מכיל placeholder`);
}
if (!ERRORS.some((e) => e.code === "PLACEHOLDER")) pass("אין Placeholders מהותיים");

/* ── 9. הבהרה ────────────────────────────────────────────────── */
if (canon.disclaimer_required !== false) {
  const has = FILES.some((f) => /disclaimer/i.test(f)) || exists("docs/15-disclaimer.md");
  if (!has) err("NO_DISCLAIMER", "מסמך ההבהרה חסר");
  else pass("הבהרה קיימת");
}

/* ── דוח ─────────────────────────────────────────────────────── */
const now = new Date().toISOString().slice(0, 16).replace("T", " ");
const lines = [
  `# דוח ולידציה — ${canon.title || "series"}`, "", `**נוצר:** ${now}`, "",
  "| | |", "|---|---|",
  `| 🔴 שגיאות קריטיות | **${ERRORS.length}** |`,
  `| 🟡 אזהרות | ${WARNINGS.length} |`,
  `| ✅ בדיקות שעברו | ${PASSES.length} |`, "", "---", "", "## היקף", "",
  `- דמויות: ${chars.characters.length}`,
  `- לוקיישנים: ${locs.locations.length}`,
  `- אביזרים: ${(props?.props || []).length}`,
  `- מצבי לבוש: ${(wardrobe?.states || []).length}`,
  `- פרקים: ${eps.episodes.length}`,
  `- שוטים: ${totalShots}`, "", "---", ""
];
if (summary.length) {
  lines.push("## פרקים עם שוט־ליסט", "", "| פרק | שוטים | שניות | יעד | סטטוס |", "|---|---|---|---|---|");
  summary.forEach((s) => lines.push(
    `| ${s.epId} | ${s.shots} | ${s.seconds} | ${s.target} | ${
      s.seconds <= L.episode_max_seconds && s.shots >= L.shots_min && s.shots <= L.shots_max ? "✅" : "🔴"} |`));
  lines.push("", "---", "");
}
lines.push("## ✅ בדיקות שעברו", "", ...PASSES.map((x) => `- ${x}`), "", "---", "");
lines.push("## 🔴 שגיאות קריטיות", "");
lines.push(...(ERRORS.length
  ? ["| קוד | תיאור |", "|---|---|", ...ERRORS.map((e) => `| \`${e.code}\` | ${e.msg} |`)]
  : ["**אין.**"]), "", "---", "");
if (WARNINGS.length) {
  const g = {};
  WARNINGS.forEach((w) => (g[w.code] ||= []).push(w.msg));
  lines.push("## 🟡 אזהרות", "");
  for (const [code, msgs] of Object.entries(g))
    lines.push(`### \`${code}\` — ${msgs.length}`, "", ...msgs.slice(0, 12).map((m) => `- ${m}`),
      msgs.length > 12 ? `- …ועוד ${msgs.length - 12}` : "", "");
}
writeText("reports/validation-report.md", lines.join("\n"));

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ errors: ERRORS, warnings: WARNINGS, passes: PASSES }, null, 2));
} else {
  console.log(`\n${ERRORS.length ? "🔴" : "✅"} שגיאות קריטיות: ${ERRORS.length} · 🟡 אזהרות: ${WARNINGS.length} · ✅ עברו: ${PASSES.length}`);
  ERRORS.slice(0, 25).forEach((e) => console.log(`  🔴 [${e.code}] ${e.msg}`));
  if (ERRORS.length > 25) console.log(`  …ועוד ${ERRORS.length - 25}`);
  console.log(`\nדוח מלא: reports/validation-report.md`);
}
process.exit(ERRORS.length ? 1 : 0);

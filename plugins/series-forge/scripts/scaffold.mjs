#!/usr/bin/env node
/**
 * series-forge · scaffold
 * מקים שלד פרויקט סדרה מלא: תיקיות, canon.json, שכבת נתונים ריקה, package.json.
 * שימוש: node scripts/scaffold.mjs "<שם הסדרה>" [--episodes 10] [--season "שם העונה"]
 */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const title = argv.find((a) => !a.startsWith("--"));
if (!title) {
  console.error('usage: scaffold.mjs "<שם הסדרה>" [--episodes 10] [--season "שם העונה"] [--slug my-series]');
  process.exit(1);
}
const flag = (n, d) => {
  const i = argv.findIndex((a) => a === `--${n}` || a.startsWith(`--${n}=`));
  if (i === -1) return d;
  return argv[i].includes("=") ? argv[i].split("=")[1] : (argv[i + 1] ?? d);
};
const EP_COUNT = Number(flag("episodes", 10));
const SEASON_TITLE = flag("season", "עונה 1");
const SLUG = flag("slug", "season-01");
const ROOT = process.cwd();

const W = (rel, text) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (fs.existsSync(abs)) { console.log(`  · קיים, מדלג: ${rel}`); return; }
  fs.writeFileSync(abs, text);
  console.log(`  + ${rel}`);
};
const D = (rel) => fs.mkdirSync(path.join(ROOT, rel), { recursive: true });

console.log(`\n▸ מקים שלד ל-„${title}”\n`);

[ "docs", "data/shots", "world/characters", "world/locations", "world/props",
  "world/costumes", "world/factions", "world/maps",
  "prompts/master-style", "prompts/character-locks", "prompts/location-locks",
  "prompts/prop-locks", "prompts/image", "prompts/video", "prompts/audio",
  "prompts/voice", "prompts/music", "prompts/negative-prompts",
  "branding", "templates", "reports", "logs",
  "assets/_ledger", "assets/01-characters/passport", "assets/02-locations",
  "assets/03-props", "assets/04-key-art", "assets/05-shots",
  "tools/manifests", `seasons/${SLUG}/episodes`
].forEach(D);

/* ── canon.json — מקור האמת היחיד ─────────────────────────────── */
W("data/canon.json", JSON.stringify({
  title,
  title_secondary: "",
  tagline: "",
  season_dir: `seasons/${SLUG}`,
  season_title: SEASON_TITLE,
  episode_count: EP_COUNT,
  format: { aspect: "16:9", resolution: "4K", fps: 24 },
  limits: {
    episode_max_seconds: 300, episode_min_seconds: 180,
    shots_min: 18, shots_max: 28, max_shot_seconds: 14, segment_max_seconds: 12,
    max_locations_per_episode: 4, max_speaking_per_episode: 5,
    max_dialogue_words_per_line: 16
  },
  locked_facts: [
    { id: "CF01", text: "עובדה נעולה ראשונה — משהו שאסור לסתור בשום פרק.", layer: "A" }
  ],
  forbidden: [
    {
      id: "example_rule",
      reason: "הסבר קצר למה זה אסור בסדרה הזאת",
      tokens: [],
      exempt: ["docs/02-research.md"]
    }
  ],
  reveal: {
    subject_id: "",
    stages: ["ABSENT", "TRACE", "OBSCURED", "FULL"],
    per_episode: Object.fromEntries(
      Array.from({ length: EP_COUNT }, (_, i) => [
        `S01E${String(i + 1).padStart(2, "0")}`,
        i < EP_COUNT - 3 ? "ABSENT" : i === EP_COUNT - 3 ? "TRACE" : i === EP_COUNT - 2 ? "OBSCURED" : "FULL"
      ])
    )
  },
  knowledge_gates: {},
  geography: { principle: "אין טלפורטציה. כל תנועה נבדקת מול הטבלה הזו.", travel_times_hours: {} },
  motif_regex: "",
  disclaimer_required: true,
  disclaimer: { primary: "", secondary: "" }
}, null, 2) + "\n");

/* ── שכבת נתונים ריקה ─────────────────────────────────────────── */
const stubs = {
  "data/characters.json": { schema: "series-forge/characters/v1", global_negative:
      "no modern objects, no modern clothing, no wristwatch, no eyeglasses, no zippers, no buttons, " +
      "no extra fingers, no deformed hands, no duplicate characters, no facial identity drift, " +
      "no changing jewelry, no changing costume colors, no floating props, no cartoon look, no anime, " +
      "no 3d render look, no glossy plastic skin, no waxy skin, no text artifacts, no exaggerated makeup, " +
      "no camera warping, no fisheye distortion, no morphing faces, no oversaturated colors, no HDR halo",
    characters: [] },
  "data/locations.json": { schema: "series-forge/locations/v1", locations: [] },
  "data/props.json": { schema: "series-forge/props/v1", props: [] },
  "data/wardrobe.json": { schema: "series-forge/wardrobe/v1", states: [] },
  "data/relationships.json": { schema: "series-forge/relationships/v1", relationships: [] },
  "data/timeline.json": { schema: "series-forge/timeline/v1", day_zero: { label: "", events: [] }, days: [] },
  "data/episodes.json": { schema: "series-forge/episodes/v1", season: 1, season_title: SEASON_TITLE, episodes: [] },
  "data/generation-pipeline.json": {
    schema: "series-forge/generation-pipeline/v1",
    image: { engine: "", tool: "", model_id: "", env_override: "", aspect_default: "16:9", notes: [] },
    video: { engine: "", tool: "", rule: "אין text-to-video. כל שוט מתחיל מפריים בסיס מאושר.", notes: [] },
    audio: { music_and_sfx: { engine: "", rule: "" }, voice: { engine: "", model: "", rule: "" } },
    edit: { engine: "", notes: [] },
    shot_stages: [
      { id: "not_started", label: "לא התחיל" },
      { id: "base_image", label: "תמונת בסיס מוכנה" },
      { id: "video_draft", label: "וידאו בטיוטה" },
      { id: "needs_fix", label: "דורש תיקון" },
      { id: "approved", label: "מאושר" },
      { id: "edited", label: "נערך" },
      { id: "final", label: "סופי" }
    ]
  }
};
for (const [rel, obj] of Object.entries(stubs)) W(rel, JSON.stringify(obj, null, 2) + "\n");

/* ── package.json ─────────────────────────────────────────────── */
const S = "${CLAUDE_PLUGIN_ROOT}/scripts";
W("package.json", JSON.stringify({
  name: (flag("slug", "series") + "-production").replace(/[^a-z0-9-]/gi, "-").toLowerCase(),
  version: "0.1.0", private: true, type: "module",
  description: `${title} — סביבת הפקה (series-forge)`,
  scripts: {
    "validate-series": `node ${S}/validate-series.mjs`,
    "generate-world-docs": `node ${S}/generate-world-docs.mjs`,
    "generate-episode-docs": `node ${S}/generate-episode-docs.mjs`,
    "export-shots": `node ${S}/export-shot-list.mjs`,
    "report": `node ${S}/production-report.mjs`,
    "build-all": "npm run generate-world-docs && npm run generate-episode-docs && npm run export-shots && npm run validate-series",
    "control-room": "npm --prefix dashboard/control-room run dev",
    "control-room:install": "npm --prefix dashboard/control-room install"
  }
}, null, 2) + "\n");

W(".gitignore", ["node_modules/", "logs/", "dist/", ".DS_Store", "assets/**/grok-manifest.json", ""].join("\n"));

W("PROJECT_STATUS.md", `# ${title} — סטטוס\n\n**שלב:** יסוד\n\n## מה קיים\n- שלד פרויקט\n- \`data/canon.json\` ריק, ממתין למילוי\n\n## הצעד הבא\nהרץ את \`/series-01-premise\` ואז \`/series-03-canon\`.\n`);

console.log(`\n▸ מוכן.\n`);
console.log(`הצעד הבא:  /series-01-premise   ואז   /series-03-canon`);
console.log(`בדיקה:      npm run validate-series\n`);

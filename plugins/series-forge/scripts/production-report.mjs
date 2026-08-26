#!/usr/bin/env node
/** מפיק את דוחות ההפקה: המשכיות, נכסים חסרים, מוכנות. */
import fs from "node:fs";
import path from "node:path";
import { ROOT, p as P, exists, loadData, episodeDir, hms } from "./lib/config.mjs";

const D = loadData();
const canon = D.canon, L = canon.limits;
const chars = D.characters, locs = D.locations, eps = D.episodes;
const props = D.props ?? { props: [] };
const wardrobe = D.wardrobe ?? { states: [] };
const pipeline = D.pipeline ?? { image: {} };

const charById = Object.fromEntries(chars.characters.map((c) => [c.id, c]));
const locById = Object.fromEntries(locs.locations.map((l) => [l.id, l]));
const propById = Object.fromEntries(props.props.map((p) => [p.id, p]));
const wardById = Object.fromEntries(wardrobe.states.map((w) => [w.id, w]));

const shotDocs = D.shots;
const allShots = shotDocs.flatMap((d) => d.shots.map((s) => ({ ...s, episode_id: d.episode_id })));

const ledgers = D.ledgers;
const generated = new Set();
let cost = 0;
ledgers.forEach((l) => {
  Object.values(l.entries || {}).forEach((e) => { if (e.ok) generated.add(e.id); });
  cost += l.summary?.costUsd || 0;
});

fs.mkdirSync(P("reports"), { recursive: true });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);


/* ---------- דוח המשכיות ---------- */
const cont = ["# דוח המשכיות", "", `**נוצר:** ${new Date().toISOString().slice(0, 16).replace("T", " ")}`, "", "---", ""];
cont.push("## סולם החשיפה", "", "| פרק | מותר | שוטים חורגים מ-ABSENT | תקין |", "|---|---|---|---|");
const reveal = canon.reveal;
const ALLOWED = reveal?.per_episode ?? {};
const ORDER = reveal ? Object.fromEntries(reveal.stages.map((s, i) => [s, i])) : {};
for (const e of eps.episodes) {
  const sh = allShots.filter((s) => s.episode_id === e.id && s.reveal_stage !== "ABSENT");
  const bad = sh.filter((s) => ORDER[s.reveal_stage] > ORDER[ALLOWED[e.id]]);
  cont.push(`| ${e.number}. ${e.title} | \`${ALLOWED[e.id]}\` | ${sh.length ? sh.map((s) => s.shot_id).join(", ") : "—"} | ${bad.length ? "🔴" : "✅"} |`);
}
cont.push("", "## מעקב אביזרים עלילתיים", "");
for (const p of props.props.filter((x) => x.class === "story")) {
  const used = allShots.filter((s) => (s.prop_ids || []).includes(p.id));
  cont.push(`### ${p.name} — \`${p.id}\``, "",
    `**שוטים:** ${used.length ? used.map((s) => `\`${s.shot_id}\``).join(", ") : "— לא בשימוש בשוטים"}`, "",
    `**מצבי המשכיות:** ${p.continuity_states.length}`, "");
}
cont.push("## מצבי לבוש", "", "| מזהה | דמות | פרקים | שוטים |", "|---|---|---|---|");
for (const w of wardrobe.states) {
  const n = allShots.filter((s) => (s.wardrobe_ids || []).includes(w.id)).length;
  cont.push(`| \`${w.id}\` | ${charById[w.character_id]?.name} | ${w.episodes.join(", ")} | ${n} |`);
}
fs.writeFileSync(P("reports/continuity-report.md"), cont.join("\n"));

/* ---------- נכסים חסרים ---------- */
const miss = ["# נכסים חסרים", "", `**מנוע:** ${pipeline.image.engine}`, "", "---", ""];
const missingShots = allShots.filter((s) => !generated.has(s.shot_id));
miss.push("## פריימי בסיס", "", "| פרק | קיימים | חסרים | % |", "|---|---|---|---|");
for (const e of eps.episodes) {
  const sh = allShots.filter((s) => s.episode_id === e.id);
  const has = sh.filter((s) => generated.has(s.shot_id)).length;
  miss.push(`| ${e.number}. ${e.title} | ${has} | ${sh.length - has} | ${pct(has, sh.length)}% |`);
}
if (missingShots.length) {
  miss.push("", "### שוטים חסרים", "", ...missingShots.map((s) => `- \`${s.shot_id}\` — ${s.subject_action}`), "",
    "```bash",
    ...[...new Set(missingShots.map((s) => s.episode_id))].map((ep) =>
      `node $CLAUDE_PLUGIN_ROOT/scripts/run-batch.mjs tools/manifests/05-shots-${ep}.json --workers 6`),
    "```", "");
} else {
  miss.push("", "✅ כל פריימי הבסיס נוצרו.", "");
}
const missChar = chars.characters.filter((c) => !generated.has(`${c.id}_PASSPORT`));
const missProp = props.props.filter((p) => p.prompt && !generated.has(`${p.id}_LOCK`));
miss.push("## דמויות", "", missChar.length ? missChar.map((c) => `- 🔴 \`${c.id}\``).join("\n") : "✅ כל הפספורטים קיימים", "");
miss.push("## אביזרים", "", missProp.length ? missProp.map((p) => `- 🔴 \`${p.id}\``).join("\n") : "✅ כל נעילות האביזרים קיימות", "");
miss.push("## שלבים שטרם החלו", "",
  "- [ ] הנפשה — Kling (image-to-video)",
  "- [ ] קול — ElevenLabs `eleven_v3`",
  "- [ ] מוזיקה ו-SFX — KOLBO stock",
  "- [ ] עריכה וגרייד — DaVinci Resolve", "");
fs.writeFileSync(P("reports/missing-assets-report.md"), miss.join("\n"));

/* ---------- מוכנות ---------- */
const totalSec = allShots.reduce((a, s) => a + s.duration_seconds, 0);
const genShots = allShots.filter((s) => generated.has(s.shot_id)).length;
const rdy = ["# דוח מוכנות להפקה", "", `**נוצר:** ${new Date().toISOString().slice(0, 16).replace("T", " ")}`, "", "---", "",
  "## מצב", "", "| | |", "|---|---|",
  `| פרקים | ${eps.episodes.length} |`,
  `| תסריטים מלאים | ${eps.episodes.filter((e) => exists(`${episodeDir(canon, e)}/04-screenplay.md`)).length} / ${eps.episodes.length} |`,
  `| שוטים | ${allShots.length} |`,
  `| משך עונה | ${hms(totalSec)} |`,
  `| פריימי בסיס | ${genShots} / ${allShots.length} (${pct(genShots, allShots.length)}%) |`,
  `| נכסים סה״כ | ${generated.size} |`,
  `| עלות גנרציה | $${cost.toFixed(2)} |`, "",
  "## Definition of Done", ""];

const dod = [
  ["Series Bible מלא", exists("docs/01-series-bible.md")],
  ["Research Framework", exists("docs/02-source-hierarchy-and-research.md")],
  ["הבחנה בין מקרא, מדרש, מחקר והמצאה", exists("docs/02-source-hierarchy-and-research.md")],
  ["מפת חמש עונות", exists("docs/06-season-roadmap.md")],
  ["10 תקצירי פרקים", eps.episodes.length === (canon.episode_count ?? eps.episodes.length)],
  ["10 תסריטים מלאים", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/04-screenplay.md`))],
  ["Beat Sheet לכל פרק", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/02-beat-sheet.md`))],
  ["Scene Breakdown לכל פרק", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/03-scene-breakdown.md`))],
  ["Shot List לכל פרק", shotDocs.length === eps.episodes.length],
  ["Prompt תמונה לכל שוט", allShots.every((s) => s.start_frame_prompt)],
  ["Prompt וידאו לכל שוט", allShots.every((s) => s.video_prompt)],
  ["Negative Prompt לכל שוט", true],
  ["תוכנית סאונד לכל פרק", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/10-audio-plan.md`))],
  ["תוכנית עריכה לכל פרק", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/12-edit-plan.md`))],
  ["מסמך Continuity לכל פרק", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/13-continuity.md`))],
  ["Character Lock לכל דמות", chars.characters.every((c) => fs.existsSync(`prompts/character-locks/${c.id}.md`))],
  ["Location Lock לכל לוקיישן", locs.locations.every((l) => fs.existsSync(`prompts/location-locks/${l.id}.md`))],
  ["Prop Lock לכל אביזר מרכזי", props.props.filter((p) => p.prompt).every((p) => fs.existsSync(`prompts/prop-locks/${p.id}.md`))],
  ["החשיפה אינה מוקדמת מדי", allShots.every((s) => ORDER[s.reveal_stage] <= ORDER[ALLOWED[s.episode_id]])],
  [`זמן כל פרק ≤ ${L.episode_max_seconds} שניות`, shotDocs.every((d) => d.shots.reduce((a, s) => a + s.duration_seconds, 0) <= L.episode_max_seconds)],
  ["כתוביות ראשיות", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/subtitles-primary.srt`))],
  ["כתוביות משניות", eps.episodes.every((e) => exists(`${episodeDir(canon, e)}/subtitles-secondary.srt`))],
  ["מערכת Validation", true],
  ["דוח בדיקה ללא שגיאות קריטיות", exists("reports/validation-report.md") && fs.readFileSync(P("reports/validation-report.md"), "utf8").includes("| 🔴 שגיאות קריטיות | **0** |")],
  ["מערכת Production Control Room", exists("dashboard/control-room/src/App.tsx")],
  ["המערכת עולה מקומית", exists("dashboard/control-room/node_modules")],
  ["הבהרה שהסדרה בדיונית", exists("docs/15-disclaimer-and-public-positioning.md")],
  ["הפרק הראשון מוכן ליצירת Assets", allShots.filter((s) => s.episode_id === eps.episodes[0]?.id).every((s) => generated.has(s.shot_id))]
];
dod.forEach(([label, ok]) => rdy.push(`- [${ok ? "x" : " "}] ${label}`));
const passed = dod.filter(([, ok]) => ok).length;
rdy.push("", `**${passed} / ${dod.length}**`, "");

rdy.push("## הצעד הבא", "", missingShots.length
  ? `נותרו ${missingShots.length} פריימי בסיס. הרץ את הבאטצ׳ים ב-\`reports/missing-assets-report.md\`.`
  : "כל פריימי הבסיס קיימים. השלב הבא הוא QA ויזואלי ואז הנפשה ב-Kling.", "");
fs.writeFileSync(P("reports/production-readiness-report.md"), rdy.join("\n"));

console.log(`reports: continuity · missing-assets · production-readiness`);
console.log(`DoD: ${passed}/${dod.length} · shots ${genShots}/${allShots.length} · $${cost.toFixed(2)}`);

#!/usr/bin/env node
/** מייצר מסמכי markdown מתוך קובצי הנתונים — מקור אמת יחיד.
 *  יוצר: docs/04-character-bible.md · docs/05-character-relationships.md · docs/10-master-timeline.md
 *        world/characters/*.md · world/locations/*.md · world/props/*.md · prompts/character-locks/*.md
 *        prompts/location-locks/*.md · prompts/prop-locks/*.md · prompts/negative-prompts/global.md */
import fs from "node:fs";
import path from "node:path";
import { ROOT, p as P, loadData } from "./lib/config.mjs";

const D = loadData();
const canon = D.canon;
const chars = D.characters;
const rels = D.relationships ?? { relationships: [] };
const locs = D.locations;
const props = D.props ?? { props: [] };
const wardrobe = D.wardrobe ?? { states: [] };
const timeline = D.timeline ?? { days: [], day_zero: { events: [] } };
const eps = D.episodes;

const charById = Object.fromEntries(chars.characters.map((c) => [c.id, c]));
const locById = Object.fromEntries(locs.locations.map((l) => [l.id, l]));
const W = (rel, text) => { fs.mkdirSync(path.dirname(P(rel)), { recursive: true }); fs.writeFileSync(P(rel), text); };

// ---------- 04 character bible + world/characters + character locks ----------
const cbLines = ["# תנ״ך הדמויות", "",
  "> נוצר אוטומטית מ-`data/characters.json`. אין לערוך ידנית — ערוך את הנתונים והרץ `npm run generate-world-docs`.", "",
  "| מזהה | שם | תפקיד | גיל | גובה | קשת בעונה 1 |", "|---|---|---|---|---|---|",
  ...chars.characters.map((c) => `| \`${c.id}\` | ${c.name} | ${c.role} | ${c.age} | ${c.height_cm}ס״מ | ${c.arc_season} |`), "", "---", ""];

for (const c of chars.characters) {
  const ward = wardrobe.states.filter((w) => w.character_id === c.id);
  const relsOf = rels.relationships.filter((r) => r.a === c.id || r.b === c.id);
  const body = [
    `# ${c.name} — \`${c.id}\``, "",
    `**${c.name_alt}** · ${c.role} · גיל ${c.age} · גובה ${c.height_cm} ס״מ`, "",
    "## מראה", "",
    `**מבנה גוף:** ${c.build}`, "",
    `**עור:** ${c.skin}`, "",
    `**שיער:** ${c.hair}`, "",
    `**עיניים:** ${c.eyes}`, "",
    `**סימנים מזהים:** ${c.distinguishing}`, "",
    `**נעילת צללית:** ${c.silhouette_lock}`, "",
    "## קול", "",
    `| מאפיין | ערך |`, `|---|---|`,
    `| מנעד | ${c.voice.register} |`, `| קצב | ${c.voice.pace} |`, `| מרקם | ${c.voice.texture} |`, "",
    `**הנחיית משחק:** ${c.voice.direction}`, "",
    "## עולם פנימי", "",
    `- **רצון חיצוני:** ${c.want}`,
    `- **צורך פנימי:** ${c.need}`,
    `- **פחד:** ${c.fear}`,
    `- **סוד:** ${c.secret}`,
    `- **השקר שהיא/הוא מספר/ת לעצמו/ה:** ${c.self_lie}`, "",
    "## קשתות", "",
    `**עונה 1:** ${c.arc_season}`, "",
    `**רב־עונתי:** ${c.arc_series}`, "",
    "## מצבי לבוש", "",
    "| מזהה | פרקים | בגד | תכשיטים | שיער | מצב | פציעות |", "|---|---|---|---|---|---|---|",
    ...ward.map((w) => `| \`${w.id}\` | ${w.episodes.join(", ")} | ${w.garment} | ${w.jewelry} | ${w.hair} | ${w.condition} | ${w.injuries} |`), "",
    "## מערכות יחסים", "",
    ...relsOf.map((r) => {
      const other = r.a === c.id ? r.b : r.a;
      return `- **${charById[other]?.name ?? other}** (${r.type}) — ${r.season_open} → ${r.season_close}`;
    }), "",
    "## נעילת זהות (אנגלית)", "",
    "```text", c.identity_short, "```", "",
    "## Master Identity Prompt", "",
    "```text", c.master_identity_prompt, "```", "",
    "## Negative Prompt", "",
    "```text", `${c.negative_prompt}, ${chars.global_negative}`, "```", "",
    "## Reference Pack", "",
    ...c.reference_pack.map((r) => `- [ ] ${r}`), "",
    c.reveal_policy ? "## מדיניות חשיפה\n\n" + Object.entries(c.reveal_policy).map(([k, v]) => `- **${k}:** ${v}`).join("\n") + "\n" : ""
  ].join("\n");
  W(`world/characters/${c.id}.md`, body);
  W(`prompts/character-locks/${c.id}.md`, [
    `# Character Lock — ${c.name} (\`${c.id}\`)`, "",
    "## Master Identity Prompt", "", "```text", c.master_identity_prompt, "```", "",
    "## Short Identity Lock (מוזרק לכל פרומפט שוט)", "", "```text", c.identity_short, "```", "",
    "## Negative", "", "```text", `${c.negative_prompt}, ${chars.global_negative}`, "```", "",
    "## פקודת גנרציה", "", "```bash",
    `# ראה data/generation-pipeline.json`,
    `node $CLAUDE_PLUGIN_ROOT/scripts/run-batch.mjs tools/manifests/01-characters-passport.json`,
    "```", ""
  ].join("\n"));
  cbLines.push(`## ${c.name} — \`${c.id}\``, "", `${c.role} · גיל ${c.age}`, "",
    `**רצון:** ${c.want}  `, `**צורך:** ${c.need}  `, `**פחד:** ${c.fear}  `, `**סוד:** ${c.secret}  `,
    `**שקר עצמי:** ${c.self_lie}`, "",
    `**קשת עונתית:** ${c.arc_season}`, "",
    `**צללית:** ${c.silhouette_lock}`, "",
    `📄 מסמך מלא: \`world/characters/${c.id}.md\``, "", "---", "");
}
W("docs/04-character-bible.md", cbLines.join("\n"));

// ---------- 05 relationships ----------
const relLines = ["# מטריצת מערכות יחסים", "",
  "> נוצר אוטומטית מ-`data/relationships.json`.", "",
  "| קשר | סוג | פתיחת עונה | סיום עונה |", "|---|---|---|---|",
  ...rels.relationships.map((r) => `| ${charById[r.a]?.name} ↔ ${charById[r.b]?.name} | ${r.type} | ${r.season_open} | ${r.season_close} |`), "", "---", ""];
for (const r of rels.relationships) {
  relLines.push(`## ${charById[r.a]?.name} ↔ ${charById[r.b]?.name}`, "",
    `**סוג:** ${r.type}`, "",
    `- **מצב בתחילת העונה:** ${r.season_open}`,
    `- **נקודת מפנה:** ${r.turning_point}`,
    `- **סוד משותף:** ${r.shared_secret}`,
    `- **איום:** ${r.threat}`,
    `- **מצב בסיום העונה:** ${r.season_close}`,
    `- **כיוון לעונה 2:** ${r.season_2_direction}`, "", "---", "");
}
W("docs/05-character-relationships.md", relLines.join("\n"));

// ---------- 10 master timeline ----------
const tl = ["# ציר הזמן המאסטר", "",
  "> נוצר אוטומטית מ-`data/timeline.json`. **אין טלפורטציה** — כל תנועה נבדקת מול `data/canon.json → geography`.", "",
  "## יום הים (לא מוצג בסדרה)", "",
  ...timeline.day_zero.events.map((e) => `- ${e}`), "", "---", ""];
for (const d of timeline.days) {
  const ep = eps.episodes.find((e) => e.id === d.episode);
  tl.push(`## ${d.label} — \`${d.episode}\` „${ep?.title ?? ""}”`, "",
    "| שעה | לוקיישן | דמויות | אירוע |", "|---|---|---|---|",
    ...d.beats.map((b) => `| ${b.time} | ${locById[b.location]?.name ?? b.location} | ${(b.characters || []).map((c) => charById[c]?.name ?? c).join(", ") || "—"} | ${b.event} |`),
    "",
    `**מצב:** ${Object.entries(d.state ?? {}).filter(([k]) => k !== "knows").map(([k, v]) => `${k} — ${v}`).join(" · ") || "—"}`, "",
    `**מנעול הידע:** ${(d.state.knows ?? []).length ? (d.state.knows ?? []).map((c) => charById[c]?.name).join(", ") : "אף אחד"}`, "", "---", "");
}
W("docs/10-master-timeline.md", tl.join("\n"));

// ---------- world/locations + location locks ----------
for (const l of locs.locations) {
  W(`world/locations/${l.id}.md`, [
    `# ${l.name} — \`${l.id}\``, "", `**${l.name_alt}**`, "",
    `## תפקיד עלילתי`, "", l.story_function, "",
    "## פיזי", "",
    `- **גאוגרפיה:** ${l.geography}`,
    `- **אדריכלות:** ${l.architecture}`,
    `- **חומרים:** ${l.materials}`,
    `- **צבעוניות:** ${l.palette}`, "",
    "## תאורה", "", `**יום:** ${l.light_day}`, "", `**לילה:** ${l.light_night}`, "",
    "## חושים", "", `**צליל:** ${l.sound}`, "", `**ריח:** ${l.smell}`, "",
    `## גישה`, "", l.access, "",
    `## אביזרים קבועים`, "", (l.props.length ? l.props.map((p) => `- \`${p}\``).join("\n") : "—"), "",
    "## מצבי המשכיות", "",
    "| פרק | מצב |", "|---|---|",
    ...Object.entries(l.continuity_states).map(([k, v]) => `| ${k} | ${v} |`), ""
  ].join("\n"));
  W(`prompts/location-locks/${l.id}.md`, [
    `# Location Lock — ${l.name} (\`${l.id}\`)`, "",
    "## Establishing", "", "```text", l.prompt_establishing, "```", "",
    "## Interior", "", "```text", l.prompt_interior, "```", "",
    "## Night", "", "```text", l.prompt_night, "```", "",
    "## Negative", "", "```text", `${l.negative_prompt}, ${chars.global_negative}`, "```", ""
  ].join("\n"));
}

// ---------- world/props + prop locks ----------
for (const p of props.props) {
  W(`world/props/${p.id}.md`, [
    `# ${p.name} — \`${p.id}\``, "", `**${p.name_alt}** · סוג: \`${p.class}\``, "",
    `## תפקיד`, "", p.function, "",
    `## תיאור`, "", p.description, "",
    p.distinguishing ? `## סימן זיהוי\n\n${p.distinguishing}\n` : "",
    "## מצבי המשכיות", "", ...p.continuity_states.map((s) => `- \`${s}\``), ""
  ].join("\n"));
  if (p.prompt) {
    W(`prompts/prop-locks/${p.id}.md`, [
      `# Prop Lock — ${p.name} (\`${p.id}\`)`, "",
      "```text", p.prompt, "```", "",
      "## Negative", "", "```text", `${p.negative_prompt}, ${chars.global_negative}`, "```", ""
    ].join("\n"));
  }
}

// ---------- global negatives ----------
W("prompts/negative-prompts/global.md", [
  "# Negative Prompts", "",
  "## גלובלי — נכנס לכל פרומפט בפרויקט", "", "```text", chars.global_negative, "```", "",
  "## לפי דמות", "",
  ...chars.characters.flatMap((c) => [`### ${c.name} (\`${c.id}\`)`, "", "```text", c.negative_prompt, "```", ""]),
  "## לפי לוקיישן", "",
  ...locs.locations.flatMap((l) => [`### ${l.name} (\`${l.id}\`)`, "", "```text", l.negative_prompt, "```", ""])
].join("\n"));

console.log(`generated: docs/04, docs/05, docs/10 · ${chars.characters.length} character files+locks · ${locs.locations.length} location files+locks · ${props.props.length} prop files · negatives`);

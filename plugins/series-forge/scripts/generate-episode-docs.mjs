#!/usr/bin/env node
/** מייצר את קבצי הפרק הנגזרים מן הנתונים ומן התסריט.
 *  00,01,02,03,05,10,11,12,13,14,15,16 + subtitles-primary.srt + subtitles-secondary.srt */
import fs from "node:fs";
import path from "node:path";
import { ROOT, p as P, loadData, episodeDir, hhmmss, toSec } from "./lib/config.mjs";

const D = loadData();
const canon = D.canon, L = canon.limits;
const eps = D.episodes, chars = D.characters, locs = D.locations;
const props = D.props ?? { props: [] };
const wardrobe = D.wardrobe ?? { states: [] };
const timeline = D.timeline ?? { days: [] };

const charById = Object.fromEntries(chars.characters.map((c) => [c.id, c]));
const locById = Object.fromEntries(locs.locations.map((l) => [l.id, l]));
const propById = Object.fromEntries(props.props.map((p) => [p.id, p]));
const wardrobeById = Object.fromEntries(wardrobe.states.map((w) => [w.id, w]));
const W = (d, f, text) => { fs.mkdirSync(P(d), { recursive: true }); fs.writeFileSync(path.join(P(d), f), text); };

const hms = hhmmss;
const srtTime = (sec) => `${hhmmss(sec)},${String(Math.round((sec % 1) * 1000)).padStart(3, "0")}`;

/** מפרק שדה dialogue של שוט לשורות { speaker, text } */
function parseDialogue(raw) {
  if (!raw) return [];
  return raw.split("/").map((chunk) => {
    const t = chunk.trim();
    const m = t.match(/^([^:]{1,24}):\s*(.+)$/);
    return m ? { speaker: m[1].trim(), text: m[2].trim() } : { speaker: "", text: t };
  }).filter((l) => l.text);
}

let made = 0;
for (const ep of eps.episodes) {
  const dir = episodeDir(canon, ep);
  fs.mkdirSync(P(dir), { recursive: true });
  const shotsPath = P(`data/shots/${ep.id}.json`);
  const doc = fs.existsSync(shotsPath) ? JSON.parse(fs.readFileSync(shotsPath, "utf8")) : null;
  const shots = doc?.shots ?? [];
  const secs = shots.reduce((s, x) => s + x.duration_seconds, 0) || ep.target_seconds;
  const dayLabel = (n) => (canon.day_label_template || "יום {n}").replace("{n}", n);
  const days = (ep.days ?? []).map((d) => timeline.days.find((x) => x.day === d)).filter(Boolean);

  // ---------- 00 overview ----------
  W(dir, "00-episode-overview.md", [
    `# ${ep.title} — סקירת פרק`, "",
    `**${ep.title_alt}** · \`${ep.id}\` · פרק ${ep.number} מתוך 10`, "",
    "| | |", "|---|---|",
    `| יום בעלילה | ${ep.days.map((d) => dayLabel(d)).join(" + ")} |`,
    `| משך יעד | ${hms(ep.target_seconds)} (${ep.target_seconds} שניות) |`,
    `| משך בפועל לפי שוטים | ${shots.length ? `${hms(secs)} (${secs} שניות)` : "— טרם נבנה שוט־ליסט"} |`,
    `| שוטים | ${shots.length || "—"} |`,
    `| POV | ${charById[ep.pov]?.name ?? ep.pov} |`, "", "## Logline", "", `> ${ep.logline_he}`, "",
    "## קווי עלילה", "", `**A —** ${ep.plot_a}`, "", `**B —** ${ep.plot_b ?? "—"}`, "",
    "## דמויות", "",
    "| דמות | מדברת |", "|---|---|",
    ...(ep.characters || []).map((c) => `| ${charById[c]?.name ?? c} | ${(ep.speaking_characters || []).includes(c) ? "✅" : "—"} |`), "",
    "## לוקיישנים", "",
    ...(ep.locations || []).map((l) => `- **${locById[l]?.name ?? l}** — ${locById[l]?.story_function ?? ""}`), "",
    "## מוטיבים", "",
    `- **חזותי:** ${ep.visual_motif}`, `- **קולי:** ${ep.audio_motif}`, "",
    ep.reveal_stage ? `## פרעה\n\n\`${ep.reveal_stage}\` — ראה \`docs/12-continuity.md\`\n` : "",
    "## קבצים", "",
    "| קובץ | תוכן |", "|---|---|",
    "| `04-screenplay-hebrew.md` | התסריט המלא |",
    "| `06-shot-list.csv` · `07-shot-list.md` | שוט־ליסט |",
    "| `08-image-prompts.md` | פרומפטי Grok Imagine 2.0 |",
    "| `09-video-prompts.md` | פרומפטי Kling |",
    "| `12-edit-plan.md` | תוכנית עריכה |",
    "| `13-continuity.md` | המשכיות |", ""
  ].join("\n"));

  // ---------- 01 logline & theme ----------
  W(dir, "01-logline-and-theme.md", [
    `# ${ep.title} — Logline ותמה`, "",
    "## Logline", "", `> ${ep.logline_he}`, "",
    "## תמות שהפרק משרת", "",
    ...(ep.themes || []).map((t) => `- \`${t}\` — ראה \`docs/01-series-bible.md\``), "",
    "## המנוע שנשבר בפרק הזה", "",
    `${ep.plot_a}`, "",
    "## שאלת הפרק", "",
    `> ${ep.inciting_incident}`, "",
    "## מה הצופה יודע בסוף", "",
    `${ep.cliffhanger}`, "",
    "## מה עדיין מוסתר", "",
    ep.number < 8 ? "- שפרעה חי\n- מה בדיוק ראה סאבו\n- מי חיבל בשיקום הכוח" :
    ep.number < 10 ? "- מה פרעה ראה בתוך המים\n- מדוע דווקא הוא שרד" :
    "- מה פרעה ראה בתוך המים\n- מדוע דווקא הוא שרד\n- מה יקרה לחותם", ""
  ].join("\n"));

  // ---------- 02 beat sheet ----------
  W(dir, "02-beat-sheet.md", [
    `# ${ep.title} — Beat Sheet`, "",
    "| # | Beat | תיאור |", "|---|---|---|",
    `| 1 | **Hook** | ${ep.hook} |`,
    `| 2 | **Inciting Incident** | ${ep.inciting_incident} |`,
    `| 3 | **Turn 1** | ${ep.turn_1} |`,
    `| 4 | **Midpoint** | ${ep.midpoint} |`,
    `| 5 | **Turn 2** | ${ep.turn_2} |`,
    `| 6 | **החלטה רגשית** | ${ep.emotional_decision} |`,
    `| 7 | **Cliffhanger** | ${ep.cliffhanger} |`, "",
    "## חלוקת זמן", "",
    "```",
    "00:00–00:10   Hook",
    "00:10–00:55   הצגת הבעיה",
    "00:55–02:00   לחץ וסיבוך",
    "02:00–03:10   שינוי מאזן הכוחות",
    "03:10–04:10   החלטה או עימות",
    "04:10–04:45   גילוי או היפוך",
    `04:45–${hms(secs).slice(3)}   קליף־האנגר`,
    "```", "",
    "## מבחן הקליף־האנגר", "",
    "השאלה: **איזו בחירה של איזו דמות ייצרה אותו?**", "",
    `**התשובה:** ${ep.emotional_decision}`, ""
  ].join("\n"));

  // ---------- 03 scene breakdown ----------
  const scenes = {};
  shots.forEach((s) => { (scenes[s.scene_id] ||= []).push(s); });
  W(dir, "03-scene-breakdown.md", [
    `# ${ep.title} — פירוק סצנות`, "",
    shots.length ? "" : "> טרם נבנה שוט־ליסט לפרק זה. הפירוק ייווצר אוטומטית לאחר יצירת `data/shots/" + ep.id + ".json`.",
    ...(shots.length ? [
      "| סצנה | לוקיישן | שעה | שוטים | משך | דמויות |", "|---|---|---|---|---|---|",
      ...Object.entries(scenes).map(([sid, arr]) => {
        const d = arr.reduce((s, x) => s + x.duration_seconds, 0);
        const cs = [...new Set(arr.flatMap((x) => x.character_ids || []))].map((c) => charById[c]?.name ?? c);
        return `| \`${sid}\` | ${locById[arr[0].location_id]?.name} | ${arr[0].time_of_day} | ${arr.length} | ${d}s | ${cs.join(", ") || "—"} |`;
      }), "", "---", "",
      ...Object.entries(scenes).flatMap(([sid, arr]) => [
        `## \`${sid}\``, "",
        `**לוקיישן:** ${locById[arr[0].location_id]?.name} · **שעה:** ${arr[0].time_of_day} · **משך:** ${arr.reduce((s, x) => s + x.duration_seconds, 0)}s · **שוטים:** ${arr.length}`, "",
        "**מה משתנה בסצנה:**", "",
        arr.map((x) => `- ${x.subject_action}`).join("\n"), "",
        "**מידע שהצופה מקבל:** " + (arr.some((x) => x.dialogue) ? "דרך דיאלוג ופעולה" : "דרך פעולה בלבד — סצנה שקטה"), "", "---", ""
      ])
    ] : [])
  ].join("\n"));

  // ---------- 05 dialogue only ----------
  const dlg = shots.flatMap((s) => parseDialogue(s.dialogue).map((l) => ({ ...l, shot: s.shot_id, t: s.start_time })));
  W(dir, "05-dialogue-only.md", [
    `# ${ep.title} — דיאלוג בלבד`, "",
    `> להקלטה ב-ElevenLabs \`eleven_v3\`. הגייה: \`docs/07-dialogue.md\``, "",
    dlg.length ? "" : "> אין דיאלוג מתועד בשוטים עדיין.",
    ...dlg.flatMap((l) => [`**${l.speaker}** \`${l.shot}\` @ ${l.t}`, "", `> ${l.text}`, ""]),
    "---", "",
    `**סה״כ שורות:** ${dlg.length}`, "",
    `**השורה הארוכה ביותר:** ${dlg.length ? Math.max(...dlg.map((l) => l.text.split(/\s+/).length)) : 0} מילים ${dlg.length && Math.max(...dlg.map((l) => l.text.split(/\s+/).length)) <= 16 ? "✅" : "🔴"}`, ""
  ].join("\n"));

  // ---------- 10 audio plan ----------
  W(dir, "10-audio-plan.md", [
    `# ${ep.title} — תוכנית סאונד`, "",
    `**המוטיב הקולי של הפרק:** ${ep.audio_motif}`, "",
    "## שכבות", "",
    "| שכבה | תוכן |", "|---|---|",
    `| Ambience | ${[...new Set((ep.locations || []).map((l) => locById[l]?.sound))].join(" · ")} |`,
    `| מוטיב ים | ${shots.filter((s) => /מלח|מים|ים|גל|טפט/.test(`${s.sfx} ${s.music}`)).map((s) => s.shot_id).join(", ") || "—"} |`,
    `| שקט מוחלט | ${shots.filter((s) => /שקט מוחלט/.test(s.sfx || "")).map((s) => s.shot_id).join(", ") || "—"} |`, "",
    "## SFX לפי שוט", "",
    shots.length ? "| שוט | SFX |\n|---|---|\n" + shots.filter((s) => s.sfx).map((s) => `| \`${s.shot_id}\` | ${s.sfx} |`).join("\n") : "> טרם נבנה שוט־ליסט.", "",
    "## מקור", "",
    `- **מוזיקה ו-SFX:** ${D.pipeline?.audio?.music_and_sfx?.engine || "ספריית סטוק"} — חיפוש לפני גנרציה`,
    `- **קול:** ${D.pipeline?.audio?.voice?.engine || "TTS"} בלבד`, "",
    "## חוקי מיקס", "",
    "- דיאלוג תמיד מובן", "- טווח דינמי רחב — שקט הוא שקט",
    "- מוטיב הים ב-LFE בלבד",
    `- הד לפי לוקיישן: ${(ep.locations || []).map((l) => `${locById[l]?.name}`).join(" · ")}`, "",
    "## הקאט לשחור", "",
    "1. הצליל האחרון נחתך **על הפריים**", "2. שלוש שניות שחור מוחלט", "3. כרטיס סיום", ""
  ].join("\n"));

  // ---------- 11 music plan ----------
  W(dir, "11-music-plan.md", [
    `# ${ep.title} — תוכנית מוזיקה`, "",
    "> **אין מוזיקה רציפה.** מוזיקה נכנסת כדי לעשות עבודה ויוצאת.", "",
    "## כניסות", "",
    "| שוט | תפקיד | תיאור |", "|---|---|---|",
    ...shots.filter((s) => s.music && s.music !== "אין").map((s) => `| \`${s.shot_id}\` | ${/מוטיב/.test(s.music) ? "מוטיב" : "טון"} | ${s.music} |`),
    shots.filter((s) => s.music && s.music !== "אין").length ? "" : "| — | — | טרם נבנה שוט־ליסט |", "",
    "## כלים מותרים", "",
    "תופי מסגרת · כלי הקשה עמוקים · כלי נשיפה עתיקים · קולות נשימה · מיתרים נמוכים · רחשים · מקהלות מאופקות · סיסטרום במינון מוגבל", "",
    "## 🔴 אסור", "",
    "מיתרים תזמורתיים הוליוודיים · „מזרח תיכון גנרי” · Braaam · קרשנדו מסמן · מוזיקה תחת דיאלוג במועצה", "",
    "## מקור", "",
    `${D.pipeline?.audio?.music_and_sfx?.engine || "ספריית סטוק"}. חיפוש לפני גנרציה.`, ""
  ].join("\n"));

  // ---------- 12 edit plan ----------
  const longShots = shots.filter((s) => s.duration_seconds >= 12);
  const shortShots = shots.filter((s) => s.duration_seconds <= 6);
  W(dir, "12-edit-plan.md", [
    `# ${ep.title} — תוכנית עריכה`, "",
    `**משך יעד:** ${hms(secs)} · **שוטים:** ${shots.length}`, "",
    "## קצב", "",
    `- אורך שוט ממוצע: ${shots.length ? (secs / shots.length).toFixed(1) : "—"} שניות`,
    `- השוט הארוך ביותר: ${shots.length ? Math.max(...shots.map((s) => s.duration_seconds)) : "—"}s`,
    `- השוט הקצר ביותר: ${shots.length ? Math.min(...shots.map((s) => s.duration_seconds)) : "—"}s`, "",
    "## סדר שוטים ונקודות Cut", "",
    shots.length ? "| # | שוט | משך | מעבר |\n|---|---|---|---|\n" + shots.map((s) => `| ${s.shot_order} | \`${s.shot_id}\` | ${s.duration_seconds}s | ${s.transition} |`).join("\n") : "> טרם נבנה שוט־ליסט.", "",
    "## J-Cuts ו-L-Cuts", "",
    "- **J-Cut:** קול הסצנה הבאה נכנס 6–12 פריימים לפני התמונה — בכל מעבר בין לוקיישנים.",
    "- **L-Cut:** קול הסצנה היוצאת ממשיך לתוך הבאה — בעיקר אחרי שורות דיאלוג משמעותיות.",
    "- **Sound Bridge:** מוטיב הים חוצה מעברים.", "",
    "## שוטי גיבוי ומרווח", "",
    `**ניתן להאריך** (שוטים סטטיים): ${shots.filter((s) => s.camera_movement === "LOCKED OFF" && !s.dialogue).slice(0, 5).map((s) => `\`${s.shot_id}\``).join(", ") || "—"}`, "",
    `**ניתן לקצר** (שוטים ארוכים): ${longShots.slice(0, 5).map((s) => `\`${s.shot_id}\``).join(", ") || "—"}`, "",
    `**שוטים קצרים — לא לגעת:** ${shortShots.map((s) => `\`${s.shot_id}\``).join(", ") || "—"}`, "",
    "## ייצור במקטעים", "",
    (() => {
      const longs = shots.filter((s) => s.duration_seconds > L.max_shot_seconds);
      if (!longs.length) return "כל השוטים בפרק זה קצרים מן הסף — אין צורך בפירוק.";
      return [
        `> שוט מעל ${L.max_shot_seconds} שניות מיוצר במקטעים ומחובר בקאט בלתי נראה. מעל ${L.max_shot_seconds} שניות מודלי וידאו מתחילים למרוף.`, "",
        "| שוט | משך | מקטעים |", "|---|---|---|",
        ...longs.map((s) => `| \`${s.shot_id}\` | ${s.duration_seconds}s | ${Math.ceil(s.duration_seconds / L.segment_max_seconds)} |`)
      ].join("\n");
    })(), "",
    "## הסתרת מגבלות AI", "",
    `- לחתוך **לפני** מורף — אף שוט לא מוחזק מעל ${L.max_shot_seconds} שניות`,
    "- להסתיר שינוי פנים ב-Reverse Shot",
    "- להשתמש בתקריבי אביזר במקום בתקריבי ידיים ממושכים",
    "- קהל בצלליות ובשכבות בלבד",
    "- קול מחוץ לפריים במקום דמות שנייה מדברת", "",
    "## קצב הקליף־האנגר", "",
    `${ep.cliffhanger}`, "",
    "1. השוט האחרון מוחזק עד הסוף ללא קיצור",
    "2. הקאט לשחור על הפריים המדויק",
    "3. 3 שניות שחור מוחלט", "4. כרטיס סיום 5 שניות", ""
  ].join("\n"));

  // ---------- 13 continuity ----------
  const usedWardrobe = [...new Set(shots.flatMap((s) => s.wardrobe_ids || []))];
  const usedProps = [...new Set(shots.flatMap((s) => s.prop_ids || []))];
  W(dir, "13-continuity.md", [
    `# ${ep.title} — המשכיות`, "",
    `**יום בעלילה:** ${ep.days.map((d) => dayLabel(d)).join(" + ")}`, "",
    "## תלבושות בפרק", "",
    usedWardrobe.length ? "| מזהה | דמות | בגד | מצב | פציעות |\n|---|---|---|---|---|\n" + usedWardrobe.map((w) => {
      const st = wardrobeById[w];
      return st ? `| \`${w}\` | ${charById[st.character_id]?.name} | ${st.garment} | ${st.condition} | ${st.injuries} |` : `| \`${w}\` | ⚠ לא רשום | | | |`;
    }).join("\n") : "> טרם נבנה שוט־ליסט.", "",
    "## אביזרים בפרק", "",
    usedProps.length ? usedProps.map((p) => `- **${propById[p]?.name ?? p}** (\`${p}\`) — ${(propById[p]?.continuity_states || []).filter((s) => s.includes(ep.id)).join(", ") || "מצב לא מסומן לפרק זה"}`).join("\n") : "—", "",
    "## מנעולי ידע", "",
    ...days.flatMap((d) => [
      `**${d.label_he}**`,
      `- מנעול הידע: ${(d.state?.knows ?? []).length ? (d.state.knows).map((c) => charById[c]?.name ?? c).join(", ") : "**אף אחד**"}`,
      `- מצב: ${d.state?.note ?? "—"}`, ""
    ]),
    "## חשיפת פרעה", "",
    `**שלב מותר בפרק זה:** \`${ep.reveal_stage ?? "ABSENT"}\``, "",
    shots.length ? `שוטים בשלב זה: ${shots.filter((s) => s.reveal_stage !== "ABSENT").map((s) => `\`${s.shot_id}\``).join(", ") || "אין — כל השוטים ABSENT"}` : "", "",
    "## הערות המשכיות לפי שוט", "",
    shots.length ? "| שוט | הערה |\n|---|---|\n" + shots.filter((s) => s.continuity_notes).map((s) => `| \`${s.shot_id}\` | ${s.continuity_notes} |`).join("\n") : "> טרם נבנה שוט־ליסט.", ""
  ].join("\n"));

  // ---------- 14 assets required ----------
  const usedChars = [...new Set(shots.flatMap((s) => s.character_ids || []))];
  const usedLocs = [...new Set(shots.map((s) => s.location_id))];
  W(dir, "14-assets-required.md", [
    `# ${ep.title} — נכסים נדרשים`, "",
    "## דמויות", "",
    ...(usedChars.length ? usedChars : ep.characters || []).map((c) => `- [ ] \`${c}\` — ${charById[c]?.name} · Reference: \`assets/01-characters/passport/${c.toLowerCase().replace(/_/g, "-")}-passport-1.jpg\``), "",
    "## לוקיישנים", "",
    ...(usedLocs.length ? usedLocs : ep.locations || []).map((l) => `- [ ] \`${l}\` — ${locById[l]?.name} · Plates: establishing / interior / night`), "",
    "## אביזרים", "",
    ...usedProps.map((p) => `- [ ] \`${p}\` — ${propById[p]?.name}`), usedProps.length ? "" : "—", "",
    "## פריימי בסיס", "",
    `- [ ] ${shots.length} פריימים → \`assets/05-shots/${ep.id}/\``, "",
    "```bash",
    `node $CLAUDE_PLUGIN_ROOT/scripts/build-shot-manifest.mjs ${ep.id}`,
    `node $CLAUDE_PLUGIN_ROOT/scripts/run-batch.mjs tools/manifests/05-shots-${ep.id}.json --workers 6`,
    "```", "",
    "## קול", "",
    ...(ep.speaking_characters || []).map((c) => `- [ ] ${charById[c]?.name} — ElevenLabs \`eleven_v3\``), ""
  ].join("\n"));

  // ---------- 15 QC checklist ----------
  W(dir, "15-qc-checklist.md", [
    `# ${ep.title} — QC`, "",
    "## דרמטי", "",
    "```", "[ ] חמש השניות הראשונות מושכות", "[ ] ברור מי רוצה מה",
    "[ ] יש שינוי ביחסי הכוח", "[ ] הפרק מתקדם ולא רק מוסר מידע",
    "[ ] קיימת בחירה מוסרית", "[ ] הקליף־האנגר נובע מן העלילה",
    "[ ] לא נחשף יותר מדי", "[ ] המסתורין סביב פרעה נשמר",
    "[ ] יש קשר לתמות העונה", "[ ] אף דמות לא פועלת בטיפשות כדי לקדם עלילה",
    "[ ] הפרק ניתן להפקה ב-AI", "[ ] לא יותר מדי דמויות", "[ ] כל שוט נחוץ",
    "[ ] אפשר להבין ללא קריינות", "[ ] הדיאלוג נשמע טבעי בקול",
    "[ ] יש רגע שקט", "[ ] יש תמונה אחת שהצופה יזכור",
    "[ ] הסיום גורם לרצות את הפרק הבא", "```", "",
    "## היסטורי", "",
    "```", "[ ] אין אביזר מודרני", "[ ] אין ארכובות / אוכפים", "[ ] אין פלדה / שריון לוחות",
    "[ ] אין עמודים יווניים / קשתות רומיות / שיש", "[ ] אין פירמידות ברקע",
    "[ ] אין מטבעות / ספרים כרוכים / נייר", "[ ] אין כתב אקראי במוקד",
    "[ ] הארכיטקטורה עקבית", "[ ] זמן המסע הגיוני",
    "[ ] התלבושות עקביות למעמד", "[ ] הטקס הדתי מוצג בזהירות", "```", "",
    "## המשכיות", "",
    "```", "[ ] זהות פנים · גיל · גוון עור · שיער · זקן · צלקות",
    "[ ] תכשיטים · תלבושת · אביזרים", "[ ] יד ימין/שמאל", "[ ] מצב פציעה · מצב לכלוך",
    "[ ] שעה ביום · כיוון האור · מזג אוויר", "[ ] מספר אנשים · מיקום דמויות · מצב דלתות",
    "[ ] מה הדמות יודעת · מה עדיין לא", "[ ] מי ראה את פרעה",
    `[ ] אין חשיפת פרעה מעבר ל-\`${ep.reveal_stage ?? "ABSENT"}\``, "```", "",
    "## אתי", "",
    "```", "[ ] אין לעג לאמונה", "[ ] הנס לא הוסבר ולא בוטל", "[ ] אין אל בדמות אדם",
    "[ ] אין הצדקת עבדות", "[ ] אין סטריאוטיפים", "[ ] יש גיוון אנושי",
    "[ ] אין מוות של ילד על המסך", "[ ] ההבהרה קיימת בכרטיס הסיום", "```", "",
    "## טכני", "",
    "```", `[ ] משך ≤ 300 שניות (בפועל: ${secs})`, `[ ] ${shots.length} שוטים בטווח 18–28`,
    "[ ] 16:9 · 4K · 24fps", "[ ] כתוביות עברית", "[ ] כתוביות אנגלית",
    "[ ] `npm run validate-series` עובר", "```", ""
  ].join("\n"));

  // ---------- 16 social teaser ----------
  W(dir, "16-social-teaser.md", [
    `# ${ep.title} — חומרי רשת`, "",
    "## כותרת", "", `**${ep.title}** · פרק ${ep.number}`, "",
    "## תיאור לפלטפורמה", "", `${ep.logline_he}`, "", "---", "",
    "> סדרה בדיונית בהשראת המקרא והמדרש.", "",
    "## תקציר ללא ספוילרים", "", `${ep.plot_a}`, "",
    "## Hook לרשתות", "", `> ${ep.hook}`, "",
    "## שאלת דיון", "",
    `> ${ep.number <= 3 ? "מה הייתם עושים במקומם?" : ep.number <= 6 ? "מי צודק כאן — ולמה זה לא משנה?" : "האם אפשר להציל מדינה בלי לשקר לה?"}`, "",
    "## „בפרק הבא”", "",
    (() => { const nx = eps.episodes.find((x) => x.number === ep.number + 1); return nx ? `> ${nx.hook}` : "> *סוף העונה הראשונה.*"; })(), "",
    "## Thumbnail", "",
    `- קונספט: ${ep.visual_motif}`,
    `- 🔴 **אסור:** פניו של פרעה`, "",
    "## Disclaimer קצר", "", "> סדרה בדיונית בהשראת המקרא והמדרש.", ""
  ].join("\n"));

  // ---------- subtitles ----------
  const mkSrt = (lang) => {
    let i = 1, out = [];
    for (const s of shots) {
      const lines = parseDialogue(s.dialogue);
      if (!lines.length) continue;
      const start = toSec(s.start_time), end = toSec(s.end_time);
      const per = (end - start) / lines.length;
      lines.forEach((l, k) => {
        const a = start + k * per, b = start + (k + 1) * per - 0.08;
        out.push(`${i++}`, `${srtTime(a)} --> ${srtTime(b)}`,
          lang === "primary" ? (l.speaker ? `${l.speaker}: ${l.text}` : l.text)
                        : `[${l.speaker || "—"}] (translation pending)`, "");
      });
    }
    return out.join("\n");
  };
  W(dir, "subtitles-primary.srt", mkSrt("primary"));
  W(dir, "subtitles-secondary.srt", mkSrt("secondary"));

  made++;
}
console.log(`generated episode docs for ${made} episodes`);

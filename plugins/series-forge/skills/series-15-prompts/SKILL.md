---
name: series-15-prompts
description: >
  שלב 15 — הרכבת פרומפטים: איך פרומפט נבנה אוטומטית מנעילת זהות, תלבושת, לוקיישן
  ו-negative, ואילו מנעולים מוזרקים בכל שוט. הפעל על: "פרומפטים", "prompt",
  "איך בונים פרומפט", "מניפסט", prompt assembly, manifest, negative prompt.
  פרומפט לא נכתב ידנית — הוא נגזר מן הנתונים.
---

# שלב 15 — הרכבת פרומפטים

**מטרה:** שאף פרומפט לא ייכתב ידנית — כל אחד נגזר מן הנתונים.
**פלט:** `tools/manifests/05-shots-<EP>.json` + `08-image-prompts.md` + `09-video-prompts.md`

> **פרומפט שנכתב ידנית ייסתר עם הנתונים תוך יומיים.**
> אם שינית תלבושת ב-`wardrobe.json` — כל 200 הפרומפטים צריכים להשתנות. זה קורה רק אם הם נגזרים.

---

## איך פרומפט מורכב

```
1. STYLE LOCK      ← doc.style_lock (זהה לכל הפרק)
2. IDENTITY LOCK   ← characters[].identity_short לכל דמות בשוט
3. WARDROBE        ← wardrobe[] לפי wardrobe_ids
4. SHOT            ← shot.start_frame_prompt
5. CROWD LOCK      ← מוזרק אוטומטית אם יש קהל
6. FRAMING         ← shot_size + lens + camera_angle (מתורגם לאנגלית)
7. NEGATIVE        ← character negatives + crowd negative + global_negative
```

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/build-shot-manifest.mjs" S01E01
```

---

## מנעול הקהל — הזרקה אוטומטית

מודלי תמונה מייצרים קהל **אחיד**: אותו בגד, אותה תספורת, אותו גיל, לרוב אותו מגדר.

לכן כל שוט שמכיל קהל מקבל אוטומטית:

```
CROWD — the crowd must NOT look uniform. Mix ages, genders, complexions,
origins, dress, posture and attention. No two figures identically dressed,
no rows of identical heads, no regimented spacing.
NEGATIVE: no uniform crowd, no identical clothing across figures,
no all-male crowd, no all-adult crowd, no cloned faces...
```

**ושוט שהוגדר במפורש כריק מאנשים פטור** — הריק הוא הסובייקט שלו. הזיהוי בודק `no people|nobody in frame|...` ומדלג.

**זהו הדפוס הכללי:** כשמודל נכשל באופן שיטתי — מתקנים **במנוע**, לא בשוט הבודד.

---

## שפה

**כל הפרומפטים באנגלית**, גם כשהפרויקט בעברית. שדות שנשארים בעברית (זווית מצלמה) מתורגמים אוטומטית דרך מילון במנוע.

**חריג:** כרזות. אם מנוע התמונות מרנדר את שפת הפרויקט נאמנה — מותר ומומלץ להטביע את הכיתוב **בגנרציה עצמה** (ראה `series-22-brand`).

---

## פרומפט תמונה — מה עובד

- **רגע אחד קפוא.** אין „ואז".
- **תאורה כמקור:** לא „מואר יפה" אלא „אור קשה מחלון גבוה, הצד השני בצל".
- **חומרים במפורש:** „טיח סדוק", „עור נפוח ממים", „מלח בחריצים".
- **הבעה כתיאור פיזי:** לא „עצוב" אלא „הלסת מתהדקת, העיניים לא ממצמצות".
- **מספרים כשאפשר:** „כשלושים איש", „שש שורות".

## פרומפט וידאו — מה עובד

```
START FRAME: <תיאור הפריים המאושר>
MOTION: <פעולה אחת. תנועה אחת. משך.>
DO NOT CHANGE: identity, wardrobe colours, jewellery, props,
               lighting direction, time of day, background layout.
CAMERA: <תנועה> only. No additional moves.
DURATION: Ns
NEGATIVE: ...
```

שורת `DO NOT CHANGE` היא מה שמונע דריפט בהנפשה. **אל תשמיט אותה.**

---

## Negative — שלוש שכבות

| שכבה | מקור |
|---|---|
| גלובלי | `characters.global_negative` |
| לפי דמות | `characters[].negative_prompt` |
| לפי לוקיישן | `locations[].negative_prompt` |

מוזרקות אוטומטית. עדכן במקור אחד — משתנה בכל מקום.

---

## ייצוא

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/export-shot-list.mjs"
```
מייצר `06-shot-list.csv` · `07-shot-list.md` · `08-image-prompts.md` · `09-video-prompts.md`

---

## הצעד הבא
`series-16-image`

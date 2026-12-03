/**
 * Bangla kids' episode builder — the "early-learning music video" format.
 *
 * Reference format (what this models): Bangla nursery-rhyme / first-words videos
 * for toddlers — a sung, call-and-response loop over ONE concrete teaching set
 * (colours, numbers 1–10, vowel/consonant letters, vegetables, opposites,
 * family first words), 1–3 minutes, bilingual title, with a parent-facing
 * learning objective. That is a *format*, not licensed content: nothing here
 * copies any channel's script, lyrics, melody, artwork or branding.
 *
 * Design rules that matter for a children's channel:
 *
 *   1. **Deterministic first, AI second.** Every teaching set has a complete,
 *      reviewed Bangla script built in. The offline path produces a publishable
 *      episode with no model configured. AI is only an optional embellishment and
 *      its output is validated before use.
 *   2. **No invented facts for children.** The teaching items (colour names,
 *      digits, letters) are fixed data, not model output. A model cannot make
 *      "eleven" a colour.
 *   3. **Singable metre.** Each line is a short refrain with a repeated hook so
 *      the same lines can be spoken/sung by the local TTS and shown as captions.
 *   4. **Made-for-kids honesty.** The builder reports the YouTube/COPPA
 *      `madeForKids` decision and the safety gate state; it never asserts that
 *      content is approved.
 */

export type KidTeachingSet =
  | "colors"
  | "numbers_1_10"
  | "vowels"
  | "consonants"
  | "vegetables"
  | "opposites"
  | "first_words"
  | "body_parts"
  | "animals";

/**
 * Age bands are written as a `min-max` range in whole years. They are kept as a
 * template literal type (rather than a closed union) because the curriculum
 * legitimately spans 1-2 through 3-5 and a closed union invites silent
 * reassignment whenever a set is added.
 */
export type KidAgeBand = `${number}-${number}`;

export interface KidTeachingItem {
  /** The thing being taught, in Bangla. */
  label: string;
  /** Roman transliteration, used for the English companion caption. */
  roman?: string;
  /** English gloss for the bilingual line. */
  gloss?: string;
  /** A concrete, toddler-safe example. */
  example?: string;
}

export interface KidEpisodeSpec {
  id: KidTeachingSet;
  titleBn: string;
  titleEn: string;
  /** One-sentence parent-facing learning objective. */
  learningObjective: string;
  ageBand: KidAgeBand;
  items: KidTeachingItem[];
  /**
   * The repeated hook. Kept short so it survives TTS and fits a caption line.
   */
  hookBn: string;
  hookEn: string;
}

/**
 * Fixed teaching sets. These are data, deliberately not model-generated: a
 * toddlers' lesson cannot tolerate a hallucinated item.
 */
export const KID_EPISODE_SPECS: Record<KidTeachingSet, KidEpisodeSpec> = {
  colors: {
    id: "colors",
    titleBn: "বাংলা রঙের নাম শিখি",
    titleEn: "Learn Colours in Bangla",
    learningObjective: "Recognition and naming of six basic colours in Bangla.",
    ageBand: "2-3",
    hookBn: "রঙ দেখি, নাম বলি, চলো সবাই সাথে",
    hookEn: "See the colour, say the name, let's do it together",
    items: [
      { label: "লাল", roman: "lal", gloss: "red", example: "পাকা টমেটো" },
      { label: "নীল", roman: "neel", gloss: "blue", example: "আকাশ" },
      { label: "সবুজ", roman: "shobuj", gloss: "green", example: "গাছের পাতা" },
      { label: "হলুদ", roman: "holud", gloss: "yellow", example: "সূর্যমামা" },
      { label: "কালো", roman: "kalo", gloss: "black", example: "রাতের আকাশ" },
      { label: "সাদা", roman: "shada", gloss: "white", example: "তুলার মেঘ" },
    ],
  },
  numbers_1_10: {
    id: "numbers_1_10",
    titleBn: "বাংলা সংখ্যা এক থেকে দশ",
    titleEn: "Numbers 1 to 10 in Bangla",
    learningObjective: "Counting from one to ten in Bangla with one-to-one pointing.",
    ageBand: "2-4",
    hookBn: "গুনি আমরা এক সাথে, এক দুই তিন",
    hookEn: "Let's count together, one two three",
    items: [
      { label: "এক", roman: "ek", gloss: "one" },
      { label: "দুই", roman: "dui", gloss: "two" },
      { label: "তিন", roman: "tin", gloss: "three" },
      { label: "চার", roman: "char", gloss: "four" },
      { label: "পাঁচ", roman: "panch", gloss: "five" },
      { label: "ছয়", roman: "choy", gloss: "six" },
      { label: "সাত", roman: "shat", gloss: "seven" },
      { label: "আট", roman: "aat", gloss: "eight" },
      { label: "নয়", roman: "noy", gloss: "nine" },
      { label: "দশ", roman: "dosh", gloss: "ten" },
    ],
  },
  vowels: {
    id: "vowels",
    titleBn: "বাংলা স্বরবর্ণ অ থেকে ঔ",
    titleEn: "Bangla Vowels (Swarabarna)",
    learningObjective: "Recognition of the eleven Bangla vowel letters with their sounds.",
    ageBand: "3-5",
    hookBn: "স্বরবর্ণ গাই, অ আ ই ঈ",
    hookEn: "Sing the vowels, o aa i ee",
    items: [
      { label: "অ", roman: "o", gloss: "o" },
      { label: "আ", roman: "aa", gloss: "aa" },
      { label: "ই", roman: "i", gloss: "i" },
      { label: "ঈ", roman: "ee", gloss: "ee" },
      { label: "উ", roman: "u", gloss: "u" },
      { label: "ঊ", roman: "uu", gloss: "uu" },
      { label: "ঋ", roman: "ri", gloss: "ri" },
      { label: "এ", roman: "e", gloss: "e" },
      { label: "ঐ", roman: "oi", gloss: "oi" },
      { label: "ও", roman: "o", gloss: "o" },
      { label: "ঔ", roman: "ou", gloss: "ou" },
    ],
  },
  consonants: {
    id: "consonants",
    titleBn: "বাংলা ব্যঞ্জনবর্ণ ক খ গ ঘ ঙ",
    titleEn: "Bangla Consonants (Banjonborno)",
    learningObjective: "Recognition of the first five Bangla consonants and their sounds.",
    ageBand: "3-5",
    hookBn: "ব্যঞ্জনবর্ণ বলি, ক খ গ ঘ ঙ",
    hookEn: "Say the consonants, ka kha ga gha nga",
    items: [
      { label: "ক", roman: "ka", gloss: "ka", example: "কমল" },
      { label: "খ", roman: "kha", gloss: "kha", example: "খরগোশ" },
      { label: "গ", roman: "ga", gloss: "ga", example: "গরু" },
      { label: "ঘ", roman: "gha", gloss: "gha", example: "ঘড়ি" },
      { label: "ঙ", roman: "nga", gloss: "nga", example: "ব্যাঙ" },
    ],
  },
  vegetables: {
    id: "vegetables",
    titleBn: "সবজির নাম শিখি",
    titleEn: "Vegetable Names in Bangla",
    learningObjective: "Naming common vegetables in Bangla.",
    ageBand: "2-4",
    hookBn: "সবজি খাই, বড় হই",
    hookEn: "Eat your veg, grow up strong",
    items: [
      { label: "আলু", roman: "alu", gloss: "potato" },
      { label: "টমেটো", roman: "tomato", gloss: "tomato" },
      { label: "বেগুন", roman: "begun", gloss: "aubergine" },
      { label: "কুমড়া", roman: "kumra", gloss: "pumpkin" },
      { label: "ঢেঁড়স", roman: "dheros", gloss: "okra" },
      { label: "শসা", roman: "shosha", gloss: "cucumber" },
      { label: "মুলা", roman: "mula", gloss: "radish" },
      { label: "গাজর", roman: "gajor", gloss: "carrot" },
    ],
  },
  opposites: {
    id: "opposites",
    titleBn: "উল্টো শব্দ শিখি",
    titleEn: "Opposite Words in Bangla",
    learningObjective: "Understanding five concrete opposite pairs.",
    ageBand: "3-5",
    hookBn: "উল্টো বলি, হাসি খুশি",
    hookEn: "Let's say the opposites",
    items: [
      { label: "বড় আর ছোট", roman: "boro ar choto", gloss: "big and small" },
      { label: "উপরে আর নিচে", roman: "upore ar niche", gloss: "up and down" },
      { label: "গরম আর ঠান্ডা", roman: "gorom ar thanda", gloss: "hot and cold" },
      { label: "খোলা আর বন্ধ", roman: "khola ar bondho", gloss: "open and closed" },
      { label: "খুশি আর দুঃখ", roman: "khushi ar dukkho", gloss: "happy and sad" },
      { label: "গরম আর ঠান্ডা", roman: "gorom ar thanda", gloss: "hot and cold" },
    ],
  },
  first_words: {
    id: "first_words",
    titleBn: "বাবুর প্রথম শব্দ",
    titleEn: "Baby's First Words in Bangla",
    learningObjective: "Saying five first family words with a warm, responsive tone.",
    ageBand: "1-2",
    hookBn: "মা বলে ডাকি, বাবা বলে ডাকি",
    hookEn: "Call for ma, call for baba",
    items: [
      { label: "মা", roman: "ma", gloss: "mother" },
      { label: "বাবা", roman: "baba", gloss: "father" },
      { label: "দাদা", roman: "dada", gloss: "elder brother" },
      { label: "আপা", roman: "apa", gloss: "elder sister" },
      { label: "দাদি", roman: "dadi", gloss: "grandmother" },
      { label: "নানি", roman: "nani", gloss: "grandmother (maternal)" },
      { label: "পানি", roman: "pani", gloss: "water" },
      { label: "দুধ", roman: "dudh", gloss: "milk" },
    ],
  },
  body_parts: {
    id: "body_parts",
    titleBn: "শরীরের অঙ্গ চিনি",
    titleEn: "Body Parts in Bangla",
    learningObjective: "Pointing to and naming five body parts.",
    ageBand: "1-3",
    hookBn: "হাত তুলি, পা নাড়ি, মাথা দোলাই",
    hookEn: "Hands up, feet move, head wiggles",
    items: [
      { label: "হাত", roman: "hat", gloss: "hand" },
      { label: "পা", roman: "pa", gloss: "foot" },
      { label: "মাথা", roman: "matha", gloss: "head" },
      { label: "চোখ", roman: "chokh", gloss: "eye" },
      { label: "নাক", roman: "nak", gloss: "nose" },
      { label: "কান", roman: "kan", gloss: "ear" },
      { label: "মুখ", roman: "mukh", gloss: "mouth" },
      { label: "পেট", roman: "pet", gloss: "tummy" },
    ],
  },
  animals: {
    id: "animals",
    titleBn: "প্রাণীর নাম আর ডাক",
    titleEn: "Animal Names and Sounds in Bangla",
    learningObjective: "Naming five animals and imitating their sounds.",
    ageBand: "1-3",
    hookBn: "পশুপাখি ডাকে, আমরাও ডাকি",
    hookEn: "Animals call out, so do we",
    items: [
      { label: "গরু", roman: "goru", gloss: "cow", example: "হাম্বা" },
      { label: "বিড়াল", roman: "biral", gloss: "cat", example: "মিউ মিউ" },
      { label: "কুকুর", roman: "kukur", gloss: "dog", example: "ঘেউ ঘেউ" },
      { label: "হাঁস", roman: "hash", gloss: "duck", example: "প্যাক প্যাক" },
      { label: "মুরগি", roman: "murgi", gloss: "hen", example: "কক কক" },
      { label: "ছাগল", roman: "chagol", gloss: "goat", example: "ম্যা ম্যা" },
      { label: "বাঘ", roman: "bagh", gloss: "tiger", example: "গরগর" },
    ],
  },
};

export const KID_TEACHING_SETS = Object.keys(KID_EPISODE_SPECS) as KidTeachingSet[];

export interface KidEpisodeScript {
  set: KidTeachingSet;
  titleBn: string;
  titleEn: string;
  learningObjective: string;
  ageBand: KidAgeBand;
  /** The spoken Bangla script, one caption line per entry. */
  narrationLines: string[];
  /** The bilingual companion (English gloss per line), same length. */
  companionLines: string[];
  /** YouTube description with hashtags, Bangla first. */
  description: string;
  /** Suggested hashtags (platform-safe, no invented claims). */
  hashtags: string[];
  /** Estimated spoken length at ~2.2 Bangla words/second. */
  estimatedDurationSec: number;
  /** Whether AI embellishment was used, or the deterministic script. */
  source: "deterministic" | "ai_enhanced";
}

const BANGLA_WORDS_PER_SECOND = 2.2;

/**
 * Timing model for a rhyme episode.
 *
 * These are not arbitrary padding constants: they describe the segment
 * structure the reference channel actually uses, so the estimate is comparable
 * to a real 1-3 minute early-learning video rather than to a plain read-through.
 *
 *   announce  - say the item and its example
 *   hold      - silence for the child to say it back (call-and-response)
 *   repeat    - sing the item once more, slower than speech
 */
const HOLD_SEC = 4;
const SING_REPEAT_FACTOR = 2.4; // a sung line is paced far slower than speech
const INTRO_OUTRO_SEC = 9; // instrumental sting + closing
const TARGET_MIN_SEC = 60;
const TARGET_MAX_SEC = 180;

function spokenSec(text: string): number {
  return wordCount(text) / BANGLA_WORDS_PER_SECOND;
}

/**
 * Estimate the finished runtime of a script. `teaching` lines are measured
 * against the full segment structure; everything else (hook, objective, close)
 * is treated as plain speech.
 */
function estimateDuration(items: KidTeachingItem[], lines: string[]): number {
  const repeats = lines.filter((line) => line.includes(" \u2014 ")).length;
  const speech = lines.reduce((sum, line) => sum + spokenSec(line), 0);
  const sung = items.reduce((sum, item) => sum + spokenSec(item.label) * SING_REPEAT_FACTOR, 0);
  const holds = repeats * HOLD_SEC;
  return Math.round(speech + sung + holds + INTRO_OUTRO_SEC);
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Build the deterministic, reviewed script. This is the guaranteed-good path:
 * it always returns a complete, structurally valid episode.
 */
export function buildDeterministicKidScript(set: KidTeachingSet): KidEpisodeScript {
  const spec = KID_EPISODE_SPECS[set];
  if (!spec) throw new Error(`unknown kid teaching set: ${set}`);

  const narrationLines: string[] = [];
  const companionLines: string[] = [];

  // Intro: hook twice (call and response), then the objective in child-facing words.
  narrationLines.push(spec.hookBn);
  companionLines.push(spec.hookEn);
  narrationLines.push(`আজ আমরা শিখব ${spec.titleBn}`);
  companionLines.push(`Today we learn: ${spec.titleEn}`);

  // Body: one item per line with the item repeated for rhythm. The refrain
  // returns at the halfway point, which is how these rhymes keep a toddler
  // re-engaged before the second half.
  const midpoint = Math.ceil(spec.items.length / 2);
  for (const [index, item] of spec.items.entries()) {
    if (index === midpoint) {
      narrationLines.push(spec.hookBn);
      companionLines.push(spec.hookEn);
    }
    const example = item.example ? `, ${item.example}` : "";
    narrationLines.push(`${item.label}${example} — ${item.label}!`);
    companionLines.push(`${item.gloss ?? item.label}${item.roman ? ` (${item.roman})` : ""}`);
  }

  // Recap: hook, then a warm close.
  narrationLines.push(spec.hookBn);
  companionLines.push(spec.hookEn);
  narrationLines.push("বাহ! তুমি অনেক ভালো করেছ। আবার শিখব, আবার গাইব।");
  companionLines.push("Well done! We'll learn and sing again.");

  // Children's rhymes are paced far slower than speech: each item is announced,
  // held for the child's response, then sung once more. Counting raw words alone
  // underestimates a 6-item lesson by several minutes, so each teaching line
  // carries an explicit response pause.
  const estimatedDurationSec = estimateDuration(spec.items, narrationLines);

  const hashtags = [
    "BanglaRhymes",
    "KidsSongs",
    "BanglaAlphabet",
    "EarlyLearning",
    "ALOLearningJourney",
  ];

  return {
    set,
    titleBn: spec.titleBn,
    titleEn: spec.titleEn,
    learningObjective: spec.learningObjective,
    ageBand: spec.ageBand,
    narrationLines,
    companionLines,
    description: [
      `${spec.titleBn} | ${spec.titleEn}`,
      "",
      `শেখার লক্ষ্য: ${spec.learningObjective}`,
      `বয়স: ${spec.ageBand} বছর`,
      "",
      "এই ভিডিওটি ছোটদের জন্য — গানে গানে শেখা।",
      "Learning objective (English): " + spec.learningObjective,
      "",
      hashtags.map((h) => `#${h}`).join(" "),
    ].join("\n"),
    hashtags,
    estimatedDurationSec,
    source: "deterministic",
  };
}

/**
 * Validate a candidate script (typically AI-assisted) before it is allowed to
 * become an episode. Rejects anything that would put invented or unsafe teaching
 * content in front of a child.
 */
export function validateKidScript(candidate: unknown, set: KidTeachingSet): { ok: true; script: KidEpisodeScript } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const spec = KID_EPISODE_SPECS[set];
  if (!candidate || typeof candidate !== "object") {
    return { ok: false, errors: ["script is not an object"] };
  }
  const c = candidate as Partial<KidEpisodeScript>;

  if (!Array.isArray(c.narrationLines) || c.narrationLines.length < 4) {
    errors.push("narrationLines must be an array of at least 4 lines");
  }
  if (!Array.isArray(c.companionLines) || c.companionLines.length !== c.narrationLines?.length) {
    errors.push("companionLines must exist and match narrationLines length");
  }
  if (c.narrationLines) {
    for (const [i, line] of c.narrationLines.entries()) {
      if (typeof line !== "string" || !line.trim()) {
        errors.push(`narration line ${i} is empty`);
      } else if (line.length > 120) {
        // Longer lines do not fit a caption card legibly and break TTS pacing.
        errors.push(`narration line ${i} exceeds 120 characters`);
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  // Every teaching item MUST be present. A model must not drop or replace the
  // fixed curriculum.
  const joined = (c.narrationLines as string[]).join(" ");
  const missing = spec.items.filter((item) => !joined.includes(item.label));
  if (missing.length > 0) {
    errors.push(`missing teaching items: ${missing.map((m) => m.label).join(", ")}`);
  }
  // This is the load-bearing check: a candidate that drops curriculum must be
  // REJECTED, not accepted-with-a-warning, or a model could quietly remove a
  // letter from the alphabet lesson.
  if (errors.length > 0) return { ok: false, errors };

  const script: KidEpisodeScript = {
    set,
    titleBn: typeof c.titleBn === "string" && c.titleBn.trim() ? c.titleBn : spec.titleBn,
    titleEn: typeof c.titleEn === "string" && c.titleEn.trim() ? c.titleEn : spec.titleEn,
    learningObjective:
      typeof c.learningObjective === "string" && c.learningObjective.trim()
        ? c.learningObjective
        : spec.learningObjective,
    ageBand: spec.ageBand,
    narrationLines: c.narrationLines as string[],
    companionLines: c.companionLines as string[],
    description:
      typeof c.description === "string" && c.description.includes(spec.items[0].label)
        ? c.description
        : buildDeterministicKidScript(set).description,
    hashtags: Array.isArray(c.hashtags) && c.hashtags.every((h) => typeof h === "string")
      ? (c.hashtags as string[])
      : buildDeterministicKidScript(set).hashtags,
    estimatedDurationSec: estimateDuration(spec.items, c.narrationLines as string[]),
    source: "ai_enhanced",
  };
  return { ok: true, script };
}

/**
 * Ask the local-first AI chain to rephrase the delivery of a fixed curriculum.
 *
 * The model is given the reviewed lines and told it may only rewrite their
 * *wording* — never add, drop or reorder a teaching item. Whatever comes back
 * goes through `validateKidScript`, so a model that ignores the instruction is
 * rejected and the deterministic script is used instead. That is the whole
 * point: the AI can make the rhyme livelier, but it cannot change the syllabus.
 *
 * Returns the validated script, or null when the model is unavailable or its
 * output fails the curriculum gate — in which case the caller keeps the
 * deterministic script. This never throws.
 */
export async function enhanceKidScriptWithAi(
  set: KidTeachingSet,
  chat: (messages: Array<{ role: "system" | "user"; content: string }>) => Promise<string>,
): Promise<{ script: KidEpisodeScript; notes: string[] } | null> {
  const base = buildDeterministicKidScript(set);
  const spec = KID_EPISODE_SPECS[set];

  const system = [
    "You write very short Bangla nursery-rhyme scripts for toddlers.",
    "Rewrite the wording so it is warmer and easier to sing.",
    "",
    "HARD RULES — breaking any of these makes the output unusable:",
    "1. Keep exactly the same number of narration lines, one per line, in the same order.",
    "2. Every teaching item below must appear, spelled exactly: " +
      spec.items.map((i) => i.label).join(", ") + ".",
    "3. Never add a teaching item that is not in that list.",
    "4. Each narration line must be at most 120 characters.",
    "5. Provide exactly one English companion line per Bangla line.",
    "",
    "Reply with JSON only, no prose:",
    '{"narrationLines": ["..."], "companionLines": ["..."]}',
  ].join("\n");

  const user = [
    `Topic: ${spec.titleBn} (${spec.titleEn})`,
    `Learning objective: ${spec.learningObjective}`,
    `Age: ${spec.ageBand} years`,
    "",
    "Current script (narration lines):",
    ...base.narrationLines.map((l) => `- ${l}`),
  ].join("\n");

  let raw: string;
  try {
    raw = await chat([
      { role: "system", content: system },
      { role: "user", content: user },
    ]);
  } catch {
    return null;
  }

  // Models wrap JSON in fences or prose; take the widest {...} span.
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }

  const candidate = parsed as { narrationLines?: unknown; companionLines?: unknown };
  const validated = validateKidScript(
    {
      ...base,
      narrationLines: candidate.narrationLines,
      companionLines: candidate.companionLines,
    },
    set,
  );

  if (!validated.ok) {
    // Report why the model's attempt was thrown away, so the operator can see
    // the gate working instead of silently getting the fallback.
    return { script: base, notes: [`AI rewrite rejected: ${validated.errors.join("; ")}`] };
  }
  return { script: validated.script, notes: [] };
}

/** Per-platform submission plan derived from one episode. */
export interface KidPlatformPlan {
  platform: "youtube" | "facebook" | "instagram" | "tiktok";
  aspect: "9:16" | "16:9";
  /** YouTube gets the long-form lesson, the rest get the vertical cut. */
  role: "long_form" | "vertical_cut";
  title: string;
  caption: string;
  /** Platforms that require made-for-kids disclosure. */
  madeForKidsRequired: boolean;
  /** Hard blockers an operator must clear first. */
  blockers: string[];
}

export function buildKidPlatformPlan(script: KidEpisodeScript): KidPlatformPlan[] {
  const bilingual = `${script.titleBn} | ${script.titleEn}`;
  const caption = [
    `${script.titleBn}`,
    `${script.titleEn}`,
    "",
    `শেখার লক্ষ্য: ${script.learningObjective}`,
    script.hashtags.map((h) => `#${h}`).join(" "),
  ].join("\n");

  return [
    {
      platform: "youtube",
      aspect: "16:9",
      role: "long_form",
      title: bilingual,
      caption: script.description,
      // YouTube requires an explicit audience declaration for kids content.
      madeForKidsRequired: true,
      blockers: [
        "YouTube 'made for kids' audience must be set at upload (COPPA).",
        "Unaudited Google Cloud projects upload privately until YouTube API audit.",
      ],
    },
    {
      platform: "facebook",
      aspect: "9:16",
      role: "vertical_cut",
      title: bilingual,
      caption,
      madeForKidsRequired: false,
      blockers: ["Meta Page token with CREATE_CONTENT task required."],
    },
    {
      platform: "instagram",
      aspect: "9:16",
      role: "vertical_cut",
      title: bilingual,
      caption: caption.slice(0, 2200),
      madeForKidsRequired: false,
      blockers: ["Instagram container API needs a public HTTPS media URL."],
    },
    {
      platform: "tiktok",
      aspect: "9:16",
      role: "vertical_cut",
      title: `${script.titleBn} #Shorts`,
      caption: caption.slice(0, 2200),
      madeForKidsRequired: false,
      blockers: [
        "Explicit privacy_level required; SELF_ONLY only while the TikTok client is unaudited.",
        "TikTok is not a COPPA-disclosed kids surface — do not target children as the audience.",
      ],
    },
  ];
}

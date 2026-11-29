import { db } from "@/lib/db";
import { chainChat } from "@/lib/ai-chain";
import { SCRIPT_FORMATS } from "./ideas-research";
import { composeCoreAgentPrompt } from "@/lib/production/core-agent-bridge";

export interface ScriptSceneBlock {
  sceneNumber: number;
  title: string;
  presenter: string;
  cameraDirection: string;
  presenterPosition: string;
  dialogue: string;
  props: string[];
  backgroundNotes: string;
  audioNotes: string;
  lightingNotes: string;
  estimatedDurationSec: number;
}

export interface GeneratedScriptPayload {
  titleSuggestions: string[];
  openingHook: string;
  presenterDialogue: string;
  narration: string;
  scenes: ScriptSceneBlock[];
  childQuestions: string[];
  parentInstructions: string;
  learningOutcomes: string[];
  closingSection: string;
  cta: string;
  suggestedDurationSec: number;
}

function buildHumanReadableScriptFallback(params: {
  title: string;
  learningObjective: string;
  ageSuitability: string;
  format: string;
  language: string;
  presenterName: string;
}): GeneratedScriptPayload {
  const durationSec = SCRIPT_FORMATS.find((f) => f.id === params.format)?.defaultSec ?? 180;
  const isBn = params.language.startsWith("bn");
  const isShort = params.format === "short_15_30" || params.format === "clip_30_60";

  const hook = isBn
    ? `আজ আমরা ${params.title} নিয়ে শিশু ও বাবা-মায়ের জন্য একটি সহজ ও বাস্তব কার্যক্রম দেখাব।`
    : `Today we are sharing a practical, child-safe activity for ${params.title} you can try together at home.`;

  const sceneDur = isShort ? Math.max(8, Math.round(durationSec / 3)) : Math.max(20, Math.round(durationSec / 4));

  const scenes: ScriptSceneBlock[] = [
    {
      sceneNumber: 1,
      title: isBn ? "উষ্ণ সূচনা ও হুক" : "Warm Opening & Hook",
      presenter: params.presenterName || "Parent Host",
      cameraDirection: "Medium close-up at eye level, steady tripod",
      presenterPosition: "Seated on floor mat beside child or table",
      dialogue: hook,
      props: ["Everyday household learning objects", "Soft mat"],
      backgroundNotes: "Tidy bookshelf or plain warm wall — remove any personal photos, mail, or school items",
      audioNotes: "Clip-on lavalier mic; quiet room, fan off during take",
      lightingNotes: "Natural window light from 45 degrees side + soft fill",
      estimatedDurationSec: sceneDur,
    },
    {
      sceneNumber: 2,
      title: isBn ? "মূল কার্যক্রম প্রদর্শন" : "Hands-On Demonstration",
      presenter: params.presenterName || "Parent Host",
      cameraDirection: "Medium two-shot showing hands and objects clearly",
      presenterPosition: "Next to child, guiding patiently",
      dialogue: isBn
        ? `ধাপে ধাপে দেখুন কীভাবে ${params.ageSuitability} বয়সী শিশুর সাথে খেলতে খেলতে ${params.learningObjective || params.title} শেখানো যায়।`
        : `Watch step-by-step how to gently guide a ${params.ageSuitability} child through ${params.learningObjective || params.title}.`,
      props: ["Activity cards / safe wooden blocks / picture book"],
      backgroundNotes: "Neutral uncluttered tabletop",
      audioNotes: "Leave 1-second pause after child speaks for clean editing",
      lightingNotes: "Avoid harsh overhead shadows on tabletop",
      estimatedDurationSec: sceneDur,
    },
    {
      sceneNumber: 3,
      title: isBn ? "শিশুর জন্য প্রশ্ন ও অভিভাবকের নির্দেশনা" : "Child Prompt & Parent Guidance",
      presenter: params.presenterName || "Parent Host",
      cameraDirection: "Close-up on object + gentle reaction shot",
      presenterPosition: "Facing camera briefly, then back to activity",
      dialogue: isBn
        ? `শিশুকে জিজ্ঞাসা করুন: "এখন কোনটা বেছে নেবে?" উত্তর দিতে সময় দিন, তাড়াহুড়ো করবেন না।`
        : `Ask your child: "Which one would you like to try next?" Pause and give them time to answer.`,
      props: ["Same activity props"],
      backgroundNotes: "Consistent framing with Scene 2",
      audioNotes: "Monitor mic clipping if child speaks loudly",
      lightingNotes: "Keep warm exposure consistent",
      estimatedDurationSec: sceneDur,
    },
  ];

  if (!isShort) {
    scenes.push({
      sceneNumber: 4,
      title: isBn ? "সারসংক্ষেপ ও সমাপ্তি" : "Recap & Gentle Closing",
      presenter: params.presenterName || "Parent Host",
      cameraDirection: "Medium shot, relaxed smile",
      presenterPosition: "Seated comfortably",
      dialogue: isBn
        ? `প্রতিদিন মাত্র ১০ মিনিট একসাথে এভাবে অনুশীলন করলেই শিশুর আগ্রহ তৈরি হয়। আপনার সন্তানের কোন কার্যক্রমটি প্রিয়, কমেন্টে জানান।`
        : `Practicing together for just 10 minutes a day builds genuine curiosity. Let us know in the comments which part your child enjoyed most.`,
      props: [],
      backgroundNotes: "Same clean family room background",
      audioNotes: "Clean room tone 3 seconds at end",
      lightingNotes: "Consistent soft daylight",
      estimatedDurationSec: Math.max(15, durationSec - sceneDur * 3),
    });
  }

  return {
    titleSuggestions: [
      `${params.title} (${params.ageSuitability}) | Learning Journey`,
      isBn ? `সহজ উপায়ে ${params.title} — মা-বাবার গাইড` : `How to Practice ${params.title} at Home`,
      isBn ? `${params.ageSuitability} শিশুর জন্য ${params.title}` : `${params.title}: Step-by-Step Activity`,
    ],
    openingHook: hook,
    presenterDialogue: scenes.map((s) => `[Scene ${s.sceneNumber} - ${s.title}]\n${s.dialogue}`).join("\n\n"),
    narration: scenes.map((s) => s.dialogue).join(" "),
    scenes,
    childQuestions: isBn
      ? ["তুমি কোন রঙ বা আকারটি পছন্দ করলে?", "এখন আমরা পরের ধাপে কী করতে পারি?"]
      : ["Which one did you notice first?", "Can you show me how to do the next step?"],
    parentInstructions: isBn
      ? "সবসময় প্রাপ্তবয়স্কের উপস্থিতিতে নিরাপদ ও বয়সের উপযোগী উপকরণ ব্যবহার করুন।"
      : "Always supervise young children and keep small objects out of reach for under-3s.",
    learningOutcomes: [
      params.learningObjective || `Observe and practice ${params.title}`,
      "Positive parent-child turn-taking and curiosity",
    ],
    closingSection: scenes[scenes.length - 1].dialogue,
    cta: isBn
      ? "নতুন শিক্ষামূলক কার্যক্রমের জন্য আমাদের চ্যানেল ফলো করুন এবং আপনার প্রশ্ন কমেন্টে লিখুন।"
      : "Follow Learning Journey for more practical family learning activities and share your questions below.",
    suggestedDurationSec: durationSec,
  };
}

export async function generatePresenterScript(params: {
  projectId: string;
  title: string;
  learningObjective: string;
  ageSuitability: string;
  format: string;
  language: string;
  presenterName: string;
}) {
  const fallback = buildHumanReadableScriptFallback(params);

  const aiRes = await chainChat(
    [
      {
        role: "system",
        content: composeCoreAgentPrompt(
          ["content_writer", "video_director", "bn_brand_voice", "safety_guardian", "fact_check", "quality_critic"],
          "Write natural, spoken scripts for real parents and children on Learning Journey. Return valid JSON only with keys: " +
            "titleSuggestions (string[]), openingHook (string), presenterDialogue (string), narration (string), " +
            "scenes (array of {sceneNumber,title,presenter,cameraDirection,presenterPosition,dialogue,props,backgroundNotes,audioNotes,lightingNotes,estimatedDurationSec}), " +
            "childQuestions (string[]), parentInstructions (string), learningOutcomes (string[]), closingSection (string), cta (string), suggestedDurationSec (number). " +
            "Never invent fake experts, fake statistics, or unsafe advice. Keep Bengali natural, warm, non-shaming, and age-appropriate."
        ),
      },
      {
        role: "user",
        content: `Create a natural ${params.format} script in language "${params.language}" for "${params.title}". Age group: ${params.ageSuitability}. Objective: ${params.learningObjective}. Presenter: ${params.presenterName}.`,
      },
    ],
    { maxTokens: 1600, temperature: 0.4 },
    () => JSON.stringify(fallback)
  );

  let payload = fallback;
  let aiGenerated = false;
  if (!aiRes.fallback) {
    try {
      const m = aiRes.text.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(m ? m[0] : aiRes.text) as Partial<GeneratedScriptPayload>;
      if (parsed.openingHook && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        payload = {
          ...fallback,
          ...parsed,
          scenes: parsed.scenes.map((s, idx) => ({
            sceneNumber: Number(s.sceneNumber) || idx + 1,
            title: String(s.title || `Scene ${idx + 1}`),
            presenter: String(s.presenter || params.presenterName || "Parent Host"),
            cameraDirection: String(s.cameraDirection || "Medium shot"),
            presenterPosition: String(s.presenterPosition || "Seated"),
            dialogue: String(s.dialogue || ""),
            props: Array.isArray(s.props) ? s.props.map(String) : [],
            backgroundNotes: String(s.backgroundNotes || "Clean family room"),
            audioNotes: String(s.audioNotes || "Lavalier mic"),
            lightingNotes: String(s.lightingNotes || "Natural soft light"),
            estimatedDurationSec: Math.max(5, Number(s.estimatedDurationSec) || 20),
          })),
        };
        aiGenerated = true;
      }
    } catch {
      payload = fallback;
    }
  }

  return {
    payload,
    aiGenerated,
    provider: aiRes.fallback ? "human-template-fallback" : `${aiRes.provider}:${aiRes.model}`,
  };
}

export async function saveScriptWithVersion(params: {
  scriptId?: string;
  projectId: string;
  format: string;
  language: string;
  payload: GeneratedScriptPayload;
  aiGenerated: boolean;
  provider: string;
  changeSummary: string;
  createdBy?: string;
}) {
  if (params.scriptId) {
    const existing = await db.productionScript.findUnique({ where: { id: params.scriptId } });
    if (!existing) throw new Error("Script not found");
    const nextVersion = existing.currentVersion + 1;
    const updated = await db.$transaction(async (tx) => {
      const s = await tx.productionScript.update({
        where: { id: existing.id },
        data: {
          format: params.format,
          language: params.language,
          titleSuggestionsJson: JSON.stringify(params.payload.titleSuggestions),
          openingHook: params.payload.openingHook,
          presenterDialogue: params.payload.presenterDialogue,
          narration: params.payload.narration,
          scenesScriptJson: JSON.stringify(params.payload.scenes),
          childQuestionsJson: JSON.stringify(params.payload.childQuestions),
          parentInstructions: params.payload.parentInstructions,
          learningOutcomesJson: JSON.stringify(params.payload.learningOutcomes),
          closingSection: params.payload.closingSection,
          cta: params.payload.cta,
          suggestedDurationSec: params.payload.suggestedDurationSec,
          currentVersion: nextVersion,
          status: "draft",
        },
      });
      await tx.scriptVersion.create({
        data: {
          scriptId: existing.id,
          versionNumber: nextVersion,
          bodyJson: JSON.stringify(params.payload),
          changeSummary: params.changeSummary,
          createdBy: params.createdBy || "admin",
        },
      });
      return s;
    });
    return updated;
  }

  return db.$transaction(async (tx) => {
    const created = await tx.productionScript.create({
      data: {
        projectId: params.projectId,
        format: params.format,
        language: params.language,
        titleSuggestionsJson: JSON.stringify(params.payload.titleSuggestions),
        openingHook: params.payload.openingHook,
        presenterDialogue: params.payload.presenterDialogue,
        narration: params.payload.narration,
        scenesScriptJson: JSON.stringify(params.payload.scenes),
        childQuestionsJson: JSON.stringify(params.payload.childQuestions),
        parentInstructions: params.payload.parentInstructions,
        learningOutcomesJson: JSON.stringify(params.payload.learningOutcomes),
        closingSection: params.payload.closingSection,
        cta: params.payload.cta,
        suggestedDurationSec: params.payload.suggestedDurationSec,
        aiGenerated: params.aiGenerated,
        provider: params.provider,
        status: "draft",
        currentVersion: 1,
      },
    });
    await tx.scriptVersion.create({
      data: {
        scriptId: created.id,
        versionNumber: 1,
        bodyJson: JSON.stringify(params.payload),
        changeSummary: params.changeSummary,
        createdBy: params.createdBy || "admin",
      },
    });
    return created;
  });
}

export async function createStoryboardFromScript(params: {
  projectId: string;
  scriptId?: string;
  title: string;
  scenes: ScriptSceneBlock[];
  shootingDate?: Date | null;
  locationNotes?: string;
  equipmentNotes?: string;
}) {
  return db.productionStoryboard.create({
    data: {
      projectId: params.projectId,
      scriptId: params.scriptId ?? null,
      title: params.title,
      shootingDate: params.shootingDate ?? null,
      locationNotes: params.locationNotes ?? "Home family studio — quiet room, natural daylight",
      equipmentNotes: params.equipmentNotes ?? "Tripod, primary camera/phone, wireless lavalier mics, safety props",
      status: "planned",
      scenes: {
        create: params.scenes.map((s, idx) => ({
          sceneNumber: s.sceneNumber || idx + 1,
          title: s.title.slice(0, 180),
          cameraDirection: s.cameraDirection,
          presenterPosition: s.presenterPosition,
          presenterName: s.presenter,
          dialogue: s.dialogue,
          propsJson: JSON.stringify(s.props ?? []),
          backgroundNotes: s.backgroundNotes,
          audioNotes: s.audioNotes,
          lightingNotes: s.lightingNotes,
          estimatedDurationSec: Math.max(5, s.estimatedDurationSec || 15),
          shotChecked: false,
          recordingStatus: "pending",
          retakeCount: 0,
        })),
      },
    },
    include: { scenes: { orderBy: { sceneNumber: "asc" } } },
  });
}

export function renderPrintableShootingPlanHtml(storyboard: {
  title: string;
  shootingDate?: Date | null;
  locationNotes?: string | null;
  equipmentNotes?: string | null;
  scenes: Array<{
    sceneNumber: number;
    title: string;
    presenterName?: string | null;
    cameraDirection?: string | null;
    presenterPosition?: string | null;
    dialogue?: string | null;
    propsJson?: string | null;
    backgroundNotes?: string | null;
    audioNotes?: string | null;
    lightingNotes?: string | null;
    estimatedDurationSec: number;
    recordingStatus: string;
    retakeCount: number;
  }>;
}): string {
  const esc = (s: string | null | undefined) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const rows = storyboard.scenes
    .map((sc) => {
      let props = "";
      try {
        const arr = JSON.parse(sc.propsJson || "[]");
        props = Array.isArray(arr) ? arr.join(", ") : "";
      } catch {
        props = sc.propsJson || "";
      }
      return `<tr>
        <td>#${sc.sceneNumber} (${sc.estimatedDurationSec}s)<br/><small>${esc(sc.recordingStatus)} · retakes: ${sc.retakeCount}</small></td>
        <td><strong>${esc(sc.title)}</strong><br/><small>Presenter: ${esc(sc.presenterName)}</small></td>
        <td>${esc(sc.cameraDirection)}<br/><small>Pos: ${esc(sc.presenterPosition)}</small></td>
        <td>${esc(sc.dialogue)}</td>
        <td>Props: ${esc(props)}<br/>Bg: ${esc(sc.backgroundNotes)}<br/>Audio: ${esc(sc.audioNotes)}<br/>Light: ${esc(sc.lightingNotes)}</td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Shooting Plan - ${esc(storyboard.title)}</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ccc;padding:8px;vertical-align:top;text-align:left;font-size:13px}th{background:#f5f5f5}@media print{button{display:none}}</style>
</head>
<body>
<button onclick="window.print()">Print Shooting Plan</button>
<h1>Learning Journey — Shooting Plan</h1>
<p><strong>Project:</strong> ${esc(storyboard.title)} | <strong>Shoot Date:</strong> ${storyboard.shootingDate ? storyboard.shootingDate.toISOString().slice(0, 10) : "TBD"}</p>
<p><strong>Location:</strong> ${esc(storyboard.locationNotes)} | <strong>Equipment:</strong> ${esc(storyboard.equipmentNotes)}</p>
<table>
<thead><tr><th>Scene</th><th>Title & Presenter</th><th>Camera & Framing</th><th>Dialogue</th><th>Props / BG / Audio / Lighting</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</body></html>`;
}

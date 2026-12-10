// supabase/functions/_shared/gemini.ts
// Multi-Provider AI Gateway พร้อม Auto-Fallback อัตโนมัติ
// รองรับ: Google Gemini, Groq, OpenRouter, Typhoon (สลับอัตโนมัติเมื่อตัวก่อนหน้าล่ม/ติดโควตา)

export type ChatPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export type ChatContent = {
  role: "user" | "model";
  parts: ChatPart[];
};

export type AiTask = "fast_json" | "tutor" | "vision";

export type AiCallOpts = {
  apiKey?: string; // เก็บไว้เผื่อ caller เดิมส่งมา (ถ้าไม่ส่งจะอ่านจาก env เอง)
  models?: string[]; // เก็บไว้เผื่อ caller เดิมส่งมาสำหรับ Gemini
  contents: ChatContent[];
  systemInstruction?: string;
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  task?: AiTask;
  disableThinking?: boolean;
  thinkingLevel?: string;
  timeoutMs?: number;
  onTry?: (label: string) => void;
};

type ProviderName = "gemini" | "groq" | "openrouter" | "typhoon";

type AttemptResult = {
  ok: boolean;
  status: number;
  text?: string;
  usage?: { promptTokenCount: number; totalTokenCount: number };
  error?: string;
};

const DEFAULT_GEMINI_MODELS = "gemini-2.5-flash-lite,gemini-2.5-flash";
const DEFAULT_GROQ_MODELS = "llama-3.3-70b-versatile,llama-3.1-8b-instant";
const DEFAULT_OPENROUTER_MODELS =
  "google/gemini-2.5-flash,meta-llama/llama-3.3-70b-instruct:free,openrouter/free";
const DEFAULT_TYPHOON_MODELS = "typhoon-v2.1-12b-instruct";
const TASK_PROVIDER_ORDER: Record<AiTask, ProviderName[]> = {
  fast_json: ["groq", "gemini", "openrouter", "typhoon"],
  tutor: ["gemini", "groq", "typhoon", "openrouter"],
  vision: ["gemini"],
};

const OPENAI_ENDPOINTS: Record<Exclude<ProviderName, "gemini">, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  typhoon: "https://api.opentyphoon.ai/v1/chat/completions",
};

function splitEnvList(raw: string | undefined, fallback: string): string[] {
  return (raw && raw.trim() ? raw : fallback)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

export function getModels(): string[] {
  return splitEnvList(Deno.env.get("GEMINI_MODELS"), DEFAULT_GEMINI_MODELS);
}

export function hasAnyAiProvider(): boolean {
  return !!(
    Deno.env.get("GEMINI_API_KEY") ||
    Deno.env.get("GROQ_API_KEY") ||
    Deno.env.get("OPENROUTER_API_KEY") ||
    Deno.env.get("TYPHOON_API_KEY")
  );
}

// ดึงข้อความคำตอบจากผลลัพธ์ (ข้าม thought parts ของโมเดลที่รองรับ thinking)
export function extractGeminiText(data: any): string {
  return (data?.candidates?.[0]?.content?.parts ?? [])
    .filter((p: any) => !p.thought)
    .map((p: any) => p.text ?? "")
    .join("");
}

// ล้าง ```json ... ``` ที่โมเดลบางตัวอาจครอบมาให้แม้สั่ง JSON แล้ว
export function parseAiJson(rawText: string): any {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

async function safeJson(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------- 1. Google Gemini ----------
function buildGeminiThinkingConfig(model: string, o: AiCallOpts): Record<string, unknown> | undefined {
  // Gemini 2.5 รองรับ thinkingBudget (ตั้งเป็น 0 เพื่อปิดการคิดนานและเร่งความเร็ว 3-5 เท่า)
  if (/^gemini-2\.5/i.test(model)) {
    if (o.disableThinking) return { thinkingBudget: 0 };
    return undefined;
  }
  // Gemini 3 รองรับ thinkingLevel
  if (/^gemini-3/i.test(model) && o.thinkingLevel) {
    return { thinkingLevel: o.thinkingLevel };
  }
  return undefined;
}

async function requestGeminiRaw(
  apiKey: string,
  model: string,
  o: AiCallOpts,
  withThinking: boolean,
) {
  const thinkingConfig = withThinking ? buildGeminiThinkingConfig(model, o) : undefined;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      signal: AbortSignal.timeout(o.timeoutMs ?? 14000),
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: o.contents,
        ...(o.systemInstruction
          ? { systemInstruction: { parts: [{ text: o.systemInstruction }] } }
          : {}),
        generationConfig: {
          temperature: o.temperature ?? 0.4,
          ...(o.maxOutputTokens ? { maxOutputTokens: o.maxOutputTokens } : {}),
          ...(o.json ? { responseMimeType: "application/json" } : {}),
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      }),
    },
  );
  const data = await safeJson(res);
  return { res, data, sentThinking: !!thinkingConfig };
}

async function tryGemini(apiKey: string, model: string, o: AiCallOpts): Promise<AttemptResult> {
  try {
    let { res, data, sentThinking } = await requestGeminiRaw(apiKey, model, o, true);

    // รุ่นนี้ไม่รองรับ thinkingConfig ที่ส่งไป → ลองรุ่นเดิมซ้ำโดยไม่ใส่
    if (res.status === 400 && sentThinking) {
      console.error(`[AI] gemini/${model} rejected thinkingConfig:`, data?.error?.message);
      ({ res, data } = await requestGeminiRaw(apiKey, model, o, false));
    }

    // 503 โหลดสูงชั่วคราว → ลองซ้ำ 1 ครั้งสั้นๆ
    if (res.status === 503) {
      await sleep(500);
      ({ res, data } = await requestGeminiRaw(apiKey, model, o, false));
    }

    if (res.ok) {
      const text = extractGeminiText(data).trim();
      if (!text) {
        return { ok: false, status: 502, error: "empty response from gemini" };
      }
      const prompt = Number(data?.usageMetadata?.promptTokenCount) || 0;
      const total = Number(data?.usageMetadata?.totalTokenCount) || prompt;
      return {
        ok: true,
        status: res.status,
        text,
        usage: { promptTokenCount: prompt, totalTokenCount: total },
      };
    }

    const msg = data?.error?.message ?? data?.raw ?? `HTTP ${res.status}`;
    return { ok: false, status: res.status, error: msg };
  } catch (e) {
    return { ok: false, status: 0, error: String(e) };
  }
}

function hasInlineData(contents: ChatContent[]): boolean {
  return contents.some((c) =>
    (c.parts ?? []).some((p) => "inlineData" in p && !!p.inlineData?.data)
  );
}

// ---------- 2. OpenAI-Compatible (Groq / OpenRouter / Typhoon) ----------
function toOpenAiMessages(o: AiCallOpts) {
  const msgs: { role: "system" | "user" | "assistant"; content: string }[] = [];
  if (o.systemInstruction) {
    msgs.push({ role: "system", content: o.systemInstruction });
  }
  for (const c of o.contents) {
    const text = (c.parts ?? [])
      .map((p) => ("text" in p ? p.text : ""))
      .filter(Boolean)
      .join("\n")
      .trim();
    if (!text) continue;
    msgs.push({
      role: c.role === "model" ? "assistant" : "user",
      content: text,
    });
  }
  return msgs;
}

async function requestOpenAiRaw(
  provider: Exclude<ProviderName, "gemini">,
  apiKey: string,
  model: string,
  o: AiCallOpts,
  withJsonFormat: boolean,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = Deno.env.get("APP_URL") ?? "https://smart-classroom.local";
    headers["X-Title"] = "Smart Classroom AI";
  }

  const res = await fetch(OPENAI_ENDPOINTS[provider], {
    method: "POST",
    signal: AbortSignal.timeout(o.timeoutMs ?? 14000),
    headers,
    body: JSON.stringify({
      model,
      messages: toOpenAiMessages(o),
      temperature: o.temperature ?? 0.4,
      ...(o.maxOutputTokens ? { max_tokens: o.maxOutputTokens } : {}),
      ...(withJsonFormat && o.json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  const data = await safeJson(res);
  return { res, data };
}

async function tryOpenAiCompatible(
  provider: Exclude<ProviderName, "gemini">,
  apiKey: string,
  model: string,
  o: AiCallOpts,
): Promise<AttemptResult> {
  try {
    let { res, data } = await requestOpenAiRaw(provider, apiKey, model, o, true);

    // บางโมเดลฟรีไม่รองรับ response_format: json_object → ลองซ้ำโดยพึ่ง systemInstruction แทน
    if (res.status === 400 && o.json) {
      console.error(`[AI] ${provider}/${model} rejected json_object:`, data?.error?.message);
      ({ res, data } = await requestOpenAiRaw(provider, apiKey, model, o, false));
    }

    if (res.status === 503) {
      await sleep(600);
      ({ res, data } = await requestOpenAiRaw(provider, apiKey, model, o, false));
    }

    if (res.ok) {
      const text = String(data?.choices?.[0]?.message?.content ?? "").trim();
      if (!text) {
        return { ok: false, status: 502, error: `empty response from ${provider}` };
      }
      const prompt = Number(data?.usage?.prompt_tokens) || 0;
      const completion = Number(data?.usage?.completion_tokens) || 0;
      const total = Number(data?.usage?.total_tokens) || prompt + completion;
      return {
        ok: true,
        status: res.status,
        text,
        usage: { promptTokenCount: prompt, totalTokenCount: total },
      };
    }

    const msg = data?.error?.message ?? data?.raw ?? `HTTP ${res.status}`;
    return { ok: false, status: res.status, error: msg };
  } catch (e) {
    return { ok: false, status: 0, error: String(e) };
  }
}

// ---------- 3. สร้างลำดับ Provider + Model สำหรับ Fallback อัตโนมัติ ----------
type Target = {
  provider: ProviderName;
  apiKey: string;
  model: string;
  label: string;
};

function buildFallbackTargets(o: AiCallOpts): Target[] {
  const customOrder = Deno.env.get("AI_PROVIDER_ORDER")?.trim();
  const multimodal = hasInlineData(o.contents);
  const defaultOrder = multimodal
    ? TASK_PROVIDER_ORDER.vision
    : o.task
      ? TASK_PROVIDER_ORDER[o.task]
      : ["gemini", "groq", "openrouter", "typhoon"] as ProviderName[];
  const order = (
    customOrder
      ? customOrder.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean)
      : defaultOrder
  ) as ProviderName[];

  const targets: Target[] = [];

  for (const provider of order) {
    // ไฟล์แนบแบบ inlineData (เช่น PDF) รองรับผ่าน Google Gemini โดยตรง
    if (multimodal && provider !== "gemini") continue;

    if (provider === "gemini") {
      const key = o.apiKey || Deno.env.get("GEMINI_API_KEY");
      if (!key) continue;
      const models = o.models?.length ? o.models : getModels();
      for (const m of models) {
        targets.push({ provider: "gemini", apiKey: key, model: m, label: m });
      }
    } else if (provider === "groq") {
      const key = Deno.env.get("GROQ_API_KEY");
      if (!key) continue;
      for (const m of splitEnvList(Deno.env.get("GROQ_MODELS"), DEFAULT_GROQ_MODELS)) {
        targets.push({ provider: "groq", apiKey: key, model: m, label: `groq/${m}` });
      }
    } else if (provider === "openrouter") {
      const key = Deno.env.get("OPENROUTER_API_KEY");
      if (!key) continue;
      for (const m of splitEnvList(Deno.env.get("OPENROUTER_MODELS"), DEFAULT_OPENROUTER_MODELS)) {
        targets.push({ provider: "openrouter", apiKey: key, model: m, label: `openrouter/${m}` });
      }
    } else if (provider === "typhoon") {
      const key = Deno.env.get("TYPHOON_API_KEY");
      if (!key) continue;
      for (const m of splitEnvList(Deno.env.get("TYPHOON_MODELS"), DEFAULT_TYPHOON_MODELS)) {
        targets.push({ provider: "typhoon", apiKey: key, model: m, label: `typhoon/${m}` });
      }
    }
  }

  return targets;
}

// เรียก AI โดยไล่ตามลำดับ Provider/Model อัตโนมัติ (ถ้าตัวแรกมีปัญหาจะสลับไปตัวถัดไปทันที)
export async function callAi(o: AiCallOpts) {
  const targets = buildFallbackTargets(o);
  if (targets.length === 0) {
    return { error: "ไม่พบ API key ของผู้ให้บริการ AI ในระบบ", status: 500 };
  }

  let lastError = "AI error";
  let lastStatus = 502;
  let sawRateLimit = false;

  for (const t of targets) {
    o.onTry?.(t.label);

    const attempt = t.provider === "gemini"
      ? await tryGemini(t.apiKey, t.model, o)
      : await tryOpenAiCompatible(t.provider, t.apiKey, t.model, o);

    if (attempt.ok && attempt.text) {
      // ถ้าระบุ json: true ให้ตรวจว่า parse ได้จริงก่อนยอมรับ ไม่งั้น fallback ไปตัวถัดไป
      if (o.json) {
        try {
          parseAiJson(attempt.text);
        } catch {
          console.error(`[AI] ${t.label} returned invalid JSON, trying next fallback`);
          lastError = "invalid json from model";
          lastStatus = 502;
          continue;
        }
      }

      const usage = attempt.usage ?? { promptTokenCount: 0, totalTokenCount: 0 };
      return {
        text: attempt.text,
        model: t.label,
        provider: t.provider,
        usage,
        // คงโครงสร้าง data แบบเดิมเพื่อให้โค้ดเก่าอ่านต่อได้ไม่พัง
        data: {
          candidates: [{ content: { parts: [{ text: attempt.text }] } }],
          usageMetadata: usage,
        },
      };
    }

    if (attempt.status === 429) sawRateLimit = true;
    lastError = attempt.error ?? lastError;
    lastStatus = attempt.status || 502;
    console.error(`[AI] ${t.label} failed (status=${attempt.status}): ${lastError}`);
  }

  return {
    error: lastError,
    status: sawRateLimit ? 429 : lastStatus,
    rateLimited: sawRateLimit,
  };
}

// Alias เดิมเพื่อความเข้ากันได้กับไฟล์ที่ import callGemini
export const callGemini = callAi;

import { createClient } from "npm:@supabase/supabase-js@2";

// ==================================================
// CONFIGURATION
// ==================================================

const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GROQ_MODEL = "openai/gpt-oss-20b";

const TOTAL_TIME_LIMIT = 110_000;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "content-type, x-ddc-secret, apikey, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ==================================================
// INDIA DATE
// ==================================================

function getIndiaDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((p) => [p.type, p.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

// ==================================================
// PARSE AI RESPONSE
// ==================================================

function parseJSON(text: string): any {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/\s*```$/, "");

  return JSON.parse(cleaned);
}

// ==================================================
// CONTENT FRESHNESS / DUPLICATE DETECTION
// ==================================================

function getHistoryStartDate(today: string): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 90);
  return date.toISOString().slice(0, 10);
}

function normalizeContent(value: string): string {
  return value.toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function contentSimilarity(a: string, b: string): number {
  const left = new Set(normalizeContent(a).split(" ").filter((w) => w.length > 2));
  const right = new Set(normalizeContent(b).split(" ").filter((w) => w.length > 2));
  if (!left.size || !right.size) return 0;

  let intersection = 0;
  for (const word of left) if (right.has(word)) intersection++;
  return intersection / (left.size + right.size - intersection);
}

function isDuplicateContent(candidate: string, previous: string[]): boolean {
  const normalized = normalizeContent(candidate);
  if (!normalized) return false;

  return previous.some((oldText) => {
    const oldNormalized = normalizeContent(oldText);
    return !!oldNormalized && (
      normalized === oldNormalized ||
      contentSimilarity(candidate, oldText) >= 0.78
    );
  });
}

async function generateFresh(
  prompt: string,
  history: string[],
  extractTexts: (data: any) => string[],
  geminiKey: string | undefined,
  groqKey: string | undefined,
  deadline: number,
): Promise<{ data: any; provider: string }> {
  // Full 90-day history is checked locally. A compact recent sample is
  // supplied to the AI so it can actively avoid previously used material.
  const historyBlock = history.slice(0, 120).length
    ? history.slice(0, 120).map((item, i) => `${i + 1}. ${item}`).join("\n")
    : "No previous content is available in the 90-day history.";

  const freshnessPrompt = `${prompt}

CONTENT FRESHNESS — VERY IMPORTANT:
These are items already used during the previous 90 days.
Do NOT repeat them, paraphrase them, reuse the same fact, ask the same
question with different wording, or reuse the same puzzle logic.
Choose genuinely different subjects, facts, examples, and reasoning patterns.
Previously used content:
${historyBlock}`;

  let lastError = "Generated content was too similar to previous content.";

  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = await generate(
      attempt === 1
        ? freshnessPrompt
        : `${freshnessPrompt}

Your previous attempt contained repeated or overly similar content.
Regenerate the complete requested JSON with entirely different items.
This is freshness retry ${attempt} of 3.`,
      geminiKey,
      groqKey,
      deadline,
    );

    const generatedTexts = extractTexts(result.data);
    const seenInThisBatch: string[] = [];
    const duplicates: string[] = [];

    for (const text of generatedTexts) {
      if (
        isDuplicateContent(text, history) ||
        isDuplicateContent(text, seenInThisBatch)
      ) duplicates.push(text);
      seenInThisBatch.push(text);
    }

    if (!duplicates.length) return result;

    lastError = `${duplicates.length} item(s) repeated or closely matched the previous 90 days or this batch.`;
    console.warn(`Freshness check failed on attempt ${attempt}:`, lastError);
  }

  throw new Error(`Could not generate sufficiently fresh content after 3 attempts. ${lastError}`);
}

// ==================================================
// GEMINI PROVIDER
// ==================================================

async function generateWithGemini(
  key: string,
  prompt: string,
  timeout: number,
): Promise<any> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 2048,
          temperature: 0.7,
        },
      }),
      signal: AbortSignal.timeout(timeout),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Gemini ${response.status}: ${await response.text()}`,
    );
  }

  const result = await response.json();

  const text =
    result.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    throw new Error("Gemini returned empty content.");
  }

  return parseJSON(text);
}

// ==================================================
// GROQ BACKUP PROVIDER
// ==================================================

async function generateWithGroq(
  key: string,
  prompt: string,
  timeout: number,
): Promise<any> {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You are the Daily Dose of Curiosity content generator. Return one complete, valid JSON object only. Follow the requested JSON structure exactly. Do not include Markdown, code fences, comments, or text outside the JSON object.",
          },
          {
            role: "user",
            content: `${prompt}\n\nIMPORTANT: Return a complete JSON object. Do not leave any fields empty. Do not truncate the response.`,
          },
        ],
        response_format: {
          type: "json_object",
        },
        reasoning_effort: "low",
        max_completion_tokens: 4096,
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(timeout),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Groq ${response.status}: ${await response.text()}`,
    );
  }

  const result = await response.json();

  const text =
    result.choices?.[0]?.message?.content;

  if (!text || typeof text !== "string") {
    throw new Error("Groq returned empty content.");
  }

  return parseJSON(text);
}
// ==================================================
// AUTOMATIC AI PROVIDER SWITCHING
// ==================================================

async function generate(
  prompt: string,
  geminiKey: string | undefined,
  groqKey: string | undefined,
  deadline: number,
): Promise<{ data: any; provider: string }> {
  let geminiError = "Gemini key unavailable.";

  const remaining = deadline - Date.now();

  if (remaining < 5_000) {
    throw new Error("Generation time limit reached.");
  }

  // Try Gemini first.
  if (geminiKey) {
    try {
      console.log("Trying Gemini...");

      const data = await generateWithGemini(
        geminiKey,
        prompt,
        Math.min(12_000, remaining - 2_000),
      );

      console.log("Gemini generation successful.");

      return {
        data,
        provider: "Gemini",
      };
    } catch (error) {
      geminiError =
        error instanceof Error
          ? error.message
          : String(error);

      console.warn(
        "Gemini unavailable. Switching to Groq:",
        geminiError,
      );
    }
  }

  // Automatically switch to Groq.
  if (groqKey) {
    const groqRemaining = deadline - Date.now();

    if (groqRemaining < 5_000) {
      throw new Error(
        `Gemini failed and insufficient time remains for Groq. ${geminiError}`,
      );
    }

    try {
      console.log("Trying Groq backup...");

      const data = await generateWithGroq(
        groqKey,
        prompt,
        Math.min(18_000, groqRemaining - 2_000),
      );

      console.log("Groq generation successful.");

      return {
        data,
        provider: "Groq",
      };
    } catch (error) {
      const groqError =
        error instanceof Error
          ? error.message
          : String(error);

      throw new Error(
        `Both AI providers failed. Gemini: ${geminiError}. Groq: ${groqError}`,
      );
    }
  }

  throw new Error(
    `Gemini failed and DDC_GROQ_API_KEY is missing. ${geminiError}`,
  );
}

// ==================================================
// MAIN EDGE FUNCTION
// ==================================================

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return Response.json(
      { error: "Only POST requests are allowed." },
      {
        status: 405,
        headers: corsHeaders,
      },
    );
  }

  try {
    // ----------------------------------------------
    // 1. AUTHENTICATION
    // ----------------------------------------------

    const generatorSecret = Deno.env.get(
      "DDC_GENERATOR_SECRET",
    );

    const providedSecret = req.headers.get("x-ddc-secret");

    if (!generatorSecret) {
      throw new Error(
        "DDC_GENERATOR_SECRET is missing.",
      );
    }

    if (
      !providedSecret ||
      providedSecret.trim() !== generatorSecret.trim()
    ) {
      return Response.json(
        { error: "Unauthorized request." },
        {
          status: 401,
          headers: corsHeaders,
        },
      );
    }

    // ----------------------------------------------
    // 2. ENVIRONMENT VARIABLES
    // ----------------------------------------------

    const geminiKey =
      Deno.env.get("GEMINI_API_KEY");

    const groqKey =
      Deno.env.get("DDC_GROQ_API_KEY");

    const supabaseUrl =
      Deno.env.get("SUPABASE_URL");

    let supabaseKey =
      Deno.env.get("DDC_SERVICE_ROLE_KEY") || "";

    const secretText =
      Deno.env.get("SUPABASE_SECRET_KEYS");

    if (!supabaseKey && secretText) {
      try {
        const secretKeys = JSON.parse(secretText);
        supabaseKey = secretKeys?.default || "";
      } catch {
        throw new Error(
          "SUPABASE_SECRET_KEYS contains invalid JSON.",
        );
      }
    }

    if (!geminiKey && !groqKey) {
      throw new Error(
        "Both Gemini and Groq API keys are missing.",
      );
    }

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        "Supabase URL or server key is missing.",
      );
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseKey,
    );

    const today = getIndiaDate();
    const deadline = Date.now() + TOTAL_TIME_LIMIT;

    // ----------------------------------------------
    // 3. CHECK EXISTING DAILY CONTENT
    // ----------------------------------------------

    const tables = [
      "quiz_questions",
      "daily_facts",
      "mysteries",
      "brain_challenges",
    ];

    const existing: Record<string, boolean> = {};

    for (const table of tables) {
      const { data, error } = await supabase
        .from(table)
        .select("id")
        .eq("content_date", today)
        .limit(1);

      if (error) {
        throw new Error(
          `Database check failed for ${table}: ${error.message}`,
        );
      }

      existing[table] =
        (data?.length ?? 0) > 0;
    }

    if (tables.every((table) => existing[table])) {
      return Response.json(
        {
          message: "Today's content already exists.",
          date: today,
        },
        { headers: corsHeaders },
      );
    }

    // ----------------------------------------------
    // 3B. LOAD PREVIOUS 90 DAYS OF CONTENT
    // ----------------------------------------------

    const historyStartDate = getHistoryStartDate(today);

    const [
      quizHistoryResult,
      factsHistoryResult,
      mysteryHistoryResult,
      brainHistoryResult,
    ] = await Promise.all([
      supabase.from("quiz_questions")
        .select("question, content_date")
        .gte("content_date", historyStartDate)
        .lt("content_date", today)
        .order("content_date", { ascending: false }),
      supabase.from("daily_facts")
        .select("title, content, content_date")
        .gte("content_date", historyStartDate)
        .lt("content_date", today)
        .order("content_date", { ascending: false }),
      supabase.from("mysteries")
        .select("title, description, content_date")
        .gte("content_date", historyStartDate)
        .lt("content_date", today)
        .order("content_date", { ascending: false }),
      supabase.from("brain_challenges")
        .select("question, puzzle, content_date")
        .gte("content_date", historyStartDate)
        .lt("content_date", today)
        .order("content_date", { ascending: false }),
    ]);

    const historyErrors = [
      quizHistoryResult.error,
      factsHistoryResult.error,
      mysteryHistoryResult.error,
      brainHistoryResult.error,
    ].filter(Boolean);

    if (historyErrors.length) {
      throw new Error(
        `Could not load 90-day content history: ${historyErrors.map((e: any) => e.message).join("; ")}`,
      );
    }

    const quizHistory = (quizHistoryResult.data ?? [])
      .map((item: any) => item.question)
      .filter((value: any) => typeof value === "string" && value.trim());

    const factsHistory = (factsHistoryResult.data ?? [])
      .map((item: any) => `${item.title}. ${item.content}`)
      .filter((value: any) => typeof value === "string" && value.trim());

    const mysteryHistory = (mysteryHistoryResult.data ?? [])
      .map((item: any) => `${item.title}. ${item.description}`)
      .filter((value: any) => typeof value === "string" && value.trim());

    const brainHistory = (brainHistoryResult.data ?? [])
      .map((item: any) => `${item.question}. ${item.puzzle}`)
      .filter((value: any) => typeof value === "string" && value.trim());

    // ----------------------------------------------
    // 4. PROMPTS
    // ----------------------------------------------

    const prompts = {
      quiz: `
Generate exactly 5 educational multiple-choice quiz questions.

Return JSON:
{
  "quiz": [
    {
      "question": "...",
      "options": ["A", "B", "C", "D"],
      "correct_answer": 0,
      "explanation": "..."
    }
  ]
}

Requirements:
- Simple English.
- Mixed difficulty.
- Exactly four distinct options.
- correct_answer is a zero-based index from 0 to 3.
- All answers must be factually correct.
`,

      facts: `
Generate exactly 5 interesting, established and scientifically accurate facts.

Return JSON:
{
  "facts": [
    {
      "title": "...",
      "content": "...",
      "category": "SCIENCE"
    }
  ]
}

Requirements:
- Simple English.
- Categories: SPACE, SCIENCE, ANIMALS,
  NATURE, TECHNOLOGY, HISTORY or GENERAL.
- Avoid uncertain claims.
`,

      mystery: `
Create exactly one interesting, short and solvable mystery.

Return JSON:
{
  "mystery": {
    "title": "...",
    "description": "...",
    "options": ["A", "B", "C", "D"],
    "correct_answer": 0,
    "explanation": "..."
  }
}

Requirements:
- Four distinct options.
- One unambiguous correct answer.
- correct_answer is a zero-based index from 0 to 3.
`,

      brain: `
Generate exactly 5 interesting brain challenge puzzles.

Return JSON:
{
  "brain": [
    {
      "question": "...",
      "puzzle": "...",
      "options": ["A", "B", "C", "D"],
      "answer": "Correct option text",
      "explanation": "..."
    }
  ]
}

Requirements:
- Simple English.
- One unambiguous answer per puzzle.
- At least two options.
- answer must exactly match one option.
`,
    };

    // ----------------------------------------------
    // 5. GENERATE MISSING CONTENT
    // ----------------------------------------------

    let quizData: any = null;
    let factData: any = null;
    let mysteryData: any = null;
    let brainData: any = null;

    const providers: Record<string, string> = {};

    if (!existing.quiz_questions) {
      const result = await generateFresh(
        prompts.quiz,
        quizHistory,
        (data) => Array.isArray(data.quiz)
          ? data.quiz.map((item: any) => item.question)
          : [],
        geminiKey,
        groqKey,
        deadline,
      );

      quizData = result.data;
      providers.quiz = result.provider;
    }

    if (!existing.daily_facts) {
      const result = await generateFresh(
        prompts.facts,
        factsHistory,
        (data) => Array.isArray(data.facts)
          ? data.facts.map((item: any) => `${item.title}. ${item.content}`)
          : [],
        geminiKey,
        groqKey,
        deadline,
      );

      factData = result.data;
      providers.facts = result.provider;
    }

    if (!existing.mysteries) {
      const result = await generateFresh(
        prompts.mystery,
        mysteryHistory,
        (data) => data.mystery
          ? [`${data.mystery.title}. ${data.mystery.description}`]
          : [],
        geminiKey,
        groqKey,
        deadline,
      );

      mysteryData = result.data;
      providers.mystery = result.provider;
    }

    if (!existing.brain_challenges) {
      const result = await generateFresh(
        prompts.brain,
        brainHistory,
        (data) => Array.isArray(data.brain)
          ? data.brain.map((item: any) => `${item.question}. ${item.puzzle}`)
          : [],
        geminiKey,
        groqKey,
        deadline,
      );

      brainData = result.data;
      providers.brain = result.provider;
    }

    // ----------------------------------------------
    // 6. SAVE QUIZ
    // ----------------------------------------------

    const results: Record<string, string> = {};

    if (quizData) {
      if (
        !Array.isArray(quizData.quiz) ||
        quizData.quiz.length !== 5 ||
        !quizData.quiz.every((item: any) =>
          typeof item.question === "string" &&
          Array.isArray(item.options) &&
          item.options.length === 4 &&
          Number.isInteger(item.correct_answer) &&
          item.correct_answer >= 0 &&
          item.correct_answer < 4 &&
          typeof item.explanation === "string"
        )
      ) {
        throw new Error("Quiz content failed validation.");
      }

      const { error } = await supabase
        .from("quiz_questions")
        .insert(
          quizData.quiz.map((item: any) => ({
            ...item,
            content_date: today,
          })),
        );

      if (error) {
        throw new Error(
          `Quiz save failed: ${error.message}`,
        );
      }

      results.quiz = "5 questions saved";
    }

    // ----------------------------------------------
    // 7. SAVE FACTS
    // ----------------------------------------------

    if (factData) {
      if (
        !Array.isArray(factData.facts) ||
        factData.facts.length !== 5 ||
        !factData.facts.every((item: any) =>
          typeof item.title === "string" &&
          typeof item.content === "string" &&
          typeof item.category === "string"
        )
      ) {
        throw new Error("Fact content failed validation.");
      }

      const { error } = await supabase
        .from("daily_facts")
        .insert(
          factData.facts.map((item: any) => ({
            ...item,
            content_date: today,
          })),
        );

      if (error) {
        throw new Error(
          `Facts save failed: ${error.message}`,
        );
      }

      results.facts = "5 facts saved";
    }

    // ----------------------------------------------
    // 8. SAVE MYSTERY
    // ----------------------------------------------

    if (mysteryData) {
      const item = mysteryData.mystery;

      if (
        !item ||
        typeof item.title !== "string" ||
        typeof item.description !== "string" ||
        !Array.isArray(item.options) ||
        item.options.length !== 4 ||
        !Number.isInteger(item.correct_answer) ||
        item.correct_answer < 0 ||
        item.correct_answer >= 4 ||
        typeof item.explanation !== "string"
      ) {
        throw new Error("Mystery content failed validation.");
      }

      const { error } = await supabase
        .from("mysteries")
        .insert({
          ...item,
          content_date: today,
        });

      if (error) {
        throw new Error(
          `Mystery save failed: ${error.message}`,
        );
      }

      results.mystery = "1 mystery saved";
    }

    // ----------------------------------------------
    // 9. SAVE BRAIN CHALLENGES
    // ----------------------------------------------

    if (brainData) {
      if (
        !Array.isArray(brainData.brain) ||
        brainData.brain.length !== 5 ||
        !brainData.brain.every((item: any) =>
          typeof item.question === "string" &&
          typeof item.puzzle === "string" &&
          Array.isArray(item.options) &&
          item.options.length >= 2 &&
          typeof item.answer === "string" &&
          item.options.includes(item.answer) &&
          typeof item.explanation === "string"
        )
      ) {
        throw new Error(
          "Brain Challenge content failed validation.",
        );
      }

      const { error } = await supabase
        .from("brain_challenges")
        .insert(
          brainData.brain.map((item: any) => ({
            ...item,
            content_date: today,
          })),
        );

      if (error) {
        throw new Error(
          `Brain Challenge save failed: ${error.message}`,
        );
      }

      results.brain = "5 puzzles saved";
    }

    // ----------------------------------------------
    // 10. SUCCESS
    // ----------------------------------------------

    return Response.json(
      {
        message: "Daily content generated successfully!",
        date: today,
        results,
        providers,
        freshness: {
          historyDaysChecked: 90,
          previousItemsChecked: {
            quiz: quizHistory.length,
            facts: factsHistory.length,
            mystery: mysteryHistory.length,
            brain: brainHistory.length,
          },
          duplicateRetries: "Up to 3 attempts per content category",
        },
      },
      { headers: corsHeaders },
    );

  } catch (error) {
    console.error(
      "DDC content agent error:",
      error,
    );

    return Response.json(
      {
        error: error instanceof Error
          ? error.message
          : String(error),
      },
      {
        status: 500,
        headers: corsHeaders,
      },
    );
  }
});
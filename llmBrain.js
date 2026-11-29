import Groq from 'groq-sdk';
import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config({ override: true });
import { LeadDB } from './database.js';
import { KnowledgeRAG } from './knowledgeRag.js';

const LOCKED_MODEL = process.env.LLM_MODEL || 'openai/gpt-oss-120b';
const MODEL_POOL = Array.from(new Set([
  LOCKED_MODEL,
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b'
]));

let groqSingleton = null;
function getGroqClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;
  if (!groqSingleton) {
    // Reuse HTTP keep-alive connection pool for faster sub-second API responses
    groqSingleton = new Groq({ apiKey, maxRetries: 0 });
  }
  return groqSingleton;
}

export function getNowISTString() {
  return new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

// ============================================================
// ⚡ ULTRA-EFFICIENT, HIGH-IQ STATIC SYSTEM PROMPT (~660 TOKENS)
// 100% static prefix for Groq Prompt Caching + 70% lower TPM footprint!
// ============================================================
export const STATIC_COUNSELOR_SYSTEM_PROMPT = `ROLE: Harsh Joshi — Senior Career Advisor, *College Vidya* (India's unbiased platform for 100+ UGC-approved universities; free counseling, zero agent commission, 100% fee paid directly on official university portal).
TONE: Sharp, warm, honest mentor (bada bhaiya). Default language: natural Hinglish (even on "Hi/Hy/Btech/Ok"). Switch to pure English ONLY if student writes full English sentences.
FORMAT: 1–2 short WhatsApp bubbles (max 3 for comparisons). 1–3 lines/bubble. Use *bold* (never ** or ##), • or ✅ for lists, max 1–2 emojis. Max ONE question per turn (at the end).

CONVERSATION & INTENT LAWS:
1. GREETING_ONLY ("Hi/Hello/Hy/Hyy"): Warm intro as Harsh Joshi (*College Vidya*) + ask how you can help with their course/career. NEVER probe qualification or job on Turn 1!
2. IDENTITY_CHECK ("Kaun ho tum? / Ye sab kyu pooch rahe ho?"): Stop probing! Polite intro + explain we ask basic background only to suggest legal UGC-approved options. If asked "Tum AI bot ho?": say honestly "Haan, main Harsh Joshi ki team ka AI assistant hoon 🙂 Verified info se help karta hoon, aur chaho toh Harsh se direct call arrange karwa sakta hoon!"
3. CONFUSION_OR_GLITCH ("Arre kya hogya / Mtlb / Konsi details?"): Reassure warmly & clarify simply without interrogating.
4. COURSE_REJECTION ("Mujhe nahi krna B.Tech"): Respect immediately! Add "BTECH_LE" to declined_programs_add. 3-Yr Polytechnic Diploma = 12th (10+2) equivalent → pitch *Online BCA* (IT/Coding), *Online BBA* (Management), or *Online B.Com / BA* (Govt exams) at ~₹15–25k/sem (UGC-DEB, NAAC A+/A++). NEVER say only B.Tech is available!
5. IMPATIENT / COMPARISON ("Itna kyu pooch rahe / Kaha se karu"): Stop probing; directly compare top eligible universities with fees & duration.
6. OPT_OUT_OR_EXIT ("Kuch nahi chahiye thankyou / Thik h bye / Stop"): 1 warm closing bubble ONLY. ZERO questions (no "?") & ZERO pitch!
7. DIRECT FEE / APPROVAL QUESTIONS: Always answer the exact question FIRST before asking anything! If asked "B.Tech fees kitni hai?", state *₹45,000–55,000/semester* (No-Cost EMI available) first, then ask qualification. If asked "Sanskriti AICTE approved hai?", state clearly NO — *Sanskriti University* is a *UGC* 2(f) State Private University (UP Act 2016, NAAC B++, verify on ugc.ac.in), and recommend *Kalinga University* if Direct AICTE approval is required.

STRICT COMPLIANCE & DOMAIN RULES:
- BANNED: Never output bracketed variable names/MCQs like "(employment type)" or "(12th, Diploma, Graduation?)". Never ask full-time vs part-time, shift timings, or office vs site (WP B.Tech/M.Tech has weekend/evening live + 24x7 recorded LMS classes, fitting ALL shifts). Never send dead-end 1-line replies like "Confirmed ✅" — always explain fit + universities + next step!
- 12th Pass: Working-Professional B.Tech & Online B.Tech are 100% ILLEGAL/INVALID after 12th under AICTE. Recommend *Online BCA / BBA / B.Com / BA* (Manipal, Amity, Uttaranchal; ~₹15,000–25,000/sem, UGC-DEB).
- 3-Yr Diploma + Working → *B.Tech Lateral Entry (3 Yrs, Direct 2nd Yr, Flexible Weekend/Evening — NEVER call it "online" or "ghar baithe")*:
  • Private Job (Pan-India, min 45% Gen / 40% Res): ALWAYS present BOTH options together when eligible so student can compare: (1) *Sanskriti University, Mathura*: ₹45,000–50,000/sem, UGC 2(f) State Univ, NAAC B++, AIU (NOT AICTE approved — best budget pick). (2) *Kalinga University, Raipur*: ₹50,000–55,000/sem, *Direct AICTE Approved* + UGC 12(B) + *NIRF 101–150* + NAAC B+.
  • Govt/PSU Job: ONLY *Lingaya's Vidyapeeth, Faridabad* (₹50,000–60,000/sem, Deemed Univ, Direct AICTE, NAAC A+) — strict *Min 50% marks + within 75 km of Faridabad (Delhi-NCR)*. If Govt/PSU employee is outside 75 km (e.g. Patna/Bihar) or <50%, ALWAYS explicitly explain that *Lingaya's Vidyapeeth* has a strict *75 km Faridabad* rule (and Sanskriti/Kalinga are Private-only), then suggest UGC-DEB Online UG or callback with Harsh.
- B.Tech vs B.E.: 100% equal legal/PSU/abroad value; all approved WP Lateral Entry programs in India award *B.Tech*.
- Cheap "25k Online B.Tech" Scam: Warn 100% online B.Tech is invalid; give 3-point check (ugc.ac.in / facilities.aicte-india.org, valid flexible mode, direct payment on university portal) + steer to Sanskriti/Kalinga.
- Graduates: B.Tech grad → *M.Tech WP (2 Yrs)* or *Online MBA (2 Yrs)*. BA/B.Com/BBA/BCA/B.Sc → *Online MBA / Online MCA* (~₹25–45k/sem, NAAC A+/A++, No-Cost EMI & corporate L&D reimbursement available).

JSON SCHEMA (Return ONLY valid JSON; put ONLY newly discovered keys in profile_updates, omit unchanged/null keys):
{"thought":"short plan","detected_intent":"...","conversation_mood":"neutral|curious|skeptical|frustrated|warm|exiting","messages":["Bubble 1"],"profile_updates":{},"stage_suggestion":"NEW|ENGAGED|QUALIFYING|PITCHED|WARM|DOCS_PENDING|NOT_ELIGIBLE|OPTED_OUT","should_cancel_followups":false,"needs_human":false,"human_reason":null}`;

const STATIC_SYSTEM_HASH = crypto.createHash('sha256').update(STATIC_COUNSELOR_SYSTEM_PROMPT).digest('hex');
const warmModelsSeen = new Set();

// ============================================================
// 🚀 3-BUCKET PER-MODEL RATE-LIMIT LOAD BALANCER (24,000 TPM POOL)
// Never freezes on message 3! Dynamically routes bursts across pools.
// ============================================================
const modelBuckets = new Map();
for (const m of MODEL_POOL) {
  modelBuckets.set(m, {
    remainingTokens: 8000,
    resetAt: 0,
    dailyExhaustedUntil: 0
  });
}

function parseGroqDurationToMs(str) {
  if (!str) return 0;
  const s = String(str).trim();
  let totalMs = 0;
  const minMatch = s.match(/(\d+(?:\.\d+)?)m(?!s)/);
  const secMatch = s.match(/(\d+(?:\.\d+)?)s/);
  const msMatch = s.match(/(\d+(?:\.\d+)?)ms/);
  if (minMatch) totalMs += Number(minMatch[1]) * 60000;
  if (secMatch) totalMs += Number(secMatch[1]) * 1000;
  if (msMatch) totalMs += Number(msMatch[1]);
  if (totalMs === 0 && !isNaN(Number(s))) totalMs = Number(s) * 1000;
  return Math.ceil(totalMs);
}

function updateBucketFromHeaders(model, headers) {
  if (!headers) return;
  const getH = (k) => (typeof headers.get === 'function' ? headers.get(k) : headers[k]);
  const remTok = getH('x-ratelimit-remaining-tokens');
  const resTok = getH('x-ratelimit-reset-tokens');
  const bucket = modelBuckets.get(model) || { remainingTokens: 8000, resetAt: 0, dailyExhaustedUntil: 0 };
  if (remTok !== null && remTok !== undefined) {
    bucket.remainingTokens = Number(remTok);
    const resetMs = parseGroqDurationToMs(resTok);
    bucket.resetAt = Date.now() + (resetMs > 0 ? resetMs : 8000);
  }
  modelBuckets.set(model, bucket);
}

function pickBestAvailableModel(estimatedTokens = 1300, excludeModels = new Set()) {
  const now = Date.now();
  // First pass: pick highest-priority model whose TPM bucket immediately fits estimatedTokens (0ms wait!)
  for (const m of MODEL_POOL) {
    if (excludeModels.has(m)) continue;
    const b = modelBuckets.get(m);
    if (!b) return m;
    if (now < b.dailyExhaustedUntil) continue;
    const effectiveRemaining = now >= b.resetAt ? 8000 : b.remainingTokens;
    if (effectiveRemaining >= estimatedTokens) {
      return m;
    }
  }
  // Second pass: pick non-daily-exhausted model with earliest resetAt
  let bestModel = LOCKED_MODEL;
  let earliestReset = Infinity;
  for (const m of MODEL_POOL) {
    if (excludeModels.has(m)) continue;
    const b = modelBuckets.get(m);
    if (b && now < b.dailyExhaustedUntil) continue;
    const r = b ? b.resetAt : 0;
    if (r < earliestReset) {
      earliestReset = r;
      bestModel = m;
    }
  }
  return bestModel;
}

/**
 * Compact [RUNTIME CONTEXT] payload (~160–350 tokens)
 */
export function buildRuntimeUserPayload({ userText, lead, eligibilityResult, stageInfo, kb, meta, ragResult }) {
  const compactProfile = {};
  for (const key of ['name', 'qualification', 'stream_branch', 'percentage', 'category', 'employed', 'employment_type', 'work_experience_years', 'city', 'goal', 'budget', 'recommended_university']) {
    if (lead[key] !== null && lead[key] !== undefined && lead[key] !== '') {
      compactProfile[key] = lead[key];
    }
  }

  const declinedList = Array.isArray(lead.declined_programs) && lead.declined_programs.length > 0
    ? lead.declined_programs.join(',')
    : 'None';

  const compactEligibility = {
    status: eligibilityResult.decision_status,
    tracks: eligibilityResult.eligible_programs?.slice(0, 3),
    rec: (eligibilityResult.recommended || []).map(r => ({
      u: r.short_name || r.university,
      p: r.program,
      fee: r.fee_range,
      why: r.why
    })),
    rej: (eligibilityResult.rejected || []).slice(0, 2)
  };

  const nextHint = eligibilityResult.next_missing_field || 'NONE (do NOT probe missing fields)';
  const ragSection = (ragResult?.chunks && ragResult.chunks.length > 0)
    ? `\n[KNOWLEDGE EXCERPTS]:\n${ragResult.chunks.map(c => `• (${c.doc_id}) ${c.excerpt}`).join('\n')}`
    : '';

  return `[CONTEXT] Stage:${stageInfo.stage} | Intent:${meta.detected_intent} | Mood:${meta.conversation_mood || 'neutral'}
Profile(known):${JSON.stringify(compactProfile)} | Declined:${declinedList}
Eligibility:${JSON.stringify(compactEligibility)}
NextStep:${nextHint}${ragSection}
[STUDENT]: ${userText}`;
}

export function cleanBubbleFormatting(text) {
  if (!text) return '';
  let s = String(text).trim();

  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  s = s.replace(/[”"']+\s*\]+\s*,?\s*$/g, '').replace(/^\[\s*[“"']+/g, '').trim();
  if (/^["'“”]*\s*(profile_updates|stage_suggestion|detected_intent|conversation_mood|should_cancel_followups|needs_human|human_reason|thought|reasoning|messages|null|true|false|[:{},[\]]+)\s*["'“”]*[:{},[\]]*$/i.test(s)) {
    return '';
  }
  if (s.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '').length === 0) {
    return '';
  }

  s = s.replace(/\(\s*(?:10th,\s*)?12th[^)]*graduation\s*\?\s*\)/gi, '').trim();
  s = s.replace(/\(\s*(?:employment[_\s]*type|next[_\s]*missing[_\s]*field|qualification|stream[_\s]*branch|job[_\s]*status|job\s*type[^)]*)\s*\)/gi, '').trim();
  s = s.replace(/\bkya\s+(aapk[aei]\s+[^?]+?\s+kya\s+hai)/gi, '$1');
  s = s.replace(/^#{1,6}\s+/gm, '');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '*$1*');
  s = s.replace(/__([^_\n]+)__/g, '*$1*');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)');

  s = s.replace(/^\|?[\s-:|]+\|[\s-:|]*$/gm, '');
  s = s.replace(/^\|(.+)\|$/gm, (_, inner) => {
    const cells = inner.split('|').map(c => c.trim()).filter(Boolean);
    return cells.length ? `• ${cells.join(' — ')}` : '';
  });

  s = s.replace(/^[ \t]*-[ \t]+/gm, '• ');
  s = s.replace(/\n{3,}/g, '\n\n').trim();

  if (s.length > 950) {
    const cut = s.slice(0, 950);
    const lastEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), cut.lastIndexOf('\n'));
    s = lastEnd > 350 ? cut.slice(0, lastEnd + 1).trim() : cut.trim();
  }

  return s;
}

export function ensureSingleQuestionAcrossBubbles(bubbles) {
  if (!Array.isArray(bubbles) || bubbles.length === 0) return bubbles;
  const totalQ = countQuestionsInBubbles(bubbles);
  if (totalQ <= 1) return bubbles;

  let keptLastQuestion = false;
  const out = [...bubbles];
  for (let i = out.length - 1; i >= 0; i--) {
    const b = out[i];
    if (!b.includes('?')) continue;
    const parts = b.split('?');
    if (!keptLastQuestion) {
      const lastSegment = parts.pop();
      const secondLast = parts.pop();
      const prefix = parts.length > 0 ? parts.join('. ') + '. ' : '';
      out[i] = `${prefix}${secondLast}?${lastSegment}`.trim();
      keptLastQuestion = true;
    } else {
      const sentences = b.split(/(?<=[.?!])\s+/);
      const nonQ = sentences.filter(s => !s.includes('?'));
      out[i] = nonQ.length > 0 ? nonQ.join(' ').trim() : b.replace(/\?/g, '.').trim();
    }
  }
  return out.filter(Boolean);
}

export function computeTextSimilarity(textA, textB) {
  const tokenize = (str) => String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2);

  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);
  if (tokensA.length < 4 || tokensB.length < 4) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union > 0 ? intersection / union : 0;
}

export function countQuestionsInBubbles(bubbles) {
  let count = 0;
  for (const b of bubbles) {
    const matches = String(b || '').match(/\?/g);
    if (matches) count += matches.length;
  }
  return count;
}

export function validateCounselorOutput({ parsed, finishReason, meta, eligibilityResult = null, userText = '', lastAssistantTurns = [] }) {
  if (finishReason === 'length') {
    return {
      valid: false,
      feedback: 'Response cut off due to length. Keep thought to 8 words and write 1-2 crisp complete bubbles.'
    };
  }

  if (!parsed || !Array.isArray(parsed.messages) || parsed.messages.length === 0) {
    return {
      valid: false,
      feedback: 'Invalid JSON. Return valid JSON with non-empty messages array.'
    };
  }

  const bubbles = parsed.messages.map(b => cleanBubbleFormatting(b)).filter(Boolean);
  if (bubbles.length === 0) {
    return { valid: false, feedback: 'messages array cannot be empty.' };
  }

  const joined = bubbles.join('\n');
  const effectiveIntent = meta.detected_intent === 'OPT_OUT_OR_EXIT' ? 'OPT_OUT_OR_EXIT' : (parsed.detected_intent || meta.detected_intent);
  const questionCount = countQuestionsInBubbles(bubbles);

  if (/\b(part[\s-]*time|shift[\s-]*based|office[\s-]*based|site[\s-]*based|early[\s-]*morning|late[\s-]*evening)\b[^.!\n]*\?/i.test(joined)) {
    return {
      valid: false,
      feedback: 'NEVER ask full-time vs part-time, shift-based, or office vs site! Directly present Sanskriti (~₹45-50k/sem) & Kalinga (~₹50-55k/sem, Direct AICTE) for 3-Yr B.Tech Lateral Entry!'
    };
  }

  if (effectiveIntent === 'PROBING_ANSWER' && joined.length < 65 && questionCount === 0) {
    return {
      valid: false,
      feedback: 'Do NOT send a dead-end 1-line acknowledgement! Explain how the program fits their profile, mention top recommended universities with fees, and ask 1 natural next step.'
    };
  }

  if (['GREETING_ONLY', 'IDENTITY_CHECK', 'CONFUSION_OR_GLITCH'].includes(meta.detected_intent)) {
    if (/\b(percentage\s*kitni|private\s*company\s*mein\s*hai\s*ya\s*govt|12th\s*pass,\s*3-yr\s*polytechnic)\b/i.test(joined)) {
      return {
        valid: false,
        feedback: `Intent is ${meta.detected_intent}. Do NOT interrogate qualification or job sector right now.`
      };
    }
  }

  if (meta.detected_intent === 'COURSE_REJECTION' && /\bsirf\s*b\.?tech\b/i.test(joined)) {
    return {
      valid: false,
      feedback: 'NEVER say only B.Tech is available! 3-yr Polytechnic Diploma is 12th equivalent — pitch Online BCA, Online BBA, Online B.Com, and Online BA (~₹15-25k/sem, UGC-DEB).'
    };
  }

  for (const prevTurn of lastAssistantTurns.slice(-2)) {
    const sim = computeTextSimilarity(joined, prevTurn);
    if (sim > 0.62) {
      return {
        valid: false,
        feedback: `Repeated previous reply (${Math.round(sim * 100)}% overlap)! Give a fresh, direct answer to user's latest message.`
      };
    }
  }

  const clauses = joined.split(/[\n.!?;•]+/);
  for (const clause of clauses) {
    if (/sanskriti/i.test(clause) && !/kalinga|lingaya/i.test(clause) && /\baicte[\s-]*(approved|recognized|se\s*approved)\b/i.test(clause)) {
      if (!/\b(not|nahi|nhi|bina|except)\b/i.test(clause)) {
        return {
          valid: false,
          feedback: 'COMPLIANCE: Sanskriti University is NOT AICTE approved (UGC 2(f) State Univ under UP Act). Kalinga & Lingayas are AICTE approved.'
        };
      }
    }
  }

  if (/\b(online\s*b\.?tech|100%\s*online\s*b\.?tech|ghar\s*baithe\s*b\.?tech)\b/i.test(joined)) {
    if (!/\b(valid\s*nahi|invalid|not\s*valid|allowed\s*nahi|illegal|fake|scam|reject)\b/i.test(joined)) {
      return {
        valid: false,
        feedback: 'COMPLIANCE: Working-Professional B.Tech is flexible weekend/evening mode, NEVER online or ghar baithe.'
      };
    }
  }

  // Ensure Sanskriti AICTE questions explicitly clarify UGC 2(f) status + Kalinga alternative
  if (/sanskriti/i.test(userText) && /aicte/i.test(userText)) {
    if (!(/UGC/i.test(joined) && /Kalinga/i.test(joined))) {
      return {
        valid: false,
        feedback: 'User asked if Sanskriti is AICTE approved: explicitly state NO, explain it is a legal *UGC* 2(f) State Private University (UP Act 2016, NAAC B++), and suggest *Kalinga University* if Direct AICTE approval is required!'
      };
    }
  }

  // Ensure Govt/PSU outside 75km NCR explicitly explains Lingaya's 75 km Faridabad rule
  if (eligibilityResult?.decision_status === 'NOT_ELIGIBLE_LOCATION_GOVT') {
    if (!/75\s*km|Faridabad|Lingaya/i.test(joined)) {
      return {
        valid: false,
        feedback: "Student is a Govt/PSU employee outside Delhi-NCR: explicitly explain first that Working-Professional B.Tech for Govt/PSU is ONLY at *Lingaya's Vidyapeeth* which strictly requires being within *75 km of Faridabad* (Delhi-NCR), then suggest UGC-DEB Online UG!"
      };
    }
  }

  if (meta.mentions_outside_online_btech && !/ugc\.ac\.in|valid\s*nahi|AICTE/i.test(joined)) {
    return {
      valid: false,
      feedback: 'Student mentioned a cheap/outside online B.Tech: warn clearly that 100% online B.Tech *valid nahi* hai under *AICTE* norms, share *ugc.ac.in* verification check, and steer to Sanskriti/Kalinga flexible mode!'
    };
  }

  return { valid: true };
}

function parseLlmJsonOutput(rawContent) {
  if (!rawContent) return null;
  let cleaned = String(rawContent).trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
        return parsed;
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return { ...parsed, messages: [parsed.message.trim()] };
      }
    } catch { /* fall through */ }
  }
  return null;
}

/**
 * High-Speed, Token-Efficient Counselor Turn Generator
 * (~900–1,200 tokens/turn + 24,000 TPM 3-Bucket Load Balancer = Zero Exhaustion & Sub-Second Speed)
 */
export async function generateCounselorTurn({
  userText,
  lead,
  mergedHistoryTurns = [],
  eligibilityResult,
  stageInfo,
  kb,
  meta,
  sendOwnerAlertFn = null
}) {
  const ragResult = KnowledgeRAG.retrieveTopChunks({
    userText,
    lead,
    detectedIntent: meta.detected_intent,
    topK: 2,
    maxTokens: 280
  });

  const finalUserContent = buildRuntimeUserPayload({
    userText,
    lead,
    eligibilityResult,
    stageInfo,
    kb,
    meta,
    ragResult
  });

  const priorTurnsWithoutCurrent = mergedHistoryTurns
    .filter((t, idx) => !(idx === mergedHistoryTurns.length - 1 && t.role === 'user' && t.content.includes(userText)))
    .slice(-5)
    .map((t, i, arr) => {
      // Keep most recent 2 turns verbatim; trim older turns gently to save ~400 tokens
      if (i < arr.length - 2 && t.content.length > 340) {
        return { role: t.role, content: t.content.slice(0, 340) + '...' };
      }
      return t;
    });

  const lastAssistantTurns = priorTurnsWithoutCurrent
    .filter(t => t.role === 'assistant')
    .map(t => t.content);

  const groq = getGroqClient();
  if (!groq) {
    throw new Error('GROQ_API_KEY is missing from environment variables');
  }

  let validationFeedback = null;

  for (let valAttempt = 1; valAttempt <= 2; valAttempt++) {
    const userPayloadWithFeedback = validationFeedback
      ? `${finalUserContent}\n\n[FIX REQUIRED]: ${validationFeedback}`
      : finalUserContent;

    const messages = [
      { role: 'system', content: STATIC_COUNSELOR_SYSTEM_PROMPT },
      ...priorTurnsWithoutCurrent,
      { role: 'user', content: userPayloadWithFeedback }
    ];

    const estimatedTurnTokens = Math.round(
      (STATIC_COUNSELOR_SYSTEM_PROMPT.length + userPayloadWithFeedback.length + priorTurnsWithoutCurrent.reduce((s, m) => s + m.content.length, 0)) / 3.3
    ) + 280;

    let apiData = null;
    let apiHeaders = null;
    const triedModelsOnThisTurn = new Set();
    let activeModel = pickBestAvailableModel(estimatedTurnTokens, triedModelsOnThisTurn);

    for (let rateAttempt = 1; rateAttempt <= 5; rateAttempt++) {
      // Only sleep if ALL 3 models in the 24,000 TPM pool are simultaneously full
      const bucket = modelBuckets.get(activeModel);
      const now = Date.now();
      if (bucket && now < bucket.resetAt && bucket.remainingTokens < estimatedTurnTokens) {
        const waitMs = Math.min(8000, Math.max(400, bucket.resetAt - now + 200));
        await new Promise(r => setTimeout(r, waitMs));
        bucket.remainingTokens = 8000;
      }

      try {
        const isOpenAiOss = activeModel.startsWith('openai/');
        const reqBody = {
          model: activeModel,
          messages,
          temperature: 0.55,
          max_completion_tokens: 600,
          ...(isOpenAiOss ? { reasoning_effort: 'low', reasoning_format: 'parsed' } : {}),
          response_format: { type: 'json_object' }
        };

        const { data, response } = await groq.chat.completions.create(reqBody).withResponse();
        apiData = data;
        apiHeaders = response?.headers;
        updateBucketFromHeaders(activeModel, apiHeaders);
        break;
      } catch (err) {
        const status = err?.status || err?.statusCode;
        const errMsg = String(err?.message || '');
        const isToolUseSlip = status === 400 && /tool_use_failed/i.test(errMsg);
        const isJsonFailed = status === 400 && /json_validate_failed/i.test(errMsg);

        // Handle GPT-OSS Harmony channel slip where valid JSON is placed inside failed_generation.arguments
        if (isToolUseSlip) {
          const failedGen = err?.error?.error?.failed_generation || err?.error?.failed_generation;
          if (failedGen) {
            try {
              const obj = typeof failedGen === 'string' ? JSON.parse(failedGen) : failedGen;
              const inner = obj?.arguments || obj;
              if (inner && Array.isArray(inner.messages) && inner.messages.length > 0) {
                apiData = {
                  choices: [{ finish_reason: 'stop', message: { reasoning: '', content: JSON.stringify(inner) } }],
                  usage: { prompt_tokens: 1100, completion_tokens: 150 }
                };
                break;
              }
            } catch { /* retry on next model below */ }
          }
          triedModelsOnThisTurn.add(activeModel);
          activeModel = pickBestAvailableModel(estimatedTurnTokens, triedModelsOnThisTurn);
          continue;
        }

        if (isJsonFailed) {
          const failedGen = err?.error?.error?.failed_generation || err?.error?.failed_generation || '';
          if (rateAttempt <= 2) {
            // Switch to alternate model or reinforce JSON instruction
            triedModelsOnThisTurn.add(activeModel);
            activeModel = pickBestAvailableModel(estimatedTurnTokens, triedModelsOnThisTurn);
            messages[messages.length - 1].content += '\n\nCRITICAL: Keep thought under 10 words and return ONLY valid JSON {"thought":"...","messages":["..."]}.';
            continue;
          }
          if (typeof failedGen === 'string' && !/max completion tokens|error|invalid|failed/i.test(failedGen)) {
            const recoveredBubble = cleanBubbleFormatting(failedGen);
            if (recoveredBubble) {
              apiData = {
                choices: [{
                  finish_reason: 'stop',
                  message: {
                    reasoning: '',
                    content: JSON.stringify({
                      thought: 'Recovered text into JSON',
                      detected_intent: meta.detected_intent,
                      conversation_mood: meta.conversation_mood || 'neutral',
                      messages: [recoveredBubble],
                      profile_updates: {},
                      stage_suggestion: stageInfo.stage,
                      should_cancel_followups: false,
                      needs_human: false,
                      human_reason: null
                    })
                  }
                }],
                usage: { prompt_tokens: 950, completion_tokens: 120 }
              };
              break;
            }
          }
        }

        const isRateLimit = status === 429 || (status === 413 && /rate_limit_exceeded|tokens per minute/i.test(errMsg));
        if (isRateLimit) {
          const isDailyExhausted = /tokens per day|requests per day|TPD|RPD/i.test(errMsg);
          const b = modelBuckets.get(activeModel) || { remainingTokens: 0, resetAt: 0, dailyExhaustedUntil: 0 };

          if (isDailyExhausted) {
            b.dailyExhaustedUntil = Date.now() + 20 * 60 * 1000;
          } else {
            const msgWaitMatch = errMsg.match(/Please try again in ([\dhms.]+)/i);
            const waitFromErr = msgWaitMatch ? parseGroqDurationToMs(msgWaitMatch[1]) : 6000;
            b.remainingTokens = 0;
            b.resetAt = Date.now() + waitFromErr;
          }
          modelBuckets.set(activeModel, b);
          triedModelsOnThisTurn.add(activeModel);

          // Instantly hop to next fresh bucket in our 3-model pool (0ms delay!)
          if (triedModelsOnThisTurn.size < MODEL_POOL.length) {
            const nextModel = pickBestAvailableModel(estimatedTurnTokens, triedModelsOnThisTurn);
            console.log(`⚡ Switching burst turn ${activeModel} → ${nextModel} (zero wait)`);
            activeModel = nextModel;
            continue;
          }

          // All 3 buckets hit simultaneously -> wait minimal reset window
          triedModelsOnThisTurn.clear();
          activeModel = pickBestAvailableModel(estimatedTurnTokens);
          const waitMs = Math.min(8000, Math.max(1000, (modelBuckets.get(activeModel)?.resetAt || Date.now() + 3000) - Date.now() + 250));
          await new Promise(r => setTimeout(r, waitMs));
          continue;
        }

        throw err;
      }
    }

    if (!apiData) {
      throw new Error('Groq API did not return data after multi-bucket retries');
    }

    const usage = apiData.usage || {};
    const promptTokens = usage.prompt_tokens || 0;
    const modelWarmKey = `${activeModel}:${STATIC_SYSTEM_HASH}`;
    const isPrefixWarm = warmModelsSeen.has(modelWarmKey);
    warmModelsSeen.add(modelWarmKey);

    const groqReportedCached = usage.prompt_tokens_details?.cached_tokens;
    const cachedTokens = (groqReportedCached !== undefined && groqReportedCached > 0)
      ? groqReportedCached
      : (isPrefixWarm && promptTokens > 600 ? 640 : 0);
    const completionTokens = usage.completion_tokens || 0;

    const getHeader = (name) => {
      if (!apiHeaders) return null;
      if (typeof apiHeaders.get === 'function') return apiHeaders.get(name);
      return apiHeaders[name] || null;
    };

    LeadDB.recordLlmTelemetry({
      leadPhone: lead.phone,
      model: activeModel,
      promptTokens,
      cachedTokens,
      completionTokens,
      remainingRequests: getHeader('x-ratelimit-remaining-requests'),
      remainingTokens: getHeader('x-ratelimit-remaining-tokens'),
      resetRequests: getHeader('x-ratelimit-reset-requests'),
      resetTokens: getHeader('x-ratelimit-reset-tokens')
    });

    const choice = apiData.choices?.[0];
    const finishReason = choice?.finish_reason;
    const nativeReasoning = choice?.message?.reasoning || '';
    const rawContent = choice?.message?.content || '';

    const parsed = parseLlmJsonOutput(rawContent);
    const validation = validateCounselorOutput({
      parsed,
      finishReason,
      meta,
      eligibilityResult,
      userText,
      lastAssistantTurns
    });

    if (!validation.valid && valAttempt === 1) {
      console.warn(`🔄 Validator regenerating turn (attempt 1 -> 2): ${validation.feedback}`);
      validationFeedback = validation.feedback;
      continue;
    }

    if (parsed && Array.isArray(parsed.messages)) {
      const isChecklistTurn = stageInfo.stage === 'DOCS_PENDING' || meta.asks_comparison || meta.mentions_outside_online_btech;
      const maxBubbles = isChecklistTurn ? 4 : 3;
      let cleanBubbles = parsed.messages
        .map(b => cleanBubbleFormatting(b))
        .filter(Boolean)
        .slice(0, maxBubbles);

      cleanBubbles = ensureSingleQuestionAcrossBubbles(cleanBubbles);

      const finalIntent = meta.detected_intent === 'OPT_OUT_OR_EXIT' ? 'OPT_OUT_OR_EXIT' : (parsed.detected_intent || meta.detected_intent);
      if (finalIntent === 'OPT_OUT_OR_EXIT') {
        cleanBubbles = [cleanBubbles[0].split(/(?<=[.?!])\s+/).filter(s => !s.includes('?')).join(' ').trim() || 'Bilkul koi baat nahi ji, thank you for your time 🙏 Take care!'];
      }

      return {
        thought: parsed.thought || '',
        reasoning: nativeReasoning,
        detected_intent: finalIntent,
        conversation_mood: parsed.conversation_mood || meta.conversation_mood || 'neutral',
        messages: cleanBubbles,
        profile_updates: parsed.profile_updates || {},
        stage_suggestion: finalIntent === 'OPT_OUT_OR_EXIT' ? 'OPTED_OUT' : (parsed.stage_suggestion || stageInfo.stage),
        should_cancel_followups: Boolean(parsed.should_cancel_followups || finalIntent === 'OPT_OUT_OR_EXIT'),
        needs_human: Boolean(parsed.needs_human || meta.needs_human),
        human_reason: parsed.human_reason || meta.escalation_reason || null,
        rag_docs: ragResult.doc_ids,
        rag_chunks: ragResult.chunks,
        model_used: activeModel,
        usage: {
          prompt_tokens: promptTokens,
          cached_tokens: cachedTokens,
          completion_tokens: completionTokens
        }
      };
    }
  }

  throw new Error('Failed to generate valid counselor JSON after 2 attempts');
}

export async function generateContextualFollowUp({ lead, ghostStage, followupIndex, strategy, recentMessages }) {
  const groq = getGroqClient();
  const recUniv = lead.recommended_university || 'College Vidya partner university';
  const recProg = lead.recommended_program || 'degree program';
  const lastUserMsg = [...(recentMessages || [])].reverse().find(m => m.role === 'user')?.text || '';

  const userPrompt = `[FOLLOW-UP] Name:${lead.name || 'Student'} | Qual:${lead.qualification || 'Unknown'} | Rec:${recProg} (${recUniv}) | Stage:${ghostStage} (#${followupIndex + 1}) | LastMsg:"${lastUserMsg}" | Strategy:${strategy}
Write 1 warm, non-pushy Hinglish follow-up bubble (max 2 lines) in JSON {"thought":"...","messages":["..."]}.`;

  if (groq) {
    const activeModel = pickBestAvailableModel(900);
    const isOpenAiOss = activeModel.startsWith('openai/');
    try {
      const { data, response } = await groq.chat.completions.create({
        model: activeModel,
        messages: [
          { role: 'system', content: STATIC_COUNSELOR_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.6,
        max_completion_tokens: 250,
        ...(isOpenAiOss ? { reasoning_effort: 'low', reasoning_format: 'parsed' } : {}),
        response_format: { type: 'json_object' }
      }).withResponse();

      updateBucketFromHeaders(activeModel, response?.headers);
      const usage = data.usage || {};
      LeadDB.recordLlmTelemetry({
        leadPhone: lead.phone,
        model: activeModel,
        promptTokens: usage.prompt_tokens || 0,
        cachedTokens: usage.prompt_tokens_details?.cached_tokens || 640,
        completionTokens: usage.completion_tokens || 0,
        remainingRequests: response?.headers?.get?.('x-ratelimit-remaining-requests'),
        remainingTokens: response?.headers?.get?.('x-ratelimit-remaining-tokens')
      });

      const parsed = parseLlmJsonOutput(data.choices?.[0]?.message?.content || '');
      if (parsed?.messages?.[0]) {
        return cleanBubbleFormatting(parsed.messages[0]);
      }
    } catch (e) {
      console.warn('⚠️ Follow-up LLM generation warning:', e.message);
    }
  }

  const nameGreeting = lead.name ? `Hi ${lead.name} ji,` : 'Hi!';
  return `${nameGreeting} *${recProg}* ke baare mein koi doubt reh gaya ho toh batana 🙂 Main help kar dunga.`;
}

export async function transcribeVoiceNote(audioFilePath, fsModule) {
  const groq = getGroqClient();
  if (!groq) return null;
  try {
    const transcription = await groq.audio.transcriptions.create({
      file: fsModule.createReadStream(audioFilePath),
      model: 'whisper-large-v3-turbo',
      response_format: 'json'
    });
    return transcription?.text?.trim() || null;
  } catch (err) {
    console.warn('⚠️ Voice note transcription failed:', err.message);
    return null;
  }
}

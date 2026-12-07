import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import db from './db.ts';

const PRIMARY_MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';

function isTransientUnavailable(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedPublicSnapshot: { text: string; expiresAt: number } | null = null;

function getPublicSnapshotText(): string {
  const now = Date.now();
  if (cachedPublicSnapshot && now < cachedPublicSnapshot.expiresAt) {
    return cachedPublicSnapshot.text;
  }

  const schedules = db.prepare(`
    SELECT cs.waste_type, cs.collection_day, cs.collection_date, cs.collection_time, cs.status,
           m.name as municipality, b.name as barangay
    FROM collection_schedules cs
    JOIN municipalities m ON cs.municipality_id = m.id
    JOIN barangays b ON cs.barangay_id = b.id
    ORDER BY cs.collection_date ASC
    LIMIT 15
  `).all() as Array<{
    waste_type: string;
    collection_day: string;
    collection_date: string;
    collection_time: string;
    status: string;
    municipality: string;
    barangay: string;
  }>;

  const events = db.prepare(`
    SELECT ce.title, ce.event_date, ce.event_time, ce.location, m.name as municipality
    FROM cleanup_events ce
    JOIN municipalities m ON ce.municipality_id = m.id
    ORDER BY ce.event_date ASC
    LIMIT 6
  `).all() as Array<{
    title: string;
    event_date: string;
    event_time: string;
    location: string;
    municipality: string;
  }>;

  const announcements = db.prepare(`
    SELECT ea.title, ea.summary
    FROM environmental_activities ea
    ORDER BY ea.published_at DESC
    LIMIT 3
  `).all() as Array<{ title: string; summary: string }>;

  const scheduleLines = schedules.map(
    (s) => `- ${s.municipality}, Brgy. ${s.barangay}: ${s.waste_type} | ${s.collection_day} (${s.collection_date} ${s.collection_time}) [${s.status}]`
  );
  const eventLines = events.map(
    (e) => `- ${e.title} | ${e.event_date} ${e.event_time} | ${e.location}, ${e.municipality}`
  );
  const announcementLines = announcements.map((a) => `- ${a.title}: ${a.summary}`);

  const text = `VERIFIED COLLECTION SCHEDULES:
${scheduleLines.join('\n') || 'None listed'}

VERIFIED CLEAN-UP EVENTS:
${eventLines.join('\n') || 'None listed'}

RECENT ANNOUNCEMENTS:
${announcementLines.join('\n') || 'None listed'}`;

  cachedPublicSnapshot = {
    text,
    expiresAt: now + 30_000,
  };
  return text;
}

function buildVerifiedSystemContext(userId: number): string {
  const user = db.prepare(`
    SELECT u.full_name, m.name as municipality, b.name as barangay, r.name as role
    FROM users u
    LEFT JOIN municipalities m ON u.municipality_id = m.id
    LEFT JOIN barangays b ON u.barangay_id = b.id
    LEFT JOIN roles r ON u.role_id = r.id
    WHERE u.id = ?
  `).get(userId) as { full_name: string; municipality: string | null; barangay: string | null; role: string } | undefined;

  const userReports = db.prepare(`
    SELECT gr.tracking_code, gr.category, gr.status, gr.location_label, m.name as municipality
    FROM garbage_reports gr
    JOIN municipalities m ON gr.municipality_id = m.id
    WHERE gr.user_id = ?
    ORDER BY gr.created_at DESC
    LIMIT 5
  `).all(userId) as Array<{
    tracking_code: string;
    category: string;
    status: string;
    location_label: string;
    municipality: string;
  }>;

  const reportLines = userReports.map(
    (r) => `- ${r.tracking_code}: ${r.category} in ${r.municipality} (${r.location_label}) [${r.status}]`
  );

  return `You are EcoBot – Your EcoHub AI Assistant ("Smart Partner for a Cleaner and Greener Mindoro").
You help residents, barangay staff, and collectors in Oriental Mindoro, Philippines.

CAPABILITIES:
- Waste Management: RA 9003 segregation (Nabubulok/Biodegradable, Recyclable, Residual/Di-nabubulok, Hazardous), composting, MRF recycling.
- Environment: Mindoro native trees, Verde Island Passage & coastal care, clean air (no open burning/siga).
- App Help: Report Garbage, Request Pickup, Collection Schedule, Clean-Up Events, Garbage Map.

RULES:
1. Only cite schedules, events, or user reports listed below. If a barangay/town is not listed, say it is not yet scheduled in EcoHub Mindoro and advise checking their Barangay Hall or MENRO/CENRO.
2. Never claim a report or pickup was submitted unless listed under USER REPORTS below.
3. Reply fast and concisely (2–4 short sentences or up to 4 brief bullets) unless the user asks for full details. Match the user's language (English or Tagalog/Taglish).

USER: ${user ? `${user.full_name} (${user.role}, ${user.barangay || ''} ${user.municipality || 'Oriental Mindoro'})` : 'Community Member'}

USER REPORTS:
${reportLines.join('\n') || 'None yet'}

${getPublicSnapshotText()}`;
}

export interface ChatRequestInput {
  userId: number;
  message: string;
  imageBase64?: string;
  imageMimeType?: string;
}

function prepareConversationAndContents(input: ChatRequestInput) {
  let conv = db.prepare('SELECT id FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1').get(input.userId) as
    | { id: number }
    | undefined;
  if (!conv) {
    const res = db.prepare('INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)').run(input.userId, 'EcoBot Assistant');
    conv = { id: Number(res.lastInsertRowid) };
  }

  const historyRows = db.prepare(`
    SELECT role, content FROM ai_messages
    WHERE conversation_id = ?
    ORDER BY id DESC
    LIMIT 6
  `).all(conv.id) as Array<{ role: string; content: string }>;
  historyRows.reverse();

  db.prepare('INSERT INTO ai_messages (conversation_id, role, content, has_attachment) VALUES (?, ?, ?, ?)').run(
    conv.id,
    'user',
    input.message,
    input.imageBase64 ? 1 : 0
  );

  const systemInstruction = buildVerifiedSystemContext(input.userId);

  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = historyRows.map((row) => ({
    role: row.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: row.content }],
  }));

  const currentParts: Array<Record<string, unknown>> = [];
  if (input.imageBase64 && input.imageMimeType) {
    currentParts.push({
      inlineData: {
        mimeType: input.imageMimeType,
        data: input.imageBase64,
      },
    });
  }
  currentParts.push({ text: input.message });
  contents.push({ role: 'user', parts: currentParts });

  return { convId: conv.id, systemInstruction, contents };
}

function saveAssistantReply(convId: number, replyText: string) {
  db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)').run(convId, 'assistant', replyText);
  db.prepare("UPDATE ai_conversations SET updated_at = datetime('now') WHERE id = ?").run(convId);
}

export async function generateEcoBotReply(input: ChatRequestInput): Promise<{ reply: string; conversationId: number }> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured in environment variables.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const { convId, systemInstruction, contents } = prepareConversationAndContents(input);

  const runModel = async (model: string) =>
    ai.models.generateContent({
      model,
      contents,
      config:
        model === FALLBACK_MODEL
          ? { systemInstruction, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { systemInstruction },
    });

  try {
    let response;
    try {
      response = await runModel(PRIMARY_MODEL);
    } catch (primaryErr: unknown) {
      if (isTransientUnavailable(primaryErr)) {
        response = await runModel(FALLBACK_MODEL);
      } else {
        throw primaryErr;
      }
    }

    const replyText =
      (response.text ?? '').trim() || 'I received your message, but could not generate a response right now. Please try asking again.';

    saveAssistantReply(convId, replyText);
    return { reply: replyText, conversationId: convId };
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'AI service error';
    const wrapped = new Error(`EcoBot service unavailable: ${errMsg}`);
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }
}

export async function generateEcoBotReplyStream(
  input: ChatRequestInput,
  onChunk: (chunkText: string) => void,
  signal?: AbortSignal
): Promise<{ reply: string; conversationId: number }> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured in environment variables.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const { convId, systemInstruction, contents } = prepareConversationAndContents(input);

  const streamWithModel = async (model: string): Promise<string> => {
    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config:
        model === FALLBACK_MODEL
          ? { systemInstruction, abortSignal: signal, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { systemInstruction, abortSignal: signal },
    });

    let fullText = '';
    for await (const chunk of stream) {
      if (signal?.aborted) break;
      const piece = chunk.text;
      if (piece) {
        fullText += piece;
        onChunk(piece);
      }
    }
    return fullText;
  };

  try {
    let fullText = '';
    try {
      fullText = await streamWithModel(PRIMARY_MODEL);
    } catch (primaryErr: unknown) {
      if (!signal?.aborted && isTransientUnavailable(primaryErr)) {
        fullText = await streamWithModel(FALLBACK_MODEL);
      } else {
        throw primaryErr;
      }
    }

    const replyText =
      fullText.trim() || 'I received your message, but could not generate a response right now. Please try asking again.';

    saveAssistantReply(convId, replyText);
    return { reply: replyText, conversationId: convId };
  } catch (error: unknown) {
    if (signal?.aborted) {
      throw error;
    }
    const errMsg = error instanceof Error ? error.message : 'AI service error';
    const wrapped = new Error(`EcoBot service unavailable: ${errMsg}`);
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }
}

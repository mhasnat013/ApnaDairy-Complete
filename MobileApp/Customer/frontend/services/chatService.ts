// Customer AI chatbot service — typed wrapper over POST /api/v1/chat/.
// Backend: Groq-powered dairy assistant with honest demo fallback (demo: true).
// Auth is optional server-side — guests get generic answers.
import { b2cGet, b2cPost } from '@shared/api/b2cClient';

export interface ChatReply {
  reply: string;
  demo: boolean;
}

// FIX: a 503 from the backend (assistant service unavailable) is mapped to a
// friendly apology the chat screen can show, instead of the raw
// "POST /api/v1/chat/ failed: 503" string. No answer is faked: the call
// still rejects, and the screen's failed bubble + retry handle it.
/** Ask the dairy assistant. order_id optionally scopes answers to that order. */
export async function askAssistant(message: string, order_id?: string): Promise<ChatReply> {
  try {
    const res = await b2cPost<ChatReply>('/api/v1/chat/', {
      message,
      order_id: order_id ?? null,
    });
    const reply = typeof res?.reply === 'string' ? res.reply.trim() : '';
    if (!reply) throw new Error('The assistant is temporarily unavailable. Please try again later.');
    // demo flag passes through exactly: true only for the labelled
    // no-key fallback, false for a real Groq answer.
    return { reply, demo: res.demo === true };
  } catch (e) {
    // Popup-safe: never surface a raw "POST ... failed: 503" / provider
    // string. 401 keeps its marker so the screen can clear the dead
    // session; everything else becomes one simple sentence.
    const msg = e instanceof Error ? e.message : '';
    if (/failed: 401\b/.test(msg)) throw e;
    throw new Error('The assistant is temporarily unavailable. Please try again later.');
  }
}

// ---------------------------------------------------------------------------
// Customer <-> area-manager chat (rider v2 contract, 2026-12-13):
//   GET/POST /api/v1/chat/manager/{manager_id}
// Messages carry sender_role ('customer' | 'manager' | 'rider'); older
// payloads use `from`/`sender`. Everything normalizes to ManagerMessage.
// A 404/503 (backend not deployed yet) rejects — the screen degrades to
// an honest unavailable state instead of crashing.
// ---------------------------------------------------------------------------
export interface ManagerMessage {
  from: string;
  sender_role: string;
  text: string;
  created_at: string | null;
}

function normalizeManagerMessages(raw: unknown): ManagerMessage[] {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { messages?: unknown }).messages)
      ? ((raw as { messages: unknown[] }).messages)
      : [];
  const out: ManagerMessage[] = [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const r = m as Record<string, unknown>;
    const role =
      typeof r.sender_role === 'string' ? r.sender_role
      : typeof r.from === 'string' ? r.from
      : typeof r.sender === 'string' ? r.sender
      : 'manager';
    const text = typeof r.text === 'string' ? r.text : typeof r.body === 'string' ? r.body : '';
    if (!text) continue;
    out.push({
      from: role,
      sender_role: role,
      text,
      created_at: typeof r.created_at === 'string' ? r.created_at : null,
    });
  }
  return out;
}

/** Manager chat thread for one shop (polls every 10s on screen). */
export async function getManagerMessages(managerId: string): Promise<ManagerMessage[]> {
  const res = await b2cGet<unknown>(
    `/api/v1/chat/manager/${encodeURIComponent(managerId)}`,
  );
  return normalizeManagerMessages(res);
}

/** Send a message to the area manager. Returns the full thread. */
export async function sendManagerMessage(
  managerId: string,
  text: string,
): Promise<ManagerMessage[]> {
  const res = await b2cPost<unknown>(
    `/api/v1/chat/manager/${encodeURIComponent(managerId)}`,
    { text },
  );
  return normalizeManagerMessages(res);
}

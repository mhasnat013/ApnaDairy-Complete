// Customer AI chatbot service — typed wrapper over POST /api/v1/chat/.
// Backend: Groq-powered dairy assistant with honest demo fallback (demo: true).
// Auth is optional server-side — guests get generic answers.
import { b2cPost } from '../../api/b2cClient';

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
    return await b2cPost<ChatReply>('/api/v1/chat/', {
      message,
      order_id: order_id ?? null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (msg.includes('503')) {
      throw new Error('The assistant is temporarily unavailable. Please try again later.');
    }
    throw e;
  }
}

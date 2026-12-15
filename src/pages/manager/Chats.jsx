// Merged into ManagerChats (2026-12-15): there is one manager chat page,
// backed by the customer API staff endpoints (src/lib/chat.js). This file
// only re-exports it so any old import lands on the same page and messages
// can never split across the removed Supabase chat stack.
export { default } from './ManagerChats'

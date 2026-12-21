/**
 * Ollama client (local AI).
 * Ollama is optional. When it is off, AI features are off and the rest of
 * the app is unaffected. Every AI call checks that Ollama is up first, so an
 * unreachable server costs at most PROBE_TIMEOUT_MS.
 */

export interface ChatMessage { role: string; content: string }

/** Ollama is off, unreachable, or does not have the configured model. */
export class AiOfflineError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'AiOfflineError';
  }
}

const PROBE_TIMEOUT_MS = 2000;
const DEFAULT_REPLY_TIMEOUT_MS = 120_000; // CPU-only PCs can need more than 30 seconds

// Read at call time, because dotenv loads after this module is imported
const settings = () => ({
  host: (process.env.OLLAMA_HOST || 'http://localhost:11434').replace(/\/+$/, ''),
  model: process.env.DEFAULT_MODEL || 'llama3.2',
  replyTimeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS) || DEFAULT_REPLY_TIMEOUT_MS,
});

/** Throws AiOfflineError unless Ollama is up and has the configured model. */
export async function requireOllama(): Promise<void> {
  const { host, model } = settings();
  let installed: string[];
  try {
    const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json() as { models?: Array<{ name: string }> };
    installed = (data.models ?? []).map(m => m.name);
  } catch {
    throw new AiOfflineError(`Ollama is not reachable at ${host}`);
  }
  // "llama3.2" and "llama3.2:latest" are the same model
  const wanted = model.includes(':') ? model : `${model}:latest`;
  if (!installed.includes(wanted)) {
    throw new AiOfflineError(`Ollama is running but model "${model}" is not installed. Run: ollama pull ${model}`);
  }
}

export async function isOllamaOnline(): Promise<boolean> {
  try { await requireOllama(); return true; } catch { return false; }
}

/** Sends a chat and returns the reply. Throws if Ollama is off, times out or returns nothing. */
export async function askOllama(messages: ChatMessage[]): Promise<string> {
  await requireOllama();
  const { host, model, replyTimeoutMs } = settings();
  const res = await fetch(`${host}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, messages }),
    signal: AbortSignal.timeout(replyTimeoutMs),
  });
  if (!res.ok) throw new Error(`Ollama returned ${res.status}`);
  const data = await res.json() as { message?: { content?: string } };
  const reply = data.message?.content?.trim();
  if (!reply) throw new Error('Ollama returned an empty reply');
  return reply;
}

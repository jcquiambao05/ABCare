import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleHelp, Search, Send } from 'lucide-react';
import { FAQ_DATA } from '../data/faq';
import { api } from '../lib/api';
import type { Message } from '../types/index';
import { Button, Card, EmptyState, IconButton, Input, Notice, Spinner, StatusPill, Tabs } from './ui';

const QUICK_QUESTIONS = [
  'How do I add a patient to the queue?',
  'What does the verified badge mean?',
  'How do I schedule a follow-up appointment?',
];

function Faq() {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const found = FAQ_DATA
    .map(c => ({ ...c, items: c.items.filter(i => `${i.q} ${i.a}`.toLowerCase().includes(query)) }))
    .filter(c => c.items.length);
  return (
    <>
      <div className="relative border-b border-border px-5 py-3">
        <Search aria-hidden className="absolute left-8 top-1/2 z-10 size-4 -translate-y-1/2 text-text-muted" />
        <Input aria-label="Search questions" placeholder="Search questions" value={search} onChange={e => setSearch(e.target.value)} inputClassName="pl-9" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {!found.length ? <EmptyState icon={CircleHelp} title="No questions match" action={<Button onClick={() => setSearch('')}>Clear search</Button>} /> : found.map(c => (
          <section key={c.category} className="mb-5 last:mb-0">
            <h2 className="mb-2 text-13 font-semibold text-text-2">{c.category}</h2>
            <div className="rounded-panel border border-border">
              {c.items.map(i => (
                <details key={i.q} className="group border-b border-border-subtle last:border-b-0">
                  <summary className="flex cursor-pointer list-none items-center gap-3 rounded-panel px-4 py-3 font-medium transition-colors duration-150 ease-out hover:bg-bg focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{i.q}</span>
                    <ChevronDown aria-hidden className="size-4 shrink-0 text-text-muted transition-transform duration-150 group-open:rotate-180" />
                  </summary>
                  <p className="px-4 pb-4 text-text-2">{i.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export default function ChatPage({ token }: { token: string }) {
  const [tab, setTab] = useState<'chat' | 'faq'>('chat');
  const [online, setOnline] = useState<boolean | null>(null); // null while checking
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: 'Hello. I can help you with patient records, the queue, procedures, prescriptions and how to use this system. How can I help?' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const started = messages.length > 1;
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (started) endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy, started]);

  // Asks the server if the local AI (Ollama) is running
  const checkAi = useCallback(() => {
    api('/api/ai/status', {}, token).then(d => setOnline(d.online === true)).catch(() => setOnline(false));
  }, [token]);
  useEffect(() => { checkAi(); }, [checkAi]);

  // Without the AI the FAQ opens, unless a chat is already going on
  useEffect(() => { if (online === false && !started) setTab('faq'); }, [online, started]);

  const send = async (question = input) => {
    const text = question.trim();
    if (!text || busy || online === false) return;
    const history = messages.map(m => ({ role: m.role, parts: [{ text: m.text }] }));
    setMessages(m => [...m, { role: 'user', text }]);
    setInput('');
    setBusy(true);
    try {
      const data = await api('/api/chat', { method: 'POST', body: JSON.stringify({ message: text, history }) }, token);
      setMessages(m => [...m, { role: 'model', text: data.text }]);
    } catch {
      setMessages(m => [...m, { role: 'model', text: 'The assistant could not answer. Try again, or look in the FAQ tab.' }]);
      checkAi();
    } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4 md:p-6">
      <div className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="text-24 font-semibold">Assistant</h1>
          <span role="status" className="mr-auto">
            <StatusPill tone={online ? 'success' : 'neutral'}>{online === null ? 'Checking the AI' : online ? 'AI on' : 'AI off'}</StatusPill>
          </span>
          <Tabs label="Help" value={tab} onChange={t => { setTab(t); if (t === 'chat') checkAi(); }} items={[{ id: 'chat', label: 'Chat' }, { id: 'faq', label: 'FAQ' }]} />
        </div>

        <Card className="flex min-h-0 flex-1 flex-col">
          {tab === 'faq' ? <Faq /> : <>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
              {online === false && (
                <Notice tone="warning" action={<Button size="sm" onClick={() => setTab('faq')}>Open FAQ</Button>}>
                  Chat is off because the local AI (Ollama) is not running. The rest of the app works normally.
                </Notice>
              )}
              <div role="log" aria-label="Conversation" className="flex flex-col gap-3">
                {messages.map((m, i) => (
                  <p key={i} className={`max-w-[80%] whitespace-pre-wrap break-words rounded-card px-4 py-2.5 ${m.role === 'user' ? 'self-end bg-accent text-on-accent' : 'self-start border border-border bg-bg'}`}>
                    <span className="sr-only">{m.role === 'user' ? 'You: ' : 'Assistant: '}</span>{m.text}
                  </p>
                ))}
                {busy && <p className="flex items-center gap-2 text-13 text-text-muted"><Spinner /> Writing an answer</p>}
              </div>
              <div ref={endRef} />
              {!started && online && (
                <div className="mt-auto flex flex-wrap gap-2">
                  {QUICK_QUESTIONS.map(q => <Button key={q} size="sm" onClick={() => send(q)}>{q}</Button>)}
                </div>
              )}
            </div>
            <form className="flex gap-2 border-t border-border px-5 py-3" onSubmit={e => { e.preventDefault(); send(); }}>
              <Input aria-label="Your question" className="flex-1" value={input} onChange={e => setInput(e.target.value)} disabled={busy || online === false}
                placeholder={online === false ? 'Chat is off' : 'Ask about patients, the queue or this app'} />
              <IconButton type="submit" variant="primary" label="Send" disabled={busy || online === false || !input.trim()}><Send /></IconButton>
            </form>
          </>}
        </Card>
      </div>
    </div>
  );
}

import { useState, useRef, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import {
  Bot,
  X,
  Send,
  Sparkles,
  Loader2,
  Leaf,
  Minimize2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

const QUICK_PROMPTS = {
  donor: [
    'How should I wipe my old laptop before donation?',
    'Is a laptop with a swollen battery safe for pickup?',
    'Should I donate a 2016 smartphone or recycle it?',
  ],
  ngo: [
    'Give me a 5-point laptop refurbishment diagnostic checklist',
    'How do I write a transparent repairSummary for buyers?',
    'When should an old monitor be recycled instead of repaired?',
  ],
  customer: [
    'Is 8GB RAM + 256GB SSD good enough for coding?',
    'How much CO2 does buying a refurbished laptop save?',
    'What should I check in an NGO repair summary?',
  ],
  admin: [
    'What criteria should we check before verifying an NGO?',
    'How do we improve donation-to-refurbishment conversion?',
  ],
  guest: [
    'How does the EcoLoop circular e-waste workflow work?',
    'What electronics can I donate on EcoLoop?',
  ],
};

export default function EcoAssistant() {
  const { role, userProfile } = useAuth();
  const location = useLocation();
  const activeRole = role || 'guest';

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      sender: 'bot',
      text: `Hi! I'm **EcoAssistant**, powered by Gemini AI. I'm tuned for your **${activeRole.toUpperCase()}** view. Ask me about e-waste triage, diagnostics, or refurbished device specs!`,
    },
  ]);

  const scrollRef = useRef(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [
          {
            id: 'welcome',
            sender: 'bot',
            text: `Hi${
              userProfile?.name ? ` ${userProfile.name.split(' ')[0]}` : ''
            }! I'm **EcoAssistant** (${activeRole.toUpperCase()} mode). Ask me anything about e-waste triage, NGO refurbishment, or marketplace devices.`,
          },
        ];
      }
      return prev;
    });
  }, [activeRole, userProfile?.name]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const sendMessage = async (textToSend) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || isLoading) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await axios.post(`${API_BASE}/api/ai/chat`, {
        message: trimmed,
        userRole: activeRole,
        context: {
          currentPage: location.pathname,
          userName: userProfile?.name || 'Visitor',
          isVerifiedNgo: role === 'ngo' ? Boolean(userProfile?.isVerified) : undefined,
        },
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: response.data.reply,
        },
      ]);
    } catch (err) {
      const errMsg =
        err.response?.data?.hint ||
        err.response?.data?.error ||
        'Could not reach EcoLoop AI backend. Ensure the Express server is running on port 5000.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'bot',
          isError: true,
          text: errMsg,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage();
  };

  const starters = QUICK_PROMPTS[activeRole] || QUICK_PROMPTS.guest;

  if (location.pathname.startsWith('/admin')) {
    return null;
  }

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {/* Chat Window */}
      {isOpen && (
        <div className="mb-3 flex h-[480px] w-[350px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:w-[390px]">
          {/* Header */}
          <div className="flex items-center justify-between bg-eco-emerald px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                <Bot className="h-5 w-5 text-emerald-200" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold">EcoAssistant</h3>
                  <span className="rounded-full bg-eco-mint/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-100">
                    {activeRole}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100/80">
                  Gemini-powered circular tech guide
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-1 text-emerald-100 transition hover:bg-white/15 hover:text-white"
              aria-label="Minimize EcoAssistant"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3.5"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.sender === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                    msg.sender === 'user'
                      ? 'rounded-br-sm bg-eco-emerald text-white'
                      : msg.isError
                      ? 'rounded-bl-sm border border-amber-200 bg-amber-50 text-amber-900'
                      : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500 shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-eco-mint" />
                  Thinking with Gemini...
                </div>
              </div>
            )}

            {/* Quick Starter Chips */}
            {messages.length <= 2 && !isLoading && (
              <div className="pt-1">
                <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Sparkles className="h-3 w-3 text-eco-mint" />
                  Suggested for {activeRole}s:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {starters.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-left text-[11px] font-medium text-eco-emerald transition hover:bg-emerald-100"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask EcoAssistant (${activeRole})...`}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-eco-emerald text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Pill */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="group flex items-center gap-2.5 rounded-full bg-eco-emerald px-4 py-3 text-white shadow-lg shadow-emerald-900/25 transition hover:scale-[1.02] hover:bg-emerald-900"
        aria-label="Toggle EcoAssistant AI"
      >
        {isOpen ? (
          <X className="h-5 w-5 text-emerald-200" />
        ) : (
          <Leaf className="h-5 w-5 text-emerald-300" />
        )}
        <span className="text-sm font-semibold tracking-tight">
          {isOpen ? 'Close AI' : 'EcoAssistant AI'}
        </span>
      </button>
    </div>
  );
}

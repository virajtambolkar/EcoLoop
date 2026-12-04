import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bot,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../../firebase/config';
import { useAuth } from '../../context/AuthContext';
import { useIsland } from '../motion/IslandContext';
import Magnetic from '../motion/Magnetic';
import {
  computeAdminStats,
  fetchAdminAnalyticsSource,
} from '../../utils/adminStats';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

const QUICK_ACTIONS = [
  {
    label: 'Generate Executive Summary',
    prompt:
      'Generate a concise executive summary of EcoLoop platform health, circular impact, NGO network status, and marketplace revenue using the live snapshot.',
  },
  {
    label: 'Find Operational Bottlenecks',
    prompt:
      'Identify current operational bottlenecks from the live snapshot, specifically flagging stalled pickups (>48h), pending NGO verifications, and pipeline backlogs.',
  },
  {
    label: 'Review NGO Performance',
    prompt:
      'Review NGO network performance from the snapshot, comparing verified vs pending NGOs, pickup claims, refurbishment output, and turnaround efficiency.',
  },
  {
    label: 'Draft NGO Follow-up Notice',
    prompt:
      'Draft a short, professional reminder notice to partner NGOs regarding pending pickups or stalled e-waste collections based on the current snapshot.',
  },
];

const INITIAL_MESSAGE = {
  id: 'welcome-admin-ai',
  sender: 'bot',
  text: 'Hello Admin! I am your **EcoLoop Operations Analyst**. Toggle sync is live—ask me for an executive summary, bottleneck alerts, NGO reviews, or pickup follow-up drafts.',
};

function renderInlineFormatting(text) {
  const tokens = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-eco-emerald"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedMarkdown({ text }) {
  const lines = String(text || '').split(/\r?\n/);
  const blocks = [];
  let listItems = [];
  let listType = null;

  const flushList = (keyPrefix) => {
    if (listItems.length === 0) return;
    if (listType === 'ol') {
      blocks.push(
        <ol
          key={`${keyPrefix}-ol`}
          className="my-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-700"
        >
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="my-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-700"
        >
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`b-${idx}`);
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listType && listType !== 'ul') flushList(`b-${idx}`);
      listType = 'ul';
      listItems.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listType && listType !== 'ol') flushList(`b-${idx}`);
      listType = 'ol';
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(`b-${idx}`);

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <p
          key={`h-${idx}`}
          className="mt-2 text-xs font-extrabold uppercase tracking-wide text-eco-emerald first:mt-0"
        >
          {renderInlineFormatting(headingMatch[1])}
        </p>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className="my-1 text-xs leading-relaxed text-slate-700">
        {renderInlineFormatting(line)}
      </p>
    );
  });

  flushList('end');

  return <div className="space-y-0.5">{blocks}</div>;
}

function buildSnapshotPayload(source) {
  const statsAll = computeAdminStats(source, 'ALL');
  const stats30d = computeAdminStats(source, '30D');

  const pendingNgoDetails = (source?.users || [])
    .filter((u) => u.role === 'ngo' && !u.isVerified)
    .slice(0, 10)
    .map((u) => ({
      name: u.name || 'Unnamed NGO',
      email: u.email || '',
      address: u.address || '',
    }));

  const stalledDonationDetails = statsAll.operations.ongoingDonations
    .filter((d) => d.isStalled)
    .slice(0, 10)
    .map((d) => ({
      deviceName: d.deviceName || 'Device',
      category: d.category || 'Other',
      donorName: d.donorName || 'Donor',
      ageHours: d.ageHours,
    }));

  return {
    scope: 'All-Time Platform Snapshot (with 30D comparison)',
    kpis: {
      totalDonations: statsAll.pipeline.totalDonations,
      last30DaysDonations: stats30d.pipeline.totalDonations,
      activeOngoingPickups: statsAll.pipeline.activeCount,
      completedDonations: statsAll.pipeline.completedCount,
      stalledPickupsOver48h: statsAll.pipeline.stalledPickups,
      circularDiversionRatePercent: statsAll.impact.circularDiversionRate,
      estimatedDivertedKg: statsAll.impact.divertedKg,
      estimatedCo2SavedKg: statsAll.impact.co2SavedKg,
      totalReuseRevenueINR: statsAll.marketplace.totalRevenue,
      totalOrders: statsAll.marketplace.totalOrders,
      avgOrderValueINR: statsAll.marketplace.avgOrderValue,
      sellThroughRatePercent: statsAll.marketplace.sellThroughRate,
      totalNgos: statsAll.ngoNetwork.totalNgos,
      verifiedNgos: statsAll.ngoNetwork.verifiedNgos,
      pendingNgos: statsAll.ngoNetwork.pendingNgos,
      avgPickupTurnaroundHours: statsAll.ngoNetwork.avgPickupHours,
      avgRefurbishTurnaroundHours: statsAll.ngoNetwork.avgRefurbishHours,
    },
    pipelineCounts: {
      pending: statsAll.pipeline.pending,
      accepted: statsAll.pipeline.accepted,
      picked_up: statsAll.pipeline.picked_up,
      refurbished: statsAll.pipeline.refurbished,
      recycled: statsAll.pipeline.recycled,
    },
    categoryBreakdown: statsAll.charts.categoryDistribution,
    ngoLeaderboard: statsAll.charts.ngoLeaderboard,
    pendingNgoDetails,
    stalledDonationDetails,
    recentRefurbishAuditsCount: statsAll.operations.recentRefurbishAudits.length,
    recentOrdersSummary: statsAll.operations.recentOrders.slice(0, 5).map((o) => ({
      itemTitle: o.itemTitle,
      amountINR: o.amount,
      status: o.status,
    })),
  };
}

export default function AdminAIDrawer({ isOpen, onClose }) {
  const { firebaseUser } = useAuth();
  const { notify } = useIsland();

  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [bannerAlert, setBannerAlert] = useState('');

  const scrollRef = useRef(null);

  const syncLiveMetrics = useCallback(async (announce = false) => {
    setSyncing(true);
    try {
      const source = await fetchAdminAnalyticsSource();
      const built = buildSnapshotPayload(source);
      setSnapshot(built);
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      setBannerAlert('');
      if (announce) {
        notify({
          title: 'AI synced live stats',
          subtitle: `${built.kpis.pendingNgos} pending NGOs • ${built.kpis.stalledPickupsOver48h} stalled pickups`,
          type: 'ai',
        });
      }
      return built;
    } catch (err) {
      console.error('[AdminAIDrawer] Sync error:', err);
      setBannerAlert(
        err.message || 'Could not sync live Firestore metrics for AI context.'
      );
      return null;
    } finally {
      setSyncing(false);
    }
  }, [notify]);

  useEffect(() => {
    if (isOpen && !snapshot && !syncing) {
      syncLiveMetrics();
    }
  }, [isOpen, snapshot, syncing, syncLiveMetrics]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSending, isOpen]);

  const sendMessage = async (textOverride) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || isSending) return;

    const userMsg = {
      id: `admin-u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };

    const priorHistory = messages
      .filter((m) => m.id !== INITIAL_MESSAGE.id && !m.isError)
      .slice(-6)
      .map((m) => ({ sender: m.sender, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBannerAlert('');
    setIsSending(true);

    try {
      const activeUser = auth?.currentUser || firebaseUser;
      if (!activeUser) {
        throw new Error('Administrator authentication session is missing.');
      }
      const token = await activeUser.getIdToken();
      const activeSnapshot = snapshot || (await syncLiveMetrics());

      const response = await axios.post(
        `${API_BASE}/api/ai/admin-chat`,
        {
          message: trimmed,
          history: priorHistory,
          statsSnapshot: activeSnapshot,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `admin-b-${Date.now()}`,
          sender: 'bot',
          text: response.data.reply,
        },
      ]);
    } catch (err) {
      const status = err.response?.status;
      const errText =
        err.response?.data?.hint ||
        err.response?.data?.error ||
        err.message ||
        'Could not reach Admin AI Copilot backend.';

      if (status === 429 || status === 503) {
        setBannerAlert(errText);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `admin-e-${Date.now()}`,
          sender: 'bot',
          isError: true,
          text: errText,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage();
  };

  const handleClearChat = () => {
    setMessages([INITIAL_MESSAGE]);
    setBannerAlert('');
  };

  const kpis = snapshot?.kpis;

  return (
    <>
      {/* Subtle Glass Backdrop Isolation on Mobile / Tablet */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="admin-ai-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-slate-950/20 backdrop-blur-[2px] xl:hidden"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      <motion.aside
        aria-hidden={!isOpen}
        aria-label="Admin AI Copilot Drawer"
        initial={false}
        animate={{ x: isOpen ? 0 : '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.85 }}
        className={`fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-white/40 bg-white/95 shadow-2xl backdrop-blur-xl sm:w-[420px] ${
          isOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
      {/* Header */}
      <div className="flex items-center justify-between bg-eco-emerald px-4 py-3.5 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
            <Bot className="h-5 w-5 text-emerald-200" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold tracking-tight">
                Admin AI Copilot
              </h2>
              <span className="rounded-full bg-eco-mint/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                ADMIN
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/80">
              Operations &amp; circular telemetry analyst
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleClearChat}
            title="Clear chat"
            aria-label="Clear chat"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-emerald-100 transition hover:bg-white/15 hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Admin AI Copilot"
            aria-label="Close Admin AI Copilot"
            className="rounded-lg p-1.5 text-emerald-100 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live Context Banner */}
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
              Pending NGOs: {kpis ? kpis.pendingNgos : '—'}
            </span>
            <span className="rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 font-bold text-red-700">
              Stalled (&gt;48h): {kpis ? kpis.stalledPickupsOver48h : '—'}
            </span>
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-eco-emerald">
              Diversion: {kpis ? `${kpis.circularDiversionRatePercent}%` : '—'}
            </span>
          </div>

          <Magnetic maxOffset={4}>
            <button
              type="button"
              onClick={() => syncLiveMetrics(true)}
              disabled={syncing}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
              Sync Live Data
            </button>
          </Magnetic>
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          {syncing
            ? 'Syncing live Firestore snapshot...'
            : lastSyncedAt
            ? `Grounded on live Firestore snapshot • Synced at ${lastSyncedAt}`
            : 'Snapshot not synced yet'}
        </p>
      </div>

      {/* Rate-limit / Config Fallback Banner */}
      {bannerAlert && (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span className="leading-snug">{bannerAlert}</span>
        </div>
      )}

      {/* Messages Area */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${
              msg.sender === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            {msg.sender === 'user' ? (
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-eco-emerald px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-sm">
                {msg.text}
              </div>
            ) : msg.isError ? (
              <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 shadow-sm">
                {msg.text}
              </div>
            ) : (
              <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-slate-800 shadow-sm">
                <FormattedMarkdown text={msg.text} />
              </div>
            )}
          </div>
        ))}

        {isSending && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500 shadow-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-eco-mint" />
              Analyzing live metrics with Gemini...
            </div>
          </div>
        )}
      </div>

      {/* One-Click Admin Quick Actions */}
      <div className="border-t border-slate-200 bg-white px-3.5 pt-2.5 pb-1.5">
        <p className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <Sparkles className="h-3 w-3 text-eco-mint" />
          Admin Quick Actions
        </p>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.label}
              type="button"
              disabled={isSending}
              onClick={() => sendMessage(action.prompt)}
              className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-left text-[11px] font-semibold text-eco-emerald transition hover:bg-emerald-100 disabled:opacity-50"
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-100 bg-white p-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Admin Copilot about NGOs, pickups, revenue..."
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-eco-mint focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || isSending}
          aria-label="Send message to Admin AI Copilot"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-eco-emerald text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
      </motion.aside>
    </>
  );
}

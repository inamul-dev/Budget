import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  X,
  AlertTriangle,
  MessageSquare,
  Loader2,
  Lightbulb,
  AlertOctagon,
  RotateCw,
  Bot,
  SendHorizontal,
  Copy,
  Check,
  AlertCircle,
  Lock,
  PowerOff,
} from 'lucide-react';
import {
  AIAdvisorResponse,
  CategoryLimit,
  Currency,
  LifeMilestone,
  Transaction,
} from '../types';
import { formatCurrency } from '../utils/formatters';
import { buildSummarizedAIDataset } from '../utils/aiSummary';
import { sanitizePlainText } from '../utils/sanitize';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface AIAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  currency: Currency;
  usdToInrRate: number;
  categoryLimits: CategoryLimit[];
  transactions: Transaction[];
  initialMode?: 'ask' | 'review';
  lifeMilestones?: LifeMilestone[];
  monthlyIncome?: number;
  aiEnabled?: boolean;
  onOptOutAI?: () => void;
}

const DEFAULT_SUGGESTION_PROMPTS = [
  'How is my spending pace this month?',
  'Can I afford a big purchase right now?',
  'Which spending categories need tightening first?',
  'How much emergency fund should I keep?',
];

const FINANCIAL_DISCLAIMER = 'This is not financial advice.';

const AIDisclaimerNote: React.FC = () => (
  <p className="mt-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-600 flex items-center gap-1.5">
    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
    <span>{FINANCIAL_DISCLAIMER}</span>
  </p>
);

async function parseErrorResult(response: Response): Promise<{ unavailable: boolean; message: string }> {
  try {
    const data = await response.json();
    const isUnavail =
      response.status === 503 || data?.code === 'AI_UNAVAILABLE';
    const msg =
      typeof data?.message === 'string' && data.message.trim()
        ? data.message.trim()
        : isUnavail
        ? 'Insights unavailable right now because the AI service is not configured.'
        : `Unable to reach AI Insights (HTTP ${response.status}).`;
    return { unavailable: isUnavail, message: msg };
  } catch {
    if (response.status === 503) {
      return {
        unavailable: true,
        message: 'Insights unavailable right now because the AI service is not configured.',
      };
    }
    if (response.status === 429) {
      return {
        unavailable: false,
        message: 'Too many AI requests right now. Please wait a minute and try again.',
      };
    }
    return {
      unavailable: false,
      message: `Unable to reach AI Insights (HTTP ${response.status}). Please try again later.`,
    };
  }
}

export const AIAssistantModal: React.FC<AIAssistantModalProps> = ({
  isOpen,
  onClose,
  currency,
  usdToInrRate,
  categoryLimits,
  transactions,
  initialMode = 'ask',
  lifeMilestones = [],
  monthlyIncome = 0,
  aiEnabled = true,
  onOptOutAI,
}) => {
  const [activeTab, setActiveTab] = useState<'ask' | 'review'>(initialMode);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialMode);
    }
  }, [isOpen, initialMode]);

  // Ask Tab States
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi! I am your BudgetPal AI Insights guide.

I look only at your summarized category totals and spending trends (never raw transaction rows) to answer questions about your spending, affordability, and savings goals.

Ask a question below or pick a quick topic to start.`,
      timestamp: 'Ready',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatUnavailable, setChatUnavailable] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Monthly Review Tab States
  const [loadingReview, setLoadingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewUnavailable, setReviewUnavailable] = useState(false);
  const [reviewResult, setReviewResult] = useState<AIAdvisorResponse | null>(null);

  useEffect(() => {
    if (activeTab === 'ask') {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, activeTab, loadingChat]);

  const summarizedDataset = useMemo(
    () =>
      buildSummarizedAIDataset({
        currency,
        transactions,
        categoryLimits,
        lifeMilestones,
        monthlyIncomeFallback: monthlyIncome,
        usdToInrRate,
      }),
    [currency, transactions, categoryLimits, lifeMilestones, monthlyIncome, usdToInrRate]
  );

  // Automatically load Monthly Review when switching to that tab if not loaded yet
  useEffect(() => {
    if (
      isOpen &&
      aiEnabled &&
      activeTab === 'review' &&
      !reviewResult &&
      !loadingReview &&
      !reviewError &&
      !reviewUnavailable
    ) {
      void handleGenerateReview();
    }
  }, [isOpen, aiEnabled, activeTab]);

  if (!isOpen) return null;

  const handleSendChatMessage = async (presetText?: string) => {
    const cleanMessage = sanitizePlainText(presetText || chatInput, 600);
    if (!cleanMessage || loadingChat) return;

    setChatError(null);
    setChatUnavailable(false);
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: cleanMessage,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    if (!presetText) setChatInput('');
    setLoadingChat(true);

    try {
      const historyPayload = chatMessages
        .filter((m) => m.id !== 'welcome')
        .slice(-6)
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          text: sanitizePlainText(m.text, 600),
        }));

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanMessage,
          history: historyPayload,
          context: summarizedDataset,
        }),
      });

      if (!response.ok) {
        const parsed = await parseErrorResult(response);
        setChatUnavailable(parsed.unavailable);
        setChatError(parsed.message);
        return;
      }

      const data = await response.json();
      if (data.success && data.reply) {
        const assistantMsg: ChatMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: sanitizePlainText(data.reply, 4000) || data.reply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setChatMessages((prev) => [...prev, assistantMsg]);
      } else {
        setChatError(data.message || 'No response returned from AI Insights.');
      }
    } catch {
      setChatError('Network error while contacting AI Insights. Please check your connection and retry.');
    } finally {
      setLoadingChat(false);
    }
  };

  async function handleGenerateReview() {
    setLoadingReview(true);
    setReviewError(null);
    setReviewUnavailable(false);

    try {
      const response = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(summarizedDataset),
      });

      if (!response.ok) {
        const parsed = await parseErrorResult(response);
        setReviewUnavailable(parsed.unavailable);
        setReviewError(parsed.message);
        return;
      }

      const json = await response.json();
      if (json.success && json.data) {
        setReviewResult(json.data);
      } else {
        setReviewError(json.message || 'Unable to generate your monthly review right now.');
      }
    } catch {
      setReviewError('Network error while generating your monthly review. Please retry.');
    } finally {
      setLoadingReview(false);
    }
  }

  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(`${text}\n\n${FINANCIAL_DISCLAIMER}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      id="ai-insights-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-insights-title"
    >
      <div
        id="ai-insights-modal-content"
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="ai-insights-title" className="font-bold text-base font-outfit">
                AI Insights
              </h2>
              <p className="text-xs text-slate-200 truncate">
                Summarized spending totals only · {FINANCIAL_DISCLAIMER}
              </p>
            </div>
          </div>

          <button
            id="btn-close-ai-modal"
            type="button"
            onClick={onClose}
            aria-label="Close AI Insights"
            className="btn-soft p-2 rounded-xl hover:bg-white/10 text-slate-200 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Two Tabs: Ask | Monthly review */}
        <div
          role="tablist"
          aria-label="AI Insights sections"
          className="px-4 sm:px-6 pt-3 pb-0 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-1.5">
            <button
              id="tab-ai-ask"
              type="button"
              role="tab"
              aria-selected={activeTab === 'ask'}
              onClick={() => setActiveTab('ask')}
              className={`px-3 sm:px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'ask'
                  ? 'border-emerald-700 text-emerald-900 bg-white rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ask</span>
            </button>

            <button
              id="tab-ai-review"
              type="button"
              role="tab"
              aria-selected={activeTab === 'review'}
              onClick={() => setActiveTab('review')}
              className={`px-3 sm:px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'review'
                  ? 'border-emerald-700 text-emerald-900 bg-white rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Monthly review</span>
            </button>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-600 pb-2">
            <Lock className="w-3 h-3" aria-hidden="true" />
            <span>No raw transactions sent</span>
          </span>
        </div>

        {/* Body */}
        {!aiEnabled ? (
          <div id="ai-opted-out-state" className="p-8 text-center space-y-3 flex-1">
            <PowerOff className="w-10 h-10 text-slate-400 mx-auto" />
            <h3 className="text-base font-bold text-slate-900">AI Insights are turned off</h3>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              You have opted out of AI Insights in your Profile &amp; Settings preferences. Re-enable Advice style anytime in Settings.
            </p>
          </div>
        ) : activeTab === 'ask' ? (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Chat Thread */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="whitespace-pre-line">{msg.text}</div>
                    {msg.role === 'assistant' && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" aria-hidden="true" />
                          <span>{FINANCIAL_DISCLAIMER}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg.text, msg.id)}
                          aria-label={copiedId === msg.id ? 'Copied insight text' : 'Copy insight text'}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer font-semibold"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loadingChat && (
                <div
                  id="ai-ask-loading"
                  role="status"
                  className="flex items-center gap-2 text-xs font-medium text-slate-600 px-3 py-2 bg-slate-50 rounded-xl border border-slate-200 w-fit"
                >
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  <span>Analyzing your summarized spending metrics...</span>
                </div>
              )}

              {chatUnavailable && (
                <div
                  id="ai-ask-unavailable"
                  role="status"
                  className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5"
                >
                  <AlertOctagon className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Insights unavailable</p>
                    <p className="text-amber-900 mt-0.5">{chatError}</p>
                  </div>
                </div>
              )}

              {chatError && !chatUnavailable && (
                <div
                  id="ai-ask-error"
                  role="alert"
                  className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{chatError}</span>
                </div>
              )}

              <div ref={chatBottomRef} />
            </div>

            {/* Starter Prompts + Input */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-2.5 shrink-0">
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_SUGGESTION_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={loadingChat}
                    onClick={() => void handleSendChatMessage(q)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 text-[11px] font-medium text-slate-700 transition cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChatMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  id="input-ai-ask"
                  aria-label="Ask AI Insights about your spending"
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about your spending, budget limits, or goals..."
                  maxLength={600}
                  className="flex-1 min-w-0 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
                />
                <button
                  id="btn-ai-ask-send"
                  type="submit"
                  disabled={loadingChat || !chatInput.trim()}
                  className="btn-cta px-3.5 sm:px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-600 disabled:text-white text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <span>Ask</span>
                  <SendHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* TAB 2: MONTHLY REVIEW */
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-slate-900">This Month&apos;s Summarized Metrics</p>
                <p className="text-slate-600 mt-0.5 font-mono-numbers">
                  Income: {formatCurrency(summarizedDataset.monthlyIncome, currency)} · Spent:{' '}
                  {formatCurrency(summarizedDataset.monthlySpent, currency)} · Savings Rate:{' '}
                  {summarizedDataset.savingsRate}%
                </p>
              </div>
              <button
                id="btn-refresh-monthly-review"
                type="button"
                disabled={loadingReview}
                onClick={() => void handleGenerateReview()}
                className="btn-lift px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className={`w-3.5 h-3.5 ${loadingReview ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh review</span>
              </button>
            </div>

            {loadingReview && (
              <div
                id="ai-review-loading"
                role="status"
                className="p-8 rounded-2xl border border-slate-200 bg-slate-50 text-center space-y-2.5"
              >
                <Loader2 className="w-7 h-7 animate-spin text-emerald-700 mx-auto" aria-hidden="true" />
                <p className="text-xs font-bold text-slate-800">Generating your monthly review...</p>
                <p className="text-[11px] text-slate-600">
                  Only aggregated category totals are shared with the server.
                </p>
              </div>
            )}

            {reviewUnavailable && !loadingReview && (
              <div
                id="ai-review-unavailable"
                role="status"
                className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2"
              >
                <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
                  <AlertOctagon className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>Insights unavailable</span>
                </div>
                <p className="text-xs text-amber-900">{reviewError}</p>
              </div>
            )}

            {reviewError && !reviewUnavailable && !loadingReview && (
              <div
                id="ai-review-error"
                role="alert"
                className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2 text-xs text-rose-800 font-semibold">
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" aria-hidden="true" />
                  <span>{reviewError}</span>
                </div>
                <button
                  id="btn-retry-ai-review"
                  type="button"
                  onClick={() => void handleGenerateReview()}
                  className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-xs font-bold text-rose-900 cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {reviewResult && !loadingReview && (
              <div id="ai-review-content" className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-emerald-800">{reviewResult.greeting}</p>
                  <h3 className="text-base font-black text-slate-900 mt-1 font-outfit">
                    {reviewResult.summaryHeadline}
                  </h3>
                </div>

                <div className="space-y-2.5">
                  {reviewResult.tips.map((tip, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                    >
                      <h4 className="text-xs font-bold text-slate-900">{tip.title}</h4>
                      <p className="text-xs text-slate-700 leading-relaxed">{tip.description}</p>
                    </div>
                  ))}
                </div>

                <p className="text-xs font-medium text-slate-700">{reviewResult.cheer}</p>
                <AIDisclaimerNote />
              </div>
            )}
          </div>
        )}

        {/* Footer: Disclaimer + Opt-Out Control */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 shrink-0">
          <span className="font-medium flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{FINANCIAL_DISCLAIMER}</span>
          </span>
          {onOptOutAI && aiEnabled && (
            <button
              id="btn-ai-opt-out"
              type="button"
              onClick={() => {
                onOptOutAI();
                onClose();
              }}
              className="font-bold text-slate-700 hover:text-rose-700 underline underline-offset-2 cursor-pointer"
            >
              Opt out of AI Insights
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

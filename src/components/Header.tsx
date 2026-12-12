import React, { useState, useEffect, useRef } from 'react';
import {
  Wallet,
  Sparkles,
  Upload,
  FileSpreadsheet,
  Plus,
  LogOut,
  User,
  ChevronDown,
  MoreHorizontal,
  Menu,
  X,
  Calendar,
  BarChart3,
  Compass,
  Settings,
  Bell,
  CheckCheck,
  Trash2,
  Landmark,
} from 'lucide-react';
import { Currency, AuthUser, ExchangeRateInfo, InAppNotification } from '../types';

interface HeaderProps {
  activeTab: 'monthly' | 'yearly' | 'life';
  setActiveTab: (tab: 'monthly' | 'yearly' | 'life') => void;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  exchangeRate: ExchangeRateInfo;
  onRetryExchangeRate?: () => void;
  onOpenAI: (mode?: 'ask' | 'review') => void;
  onOpenImport: () => void;
  onOpenAA?: () => void;
  onOpenReports: () => void;
  onOpenAddTransaction: () => void;
  hasOverage: boolean;
  currentUser?: AuthUser | null;
  onSignOut?: () => void;
  onOpenProfile?: () => void;
  aiEnabled?: boolean;
  notifications?: InAppNotification[];
  onMarkAllNotificationsRead?: () => void;
  onClearNotifications?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  currency,
  setCurrency,
  exchangeRate,
  onRetryExchangeRate,
  onOpenAI,
  onOpenImport,
  onOpenAA,
  onOpenReports,
  onOpenAddTransaction,
  hasOverage,
  currentUser,
  onSignOut,
  onOpenProfile,
  aiEnabled = true,
  notifications = [],
  onMarkAllNotificationsRead,
  onClearNotifications,
}) => {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const moreRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setIsMoreOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMoreOpen(false);
        setIsProfileMenuOpen(false);
        setIsNotifOpen(false);
        setIsMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const closeAllMenus = () => {
    setIsMoreOpen(false);
    setIsProfileMenuOpen(false);
    setIsNotifOpen(false);
    setIsMobileMenuOpen(false);
  };

  const formattedRateLabel = `1 USD = ₹${exchangeRate.rate.toFixed(2)} · Updated ${exchangeRate.date}`;

  return (
    <>
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo */}
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-700 flex items-center justify-center text-white shadow-sm shrink-0">
                <Wallet className="w-5 h-5" aria-hidden="true" />
              </div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900 font-outfit whitespace-nowrap">
                BudgetPal
              </span>
            </div>
            <span
              id="header-exchange-rate"
              title={`Source: ${exchangeRate.source}`}
              className="hidden lg:inline-block text-[11px] font-medium text-slate-600 font-mono-numbers pl-3 border-l border-slate-200 whitespace-nowrap"
            >
              {formattedRateLabel}
            </span>
          </div>

          {/* Desktop Controls (single line, no clipping) */}
          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            {/* Currency Toggle */}
            <div
              id="currency-switcher-container"
              className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-semibold shrink-0"
            >
              <button
                id="currency-btn-inr"
                type="button"
                onClick={() => setCurrency('INR')}
                className={`btn-soft px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  currency === 'INR'
                    ? 'bg-white text-emerald-800 shadow-xs font-bold'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <span>₹</span>
                <span>INR</span>
              </button>
              <button
                id="currency-btn-usd"
                type="button"
                onClick={() => setCurrency('USD')}
                className={`btn-soft px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  currency === 'USD'
                    ? 'bg-white text-emerald-800 shadow-xs font-bold'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <span>$</span>
                <span>USD</span>
              </button>
            </div>

            {/* AI Insights (hidden when AI advice is turned off) */}
            {aiEnabled && (
              <button
                id="btn-open-ai-friend"
                type="button"
                onClick={() => {
                  closeAllMenus();
                  onOpenAI('ask');
                }}
                className="group btn-lift relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-emerald-700 icon-pop shrink-0" aria-hidden="true" />
                <span>AI Insights</span>
                {hasOverage && (
                  <span
                    aria-label="Category limit alert"
                    className="w-2 h-2 rounded-full bg-amber-600 ring-2 ring-white shrink-0"
                  />
                )}
              </button>
            )}

            {/* Notifications Bell */}
            <div className="relative shrink-0" ref={notifRef}>
              <button
                id="btn-header-notifications"
                type="button"
                aria-label="Budget notifications"
                aria-expanded={isNotifOpen}
                onClick={() => {
                  setIsMoreOpen(false);
                  setIsProfileMenuOpen(false);
                  setIsNotifOpen((prev) => !prev);
                }}
                className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition cursor-pointer"
                title="Budget notifications"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    id="badge-unread-notifications"
                    className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-800 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white"
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <div
                  id="notifications-popover"
                  role="region"
                  aria-label="Monthly budget notifications"
                  className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 z-40 overflow-hidden text-xs"
                >
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      Notifications ({notifications.length})
                    </span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && onMarkAllNotificationsRead && (
                        <button
                          id="btn-mark-all-notifs-read"
                          type="button"
                          onClick={onMarkAllNotificationsRead}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mark read</span>
                        </button>
                      )}
                      {notifications.length > 0 && onClearNotifications && (
                        <button
                          id="btn-clear-notifs"
                          type="button"
                          onClick={onClearNotifications}
                          aria-label="Clear notifications"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-rose-700 cursor-pointer p-1"
                          title="Clear notifications"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="p-5 text-center text-slate-500 text-xs">
                      No budget notifications right now.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 space-y-1 ${
                            n.read ? 'bg-white' : 'bg-amber-50/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-bold ${
                                n.severity === 'danger' ? 'text-rose-700' : 'text-amber-800'
                              }`}
                            >
                              {n.title}
                            </span>
                            {!n.read && (
                              <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-700 leading-relaxed">
                            {n.message}
                          </p>
                          <span className="text-[10px] text-slate-600 block">
                            {n.monthKey} · One-time alert
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Primary CTA: Add Transaction */}
            <button
              id="btn-add-transaction-header"
              type="button"
              onClick={() => {
                closeAllMenus();
                onOpenAddTransaction();
              }}
              className="group btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm hover:shadow-md hover:shadow-emerald-700/25 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 icon-plus-spin shrink-0" aria-hidden="true" />
              <span>Add Transaction</span>
            </button>

            {/* More Dropdown (CSV & Statement Import, Reports) */}
            <div className="relative shrink-0" ref={moreRef}>
              <button
                id="btn-header-more"
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  setIsNotifOpen(false);
                  setIsMoreOpen((prev) => !prev);
                }}
                aria-expanded={isMoreOpen}
                aria-haspopup="menu"
                className="group btn-lift inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4 text-slate-600 shrink-0" />
                <span>More</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 shrink-0 ${
                    isMoreOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isMoreOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs"
                >
                  <button
                    id="btn-open-import"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeAllMenus();
                      onOpenImport();
                    }}
                    className="row-hover w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Import CSV / Statement</span>
                  </button>

                  {onOpenAA && (
                    <button
                      id="btn-open-aa"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeAllMenus();
                        onOpenAA();
                      }}
                      className="row-hover w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Landmark className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
                      <span>Connect your bank</span>
                    </button>
                  )}

                  <button
                    id="btn-open-export"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeAllMenus();
                      onOpenReports();
                    }}
                    className="row-hover w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Reports (CSV / Excel / PDF)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            {currentUser && (
              <div className="relative shrink-0 pl-2 border-l border-slate-200" ref={profileRef}>
                <button
                  id="btn-header-profile"
                  type="button"
                  onClick={() => {
                    setIsMoreOpen(false);
                    setIsNotifOpen(false);
                    setIsProfileMenuOpen((prev) => !prev);
                  }}
                  aria-expanded={isProfileMenuOpen}
                  aria-haspopup="menu"
                  className="btn-lift flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs transition whitespace-nowrap shrink-0 cursor-pointer group"
                  title={`Account menu (${currentUser.name})`}
                >
                  <div
                    className={`w-6 h-6 rounded-full ${
                      currentUser.avatarColor || 'bg-emerald-600'
                    } text-white font-bold flex items-center justify-center text-[10px] shrink-0`}
                  >
                    {currentUser.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt={`${currentUser.name} avatar`}
                        className="w-6 h-6 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        width="24"
                        height="24"
                      />
                    ) : (
                      currentUser.name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <span className="font-bold text-slate-800 truncate max-w-[100px] whitespace-nowrap">
                    {currentUser.name}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 shrink-0 ${
                      isProfileMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isProfileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs"
                  >
                    <div className="px-3.5 py-2 border-b border-slate-100">
                      <p className="font-bold text-slate-900 truncate">{currentUser.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                    </div>

                    {onOpenProfile && (
                      <button
                        id="btn-menu-open-profile"
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllMenus();
                          onOpenProfile();
                        }}
                        className="row-hover w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <User className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Profile &amp; Settings</span>
                      </button>
                    )}

                    {onSignOut && (
                      <button
                        id="btn-header-signout"
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllMenus();
                          onSignOut();
                        }}
                        className="row-hover w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-rose-700 hover:bg-rose-50 font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Sign Out</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile Hamburger Menu Button */}
          <div className="flex md:hidden items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-800 text-white text-[10px] font-black">
                {unreadCount} alert{unreadCount === 1 ? '' : 's'}
              </span>
            )}
            <button
              id="btn-mobile-menu-toggle"
              type="button"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              aria-expanded={isMobileMenuOpen}
              aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="btn-soft p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition cursor-pointer"
            >
              {isMobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Hamburger Drawer */}
        {isMobileMenuOpen && (
          <div
            id="mobile-nav-drawer"
            className="md:hidden fixed inset-x-0 top-16 bg-white border-b border-slate-200 shadow-2xl z-40 max-h-[calc(100vh-4rem)] overflow-y-auto p-3.5 sm:p-4 space-y-4"
          >
            {/* Views */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block px-1">
                Views
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('monthly');
                    closeAllMenus();
                  }}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${
                    activeTab === 'monthly'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-full">Monthly</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('yearly');
                    closeAllMenus();
                  }}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${
                    activeTab === 'yearly'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-full">Yearly</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('life');
                    closeAllMenus();
                  }}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${
                    activeTab === 'life'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-full">Life Roadmap</span>
                </button>
              </div>
            </div>

            {/* Currency + Exchange Rate */}
            <div className="space-y-1.5 px-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Currency</span>
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setCurrency('INR')}
                    className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                      currency === 'INR' ? 'bg-white text-emerald-800 font-bold shadow-xs' : 'text-slate-700'
                    }`}
                  >
                    ₹ INR
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrency('USD')}
                    className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                      currency === 'USD' ? 'bg-white text-emerald-800 font-bold shadow-xs' : 'text-slate-700'
                    }`}
                  >
                    $ USD
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-600 font-mono-numbers">{formattedRateLabel}</p>
                {exchangeRate.error && onRetryExchangeRate && (
                  <button
                    type="button"
                    onClick={onRetryExchangeRate}
                    className="text-[11px] font-bold text-amber-800 underline cursor-pointer"
                  >
                    Retry FX
                  </button>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden text-xs">
              {aiEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    onOpenAI('ask');
                  }}
                  className="w-full px-4 py-3 text-left flex items-center justify-between font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>AI Insights</span>
                  </span>
                  {hasOverage && (
                    <span className="text-[11px] font-bold text-amber-800">Alert</span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  closeAllMenus();
                  onOpenImport();
                }}
                className="w-full px-4 py-3 text-left flex items-center gap-2.5 font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Import CSV / Statement</span>
              </button>

              {onOpenAA && (
                <button
                  id="btn-mobile-open-aa"
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    onOpenAA();
                  }}
                  className="w-full px-4 py-3 text-left flex items-center gap-2.5 font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <Landmark className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
                  <span>Connect your bank</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  closeAllMenus();
                  onOpenReports();
                }}
                className="w-full px-4 py-3 text-left flex items-center gap-2.5 font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                <span>Reports (CSV / Excel / PDF)</span>
              </button>
            </div>

            {/* Profile & Sign Out */}
            {currentUser && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    onOpenProfile?.();
                  }}
                  className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
                >
                  <div
                    className={`w-8 h-8 rounded-full ${
                      currentUser.avatarColor || 'bg-emerald-700'
                    } text-white font-bold flex items-center justify-center text-xs shrink-0`}
                  >
                    {currentUser.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
                    <p className="text-[11px] text-slate-600 flex items-center gap-1">
                      <Settings className="w-3 h-3" aria-hidden="true" />
                      <span>Profile &amp; Settings</span>
                    </p>
                  </div>
                </button>

                {onSignOut && (
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      onSignOut();
                    }}
                    className="btn-danger px-3 py-2 rounded-xl bg-rose-50 text-rose-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Mobile Floating Add Button */}
      <button
        id="btn-mobile-floating-add"
        type="button"
        onClick={() => {
          closeAllMenus();
          onOpenAddTransaction();
        }}
        aria-label="Add Transaction"
        className="md:hidden fixed bottom-5 right-4 z-30 h-12 px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-lg shadow-emerald-700/30 flex items-center gap-2 whitespace-nowrap cursor-pointer btn-cta"
      >
        <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span>Add Transaction</span>
      </button>
    </>
  );
};

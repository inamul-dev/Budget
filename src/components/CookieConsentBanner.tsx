import React, { useState, useEffect } from 'react';
import { Check, Lock } from 'lucide-react';
import { trackEvent } from '../utils/analytics';

interface CookieConsentBannerProps {
  onOpenPrivacyPolicy: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({ onOpenPrivacyPolicy }) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('budgetpal_cookie_consent');
      if (!saved) {
        // Small delay so it smoothly appears
        const timer = setTimeout(() => setIsVisible(true), 800);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore
    }
  }, []);

  if (!isVisible) return null;

  const handleAcceptAll = () => {
    try {
      localStorage.setItem('budgetpal_cookie_consent', 'all');
      trackEvent('cookie_consent_accepted', { type: 'all' });
    } catch {
      // Ignore
    }
    setIsVisible(false);
  };

  const handleEssentialOnly = () => {
    try {
      localStorage.setItem('budgetpal_cookie_consent', 'essential');
      trackEvent('cookie_consent_essential', { type: 'essential' });
    } catch {
      // Ignore
    }
    setIsVisible(false);
  };

  return (
    <aside aria-label="Cookie consent banner" className="fixed bottom-0 inset-x-0 z-40 p-3 sm:p-4 pointer-events-none">
      <div className="max-w-4xl mx-auto bg-slate-900 border border-slate-800 text-white p-4 sm:p-5 rounded-2xl shadow-2xl pointer-events-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-in fade-in slide-in-from-bottom-5 duration-300">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-emerald-300">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-white font-outfit">Your Privacy &amp; Essential Storage</h4>
              <span className="text-[10px] bg-slate-800 text-emerald-300 font-extrabold px-2 py-0.5 rounded-md border border-slate-700">
                Zero Ad Trackers
              </span>
            </div>
            <p className="text-xs text-slate-200 max-w-2xl leading-relaxed">
              We store your transactions, category limits, and INR/USD currency selection locally on your device. We use zero third-party cross-site advertising cookies.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end shrink-0">
          <button
            type="button"
            onClick={onOpenPrivacyPolicy}
            className="btn-soft text-xs text-slate-200 hover:text-white underline underline-offset-4 px-2 py-1.5 transition cursor-pointer"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={handleEssentialOnly}
            className="btn-lift px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-600 transition cursor-pointer"
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={handleAcceptAll}
            className="group btn-cta px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5 icon-pop" aria-hidden="true" />
            <span>Accept All</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

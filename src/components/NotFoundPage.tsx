import React from 'react';
import { Home, Compass, Calendar, Wallet } from 'lucide-react';

interface NotFoundPageProps {
  onGoHome: () => void;
  onNavigateTab?: (tab: 'monthly' | 'yearly' | 'life') => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ onGoHome, onNavigateTab }) => {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-[75vh] flex items-center justify-center px-4 sm:px-6 lg:px-8 py-10 outline-none"
    >
      <div
        id="not-found-card"
        className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-xl p-5 sm:p-8 text-center space-y-6"
      >
        <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
          <Wallet className="w-8 h-8 text-slate-800" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <span className="inline-block text-xs font-black uppercase tracking-widest text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-md border border-emerald-200">
            Error 404 • Page Not Found
          </span>
          <h1 className="text-2xl font-black text-slate-900 font-outfit mt-2">
            Page Not Found
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            The page or financial record you are looking for does not exist, has been archived, or was moved.
          </p>
        </div>

        {/* Quick Links */}
        {onNavigateTab && (
          <div className="pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-2">
              Available Views
            </span>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('monthly');
                  onGoHome();
                }}
                className="group btn-lift p-2 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 hover:text-emerald-950 font-bold transition flex flex-col items-center gap-1 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-emerald-700 icon-pop" aria-hidden="true" />
                <span>Monthly</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('yearly');
                  onGoHome();
                }}
                className="group btn-lift p-2 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-800 hover:text-blue-950 font-bold transition flex flex-col items-center gap-1 cursor-pointer"
              >
                <Wallet className="w-4 h-4 text-blue-700 icon-pop" aria-hidden="true" />
                <span>Yearly</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('life');
                  onGoHome();
                }}
                className="group btn-lift p-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-400 text-slate-800 hover:text-slate-950 font-bold transition flex flex-col items-center gap-1 cursor-pointer"
              >
                <Compass className="w-4 h-4 text-slate-700 icon-pop" aria-hidden="true" />
                <span>Life</span>
              </button>
            </div>
          </div>
        )}

        {/* Clear Action Button */}
        <div>
          <button
            id="btn-404-home"
            type="button"
            onClick={onGoHome}
            className="group btn-cta w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-md hover:shadow-lg transition cursor-pointer flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4 icon-pop" aria-hidden="true" />
            <span>Return to Budget Dashboard</span>
          </button>
        </div>
      </div>
    </main>
  );
};

import React from 'react';

export const ChartSkeleton: React.FC<{ heightClass?: string; label?: string }> = ({
  heightClass = 'h-64',
  label = 'Loading chart...',
}) => (
  <div
    role="status"
    aria-label={label}
    className={`w-full ${heightClass} rounded-xl bg-slate-100 border border-slate-200/80 p-4 flex flex-col justify-between motion-safe:animate-pulse`}
  >
    <div className="flex items-center justify-between gap-3">
      <div className="h-3.5 w-32 bg-slate-200 rounded-md" />
      <div className="h-3.5 w-16 bg-slate-200 rounded-md" />
    </div>
    <div className="flex items-end gap-2 h-32 pt-4">
      <div className="flex-1 h-16 bg-slate-200 rounded-t-md" />
      <div className="flex-1 h-24 bg-slate-200 rounded-t-md" />
      <div className="flex-1 h-20 bg-slate-200 rounded-t-md" />
      <div className="flex-1 h-28 bg-slate-200 rounded-t-md" />
      <div className="flex-1 h-14 bg-slate-200 rounded-t-md" />
    </div>
    <span className="sr-only">{label}</span>
  </div>
);

export const DashboardSkeleton: React.FC<{ label?: string }> = ({
  label = 'Loading BudgetPal view...',
}) => (
  <div
    role="status"
    aria-label={label}
    className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 motion-safe:animate-pulse"
  >
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-7 w-48 bg-slate-200 rounded-lg" />
        <div className="h-4 w-64 max-w-full bg-slate-200 rounded-md" />
      </div>
      <div className="h-10 w-40 bg-slate-200 rounded-xl" />
    </div>

    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <div className="h-3.5 w-24 bg-slate-200 rounded-md" />
          <div className="h-7 w-36 bg-slate-200 rounded-lg" />
          <div className="h-2.5 w-full bg-slate-100 rounded-full" />
        </div>
      ))}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 h-64 flex flex-col justify-between">
        <div className="h-4 w-40 bg-slate-200 rounded-md" />
        <div className="h-44 w-full bg-slate-100 rounded-xl" />
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl p-5 h-64 flex flex-col justify-between">
        <div className="h-4 w-44 bg-slate-200 rounded-md" />
        <div className="h-44 w-full bg-slate-100 rounded-xl" />
      </div>
    </div>
    <span className="sr-only">{label}</span>
  </div>
);

export const ModalSkeleton: React.FC<{ label?: string }> = ({
  label = 'Loading dialog...',
}) => (
  <div
    role="status"
    aria-label={label}
    className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
  >
    <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 motion-safe:animate-pulse">
      <div className="h-5 w-44 bg-slate-200 rounded-md" />
      <div className="h-10 w-full bg-slate-100 rounded-xl" />
      <div className="h-10 w-full bg-slate-100 rounded-xl" />
      <div className="h-24 w-full bg-slate-100 rounded-xl" />
      <span className="sr-only">{label}</span>
    </div>
  </div>
);

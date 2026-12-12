import React from 'react';
import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { CalendarDays } from 'lucide-react';
import { Currency } from '../../types';
import { formatCurrency } from '../../utils/formatters';

interface ForecastPoint {
  day: number;
  actualBalance: number | null;
  projectedBalance: number | null;
  dailyExpense: number;
  scheduledNote?: string;
}

interface MonthlyForecastChartProps {
  trajectoryData: ForecastPoint[];
  yAxisDomain: [number, number] | ['auto', 'auto'];
  daysInMonth: number;
  hasEnoughData: boolean;
  projectedEndingBalance: number;
  dailyBurnRate: number;
  currency: Currency;
  monthName: string;
  year: number;
}

const MonthlyForecastChart: React.FC<MonthlyForecastChartProps> = ({
  trajectoryData,
  yAxisDomain,
  daysInMonth,
  hasEnoughData,
  projectedEndingBalance,
  dailyBurnRate,
  currency,
  monthName,
  year,
}) => {
  const ariaSummary = hasEnoughData
    ? `Cash flow forecast chart for ${monthName} ${year}. Projected month-end balance is ${formatCurrency(
        projectedEndingBalance,
        currency
      )} with a daily burn rate of ${formatCurrency(dailyBurnRate, currency)}.`
    : `Cash flow forecast chart for ${monthName} ${year}. Requires at least 7 days of logged transactions to project month-end balance.`;

  return (
    <div className="w-full h-64 sm:h-72 relative" role="img" aria-label={ariaSummary}>
      <p className="sr-only">{ariaSummary}</p>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={trajectoryData}
          margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="actualBalanceGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#059669" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#059669" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="day"
            tickLine={false}
            tick={{ fontSize: 11, fill: '#475569' }}
            tickFormatter={(d) => (d === 1 || d % 5 === 0 || d === daysInMonth ? `D${d}` : '')}
          />
          <YAxis
            domain={yAxisDomain}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: '#475569' }}
            tickFormatter={(val) => {
              const abs = Math.abs(val);
              const prefix = val < 0 ? '-' : '';
              const sym = currency === 'INR' ? '₹' : '$';
              if (abs >= 1000) return `${prefix}${sym}${Math.round(abs / 1000)}k`;
              return `${prefix}${sym}${Math.round(abs)}`;
            }}
          />
          <ReferenceLine y={0} stroke="#64748b" strokeDasharray="3 3" strokeWidth={1.5} />
          {hasEnoughData && (
            <RechartsTooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0].payload as ForecastPoint;
                  const hasActual = data.actualBalance !== null;
                  const bal = hasActual ? data.actualBalance! : data.projectedBalance ?? 0;
                  return (
                    <div className="bg-slate-900 text-white px-3.5 py-2.5 rounded-xl shadow-xl border border-slate-700 text-xs space-y-1.5 z-30">
                      <div className="flex items-center justify-between gap-4 font-bold pb-1 border-b border-slate-800">
                        <span>
                          {monthName} {data.day}, {year}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded font-extrabold ${
                            hasActual ? 'bg-emerald-900 text-emerald-200' : 'bg-sky-900 text-sky-200'
                          }`}
                        >
                          {hasActual ? 'Actual' : 'Forecast'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-200">
                          {hasActual ? 'Running Balance:' : 'Projected Balance:'}
                        </span>
                        <span
                          className={`font-black font-outfit text-sm ${
                            bal >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {formatCurrency(bal, currency)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-4 text-[11px] text-slate-300">
                        <span>Daily Spend:</span>
                        <span className="text-slate-100 font-medium">
                          {formatCurrency(data.dailyExpense, currency)}
                        </span>
                      </div>

                      {data.scheduledNote && (
                        <div className="pt-1 border-t border-slate-800 text-[11px] text-amber-300 flex items-center gap-1.5">
                          <CalendarDays className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Scheduled: {data.scheduledNote}</span>
                        </div>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="actualBalance"
            stroke="#059669"
            strokeWidth={2.5}
            fillOpacity={1}
            fill="url(#actualBalanceGrad)"
            name="Actual"
          />
          <Line
            type="monotone"
            dataKey="projectedBalance"
            stroke="#0284c7"
            strokeWidth={2.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={
              hasEnoughData ? { r: 5, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 } : false
            }
            name="Forecast"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

export default MonthlyForecastChart;

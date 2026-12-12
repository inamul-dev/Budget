import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { Currency } from '../../types';
import { formatCurrency } from '../../utils/formatters';

export interface LifeTrajectoryPoint {
  yearIndex: number;
  calendarYear: number;
  nominalNetWorth: number;
  realNetWorth: number;
}

interface LifeTrajectoryChartProps {
  series: LifeTrajectoryPoint[];
  horizonYears: number;
  currency: Currency;
  finalNominalNetWorth: number;
  finalRealNetWorth: number;
}

const LifeTrajectoryChart: React.FC<LifeTrajectoryChartProps> = ({
  series,
  horizonYears,
  currency,
  finalNominalNetWorth,
  finalRealNetWorth,
}) => {
  const ariaSummary = `Net worth trajectory chart from year 0 to year ${horizonYears}. Projected nominal net worth reaches ${formatCurrency(
    finalNominalNetWorth,
    currency
  )}, equal to ${formatCurrency(finalRealNetWorth, currency)} in today's purchasing power.`;

  return (
    <div className="h-72 w-full" role="img" aria-label={ariaSummary}>
      <p className="sr-only">{ariaSummary}</p>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="nominalGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="realGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          <XAxis dataKey="calendarYear" tick={{ fontSize: 11, fill: '#475569' }} />
          <YAxis
            tick={{ fontSize: 11, fill: '#475569' }}
            width={72}
            tickFormatter={(v) => formatCurrency(Number(v), currency)}
          />
          <RechartsTooltip
            formatter={(value: number | string | Array<number | string> | undefined, name: string | number | undefined) => [
              formatCurrency(Number(value || 0), currency),
              name === 'nominalNetWorth' ? 'Nominal Net Worth' : "Today's Purchasing Power",
            ]}
            labelFormatter={(label) => `Year ${label}`}
          />
          <Area
            type="monotone"
            dataKey="nominalNetWorth"
            stroke="#059669"
            strokeWidth={2.5}
            fill="url(#nominalGrad)"
          />
          <Area
            type="monotone"
            dataKey="realNetWorth"
            stroke="#4F46E5"
            strokeWidth={2}
            strokeDasharray="4 4"
            fill="url(#realGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default LifeTrajectoryChart;

import React from 'react';
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import { Currency } from '../../types';
import { formatCurrency } from '../../utils/formatters';

export interface MonthlyDonutCategoryItem {
  name: string;
  value: number;
  percentage: number;
  count: number;
  limit: number;
  isExceeded: boolean;
  color: string;
}

interface MonthlyDonutChartProps {
  data: MonthlyDonutCategoryItem[];
  currency: Currency;
  totalExpense: number;
  activeCategoryIndex: number | null;
  onActiveIndexChange: (index: number | null) => void;
  monthLabel: string;
}

const MonthlyDonutChart: React.FC<MonthlyDonutChartProps> = ({
  data,
  currency,
  totalExpense,
  activeCategoryIndex,
  onActiveIndexChange,
  monthLabel,
}) => {
  const activeCategory =
    activeCategoryIndex !== null && data[activeCategoryIndex] ? data[activeCategoryIndex] : null;

  const topCategoriesSummary = data
    .slice(0, 4)
    .map((item) => `${item.name} ${formatCurrency(item.value, currency)} (${item.percentage.toFixed(1)}%)`)
    .join(', ');

  const ariaSummary = `Expense distribution donut chart for ${monthLabel}. Total spent ${formatCurrency(
    totalExpense,
    currency
  )} across ${data.length} ${data.length === 1 ? 'category' : 'categories'}. ${
    topCategoriesSummary ? `Top categories: ${topCategoriesSummary}.` : ''
  }`;

  return (
    <div
      className="w-full max-w-[290px] h-[270px] relative flex items-center justify-center"
      role="img"
      aria-label={ariaSummary}
    >
      <p className="sr-only">{ariaSummary}</p>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <RechartsTooltip
            content={({ active, payload }) => {
              if (active && payload && payload.length) {
                const item = payload[0].payload as MonthlyDonutCategoryItem;
                return (
                  <div className="bg-slate-900 text-white px-3.5 py-2.5 rounded-xl shadow-xl border border-slate-700 text-xs space-y-1.5 z-30">
                    <div className="flex items-center gap-2 font-bold pb-1 border-b border-slate-800">
                      <span
                        className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-slate-100">{item.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-4 text-slate-200">
                      <span>Amount Spent:</span>
                      <span className="font-extrabold text-white font-outfit text-sm">
                        {formatCurrency(item.value, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 text-slate-300 text-[11px]">
                      <span>Category Share:</span>
                      <span className="font-semibold text-emerald-300">
                        {item.percentage.toFixed(1)}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 text-slate-300 text-[11px]">
                      <span>Transactions:</span>
                      <span className="font-semibold text-slate-100">{item.count}</span>
                    </div>
                    {item.limit > 0 && (
                      <div className="flex items-center justify-between gap-4 text-slate-300 text-[11px] pt-1 border-t border-slate-800">
                        <span>Monthly Limit:</span>
                        <span className={item.isExceeded ? 'font-bold text-rose-300' : 'text-slate-200'}>
                          {formatCurrency(item.limit, currency)} {item.isExceeded ? '(Exceeded)' : ''}
                        </span>
                      </div>
                    )}
                  </div>
                );
              }
              return null;
            }}
          />
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={68}
            outerRadius={104}
            paddingAngle={3}
            animationDuration={650}
            onMouseEnter={(_, index) => onActiveIndexChange(index)}
            onMouseLeave={() => onActiveIndexChange(null)}
          >
            {data.map((entry, index) => (
              <Cell
                key={`cell-${entry.name}`}
                fill={entry.color}
                stroke={activeCategoryIndex === index ? '#0f172a' : '#ffffff'}
                strokeWidth={activeCategoryIndex === index ? 3 : 1.5}
                style={{
                  cursor: 'pointer',
                  outline: 'none',
                  transition: 'all 0.2s ease',
                  filter:
                    activeCategoryIndex !== null && activeCategoryIndex !== index
                      ? 'opacity(0.4)'
                      : 'none',
                }}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>

      <div
        aria-hidden="true"
        className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none text-center px-4"
      >
        <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider truncate max-w-[130px]">
          {activeCategory ? activeCategory.name : 'Total Monthly Outflow'}
        </span>
        <span className="text-xl sm:text-2xl font-black text-slate-900 font-outfit tracking-tight">
          {formatCurrency(activeCategory ? activeCategory.value : totalExpense, currency)}
        </span>
        <span className="text-[11px] font-semibold text-emerald-700">
          {activeCategory
            ? `${activeCategory.percentage.toFixed(1)}% of total`
            : `${data.length} active ${data.length === 1 ? 'category' : 'categories'}`}
        </span>
      </div>
    </div>
  );
};

export default MonthlyDonutChart;

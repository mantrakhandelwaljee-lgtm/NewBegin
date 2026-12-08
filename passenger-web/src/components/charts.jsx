import { money } from '../../../supabase/functions/_shared/domain.js';
export function CategoryChart({ rows, currency, total }) {
  return (
    <div className="category-chart" aria-label="Spending by category">
      {rows.map((row) => (
        <div className="category-line" key={row.name}>
          <div>
            <span className="capitalize">{row.name}</span>
            <strong>{money(row.amount, currency)}</strong>
          </div>
          <div className="bar-track">
            <span style={{ width: `${total ? (row.amount / total) * 100 : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
export function DayChart({ rows, currency }) {
  const max = Math.max(...rows.map((r) => r.amount), 1),
    width = 580,
    height = 180,
    pad = 52;
  const first = Date.parse(rows[0]?.date),
    last = Date.parse(rows.at(-1)?.date);
  const points = rows.map((r) => ({
    x:
      pad +
      (width - pad - 20) *
        (rows.length === 1 ? 0.5 : (Date.parse(r.date) - first) / (last - first)),
    y: height - 24 - ((height - 56) * r.amount) / max,
    ...r,
  }));
  const labelCount = Math.min(points.length, 4);
  const labelIndexes = new Set(
    Array.from({ length: labelCount }, (_, i) =>
      Math.round((i * (points.length - 1)) / (labelCount - 1 || 1)),
    ),
  );
  return (
    <div className="day-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Day-wise spending trend">
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line
              x1={pad}
              x2={width - 8}
              y1={height - 24 - v * (height - 56)}
              y2={height - 24 - v * (height - 56)}
              stroke="#dce9e3"
            />
            <text x={pad - 8} y={height - 20 - v * (height - 56)} textAnchor="end">
              {new Intl.NumberFormat('en-IN', {
                notation: 'compact',
                maximumFractionDigits: 1,
              }).format(
                (max * v) /
                  10 **
                    new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
                      .maximumFractionDigits,
              )}
            </text>
          </g>
        ))}
        {points.length > 1 && (
          <polyline
            points={points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke="#0f766e"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        )}
        {points.map((p, i) => (
          <g key={p.date}>
            <circle cx={p.x} cy={p.y} r="4" fill="#0f766e">
              <title>
                {p.date}: {money(p.amount, currency)}
              </title>
            </circle>
            {labelIndexes.has(i) && (
              <text
                x={p.x}
                y={height - 3}
                textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              >
                {p.date.slice(5)}
              </text>
            )}
          </g>
        ))}
      </svg>
      <span className="chart-unit">Daily total · {currency}</span>
    </div>
  );
}

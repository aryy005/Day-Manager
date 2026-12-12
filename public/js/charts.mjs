/**
 * Pure SVG interactive Pie/Donut, Radial Progress Ring, and Trend Bar Chart
 * renderers for Day Manager.
 */

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function describeDonutSlice(cx, cy, outerR, innerR, startAngle, endAngle) {
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const oStart = polarToCartesian(cx, cy, outerR, endAngle);
  const oEnd = polarToCartesian(cx, cy, outerR, startAngle);
  const iStart = polarToCartesian(cx, cy, innerR, endAngle);
  const iEnd = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${oStart.x.toFixed(2)} ${oStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${oEnd.x.toFixed(2)} ${oEnd.y.toFixed(2)}`,
    `L ${iEnd.x.toFixed(2)} ${iEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${iStart.x.toFixed(2)} ${iStart.y.toFixed(2)}`,
    'Z'
  ].join(' ');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a compact circular progress ring for Daily Checklist summary.
 * @param {HTMLElement} container
 * @param {{ percent: number, label: string }} config
 */
export function renderRadialRing(container, { percent, label }) {
  const safePct = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = 26;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (safePct / 100) * circumference;
  const strokeColor = safePct === 100 ? 'var(--done)' : 'var(--accent)';

  container.innerHTML = `
    <svg viewBox="0 0 68 68" class="radial-ring-svg" aria-label="${escapeHtml(label)}">
      <circle cx="34" cy="34" r="${r}" class="radial-track" stroke-width="6" fill="none" />
      <circle
        cx="34"
        cy="34"
        r="${r}"
        class="radial-progress"
        stroke="${strokeColor}"
        stroke-width="6"
        stroke-linecap="round"
        fill="none"
        stroke-dasharray="${circumference.toFixed(2)}"
        stroke-dashoffset="${offset.toFixed(2)}"
        transform="rotate(-90 34 34)"
      />
      <text x="34" y="38" text-anchor="middle" class="radial-text">${safePct}%</text>
    </svg>
  `;
}

/**
 * Renders an interactive SVG Donut/Pie chart into target container.
 */
export function renderDonutPieChart(container, config) {
  const { slices, centerValue, centerLabel, emptyText = 'No activity recorded yet' } = config;
  const nonZero = slices.filter((s) => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) {
    container.innerHTML = `
      <div class="pie-empty-wrap">
        <svg viewBox="0 0 220 220" class="pie-svg" aria-label="${escapeHtml(centerLabel)}">
          <circle cx="110" cy="110" r="76" fill="none" stroke="var(--border-strong)" stroke-width="26" stroke-dasharray="6 6" opacity="0.65" />
          <text x="110" y="106" text-anchor="middle" class="pie-center-value">0%</text>
          <text x="110" y="128" text-anchor="middle" class="pie-center-label">${escapeHtml(centerLabel)}</text>
        </svg>
        <p class="pie-empty-note">${escapeHtml(emptyText)}</p>
      </div>
    `;
    return;
  }

  const cx = 110;
  const cy = 110;
  const outerR = 92;
  const innerR = 58;

  let svgShapes = '';
  if (nonZero.length === 1) {
    const only = nonZero[0];
    const midR = (outerR + innerR) / 2;
    const strokeW = outerR - innerR;
    svgShapes = `
      <circle
        cx="${cx}"
        cy="${cy}"
        r="${midR}"
        fill="none"
        stroke="${escapeHtml(only.color)}"
        stroke-width="${strokeW}"
        class="pie-slice"
        data-key="${escapeHtml(only.key)}"
        data-label="${escapeHtml(only.label)}"
        data-value="${only.value}"
        data-percent="${only.percent}"
      />
    `;
  } else {
    let angle = 0;
    for (const slice of nonZero) {
      const span = (slice.value / total) * 360;
      const start = angle;
      const end = angle + span;
      angle = end;
      const pathD = describeDonutSlice(cx, cy, outerR, innerR, start, end);
      svgShapes += `
        <path
          d="${pathD}"
          fill="${escapeHtml(slice.color)}"
          stroke="var(--card-bg)"
          stroke-width="2.5"
          class="pie-slice"
          data-key="${escapeHtml(slice.key)}"
          data-label="${escapeHtml(slice.label)}"
          data-value="${slice.value}"
          data-percent="${slice.percent}"
        />
      `;
    }
  }

  const legendHtml = slices
    .map(
      (s) => `
      <div class="pie-legend-item" data-key="${escapeHtml(s.key)}">
        <div class="pie-legend-top">
          <span class="pie-legend-swatch" style="background:${escapeHtml(s.color)}"></span>
          <span class="pie-legend-name">${escapeHtml(s.label)}</span>
          <span class="pie-legend-meta"><strong>${s.percent}%</strong> (${s.value})</span>
        </div>
        <div class="pie-legend-bar">
          <div class="pie-legend-bar-fill" style="width:${Math.max(0, Math.min(100, s.percent))}%; background:${escapeHtml(s.color)}"></div>
        </div>
      </div>
    `
    )
    .join('');

  container.innerHTML = `
    <div class="pie-chart-layout">
      <div class="pie-svg-wrap">
        <svg viewBox="0 0 220 220" class="pie-svg" role="img" aria-label="${escapeHtml(centerLabel)}">
          ${svgShapes}
          <text x="110" y="105" text-anchor="middle" class="pie-center-value" data-default="${escapeHtml(centerValue)}">${escapeHtml(centerValue)}</text>
          <text x="110" y="127" text-anchor="middle" class="pie-center-label" data-default="${escapeHtml(centerLabel)}">${escapeHtml(centerLabel)}</text>
        </svg>
      </div>
      <div class="pie-legend">${legendHtml}</div>
    </div>
  `;

  const valEl = container.querySelector('.pie-center-value');
  const lblEl = container.querySelector('.pie-center-label');
  const defaultVal = valEl?.dataset.default || centerValue;
  const defaultLbl = lblEl?.dataset.default || centerLabel;

  const setActive = (key) => {
    container.querySelectorAll('.pie-slice').forEach((el) => {
      el.classList.toggle('is-dimmed', key !== null && el.dataset.key !== key);
      el.classList.toggle('is-active', key !== null && el.dataset.key === key);
    });
    container.querySelectorAll('.pie-legend-item').forEach((el) => {
      el.classList.toggle('is-active', key !== null && el.dataset.key === key);
    });
    if (key === null) {
      if (valEl) valEl.textContent = defaultVal;
      if (lblEl) lblEl.textContent = defaultLbl;
    } else {
      const target = slices.find((s) => s.key === key);
      if (target && valEl && lblEl) {
        valEl.textContent = `${target.percent}%`;
        lblEl.textContent = `${target.label} (${target.value})`;
      }
    }
  };

  container.querySelectorAll('.pie-slice, .pie-legend-item').forEach((el) => {
    el.addEventListener('mouseenter', () => setActive(el.dataset.key));
    el.addEventListener('mouseleave', () => setActive(null));
  });
}

/**
 * Renders a crisp horizontal-labeled bar trend chart for Weekly/Monthly/Yearly continuity.
 * @param {HTMLElement} container
 * @param {{ bars: Array<{ label: string, rate: number|null, detail: string, isCurrent?: boolean }>, accentColor?: string }} config
 */
export function renderTrendBarChart(container, { bars, accentColor = 'var(--accent)' }) {
  if (!bars || bars.length === 0) {
    container.innerHTML = `<div class="empty-state">No continuity data in this timeframe yet.</div>`;
    return;
  }

  const colsHtml = bars
    .map((b) => {
      const hasData = b.rate !== null && b.rate !== undefined;
      const pct = hasData ? Math.max(0, Math.min(100, b.rate)) : 0;
      const fillBg = !hasData
        ? 'var(--border)'
        : pct === 100
          ? 'var(--done)'
          : pct >= 50
            ? accentColor
            : pct > 0
              ? '#f59e0b'
              : 'var(--missed)';
      const barHeight = hasData ? Math.max(6, pct) : 6;
      return `
        <div class="trend-col ${b.isCurrent ? 'is-current' : ''}" title="${escapeHtml(b.detail)}">
          <span class="trend-pct">${hasData ? `${pct}%` : '–'}</span>
          <div class="trend-track">
            <div class="trend-bar ${!hasData ? 'is-empty' : ''}" style="height:${barHeight}%; background:${fillBg}"></div>
          </div>
          <span class="trend-label">${escapeHtml(b.label)}</span>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `<div class="trend-bars-grid" style="--col-count:${bars.length}">${colsHtml}</div>`;
}

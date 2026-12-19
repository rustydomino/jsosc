import { position, trace } from './signal.mjs';

export function layout(canvas) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const small = width < 650;
  const left = small ? 48 : 64;
  const top = 24;
  return { ctx, small, left, top, width: width - left - (small ? 20 : 34),
    height: height - top - 52 };
}

const number = n => String(+n.toFixed(6)).replace('-', '−');
const referenceNumber = n => n.toFixed(1).replace('-', '−');

function niceStep(range, divisions) {
  const target = range / divisions;
  const order = 10 ** Math.floor(Math.log10(target));
  return [1, 2, 2.5, 5, 10].find(n => n * order >= target) * order;
}

function grid(box, frame, range, y, unit, timeUnit, mode) {
  const { ctx, width, height, small } = box;
  const [min, max] = range;
  const factor = timeUnit === 'ms' ? 1000 : 1;
  const start = frame.axis * factor, span = frame.duration * factor;
  ctx.fillStyle = '#0c131c';
  ctx.fillRect(0, 0, width, height);
  ctx.font = (small ? 11 : 13) + 'px Menlo, Consolas, monospace';
  ctx.fillStyle = '#a6b7cb';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(unit, -12, -17);
  const dy = niceStep(max - min, Math.max(3, Math.floor(height / 26)));
  for (let i = Math.ceil(min / dy * 2); i <= max / dy * 2; i++) {
    const v = i * dy / 2;
    const py = Math.round(y(v));
    ctx.fillStyle = i % 2 ? '#17212e' : '#253240';
    ctx.fillRect(0, py, width, 1);
    if (!(i % 2)) {
      ctx.fillStyle = '#b0bfd1';
      ctx.fillText(number(v), -12, py);
    }
  }
  ctx.textAlign = 'center';
  // Reserve a fixed label slot so dropping trailing zeros can't change the grid.
  const labelWidth = small ? 60 : 76;
  const dx = niceStep(span, Math.max(2, Math.floor(width / labelWidth)));
  for (let i = Math.ceil(start / dx * 2); i <= (start + span) / dx * 2; i++) {
    const t = i * dx / 2;
    const px = Math.round((t - start) / span * width);
    ctx.fillStyle = i % 2 ? '#17212e' : '#253240';
    ctx.fillRect(px, 0, 1, height);
    if (!(i % 2)) {
      ctx.fillStyle = '#b0bfd1';
      const label = number(t);
      const half = ctx.measureText(label).width / 2;
      ctx.fillText(label, Math.min(px, ctx.canvas.clientWidth - box.left - half - 4), height + 17);
    }
  }
  ctx.strokeStyle = '#304050';
  ctx.strokeRect(0.5, 0.5, width, height);
  if (min <= 0 && max >= 0) {
    ctx.fillStyle = '#526476';
    ctx.fillRect(0, Math.round(y(0)), width, 1.3);
  }
  ctx.fillStyle = '#b0bfd1';
  ctx.font = (small ? 12 : 13) + 'px system-ui, sans-serif';
  ctx.fillText((mode === 'overwrite' ? 'Pass time' : 'Time') + ' (' + timeUnit + ')', width / 2, height + 36);
}

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function referenceLabel(ctx, reference, value, unit, x, y) {
  const baseFont = ctx.font;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(reference.label ?? '', x, y);
  let offset = ctx.measureText(reference.label ?? '').width;
  if (reference.subscript) {
    ctx.font = '9px system-ui, sans-serif';
    ctx.fillText(reference.subscript, x + offset, y + 3);
    offset += ctx.measureText(reference.subscript).width;
  }
  ctx.font = baseFont;
  ctx.fillText(' = ' + referenceNumber(value) + ' ' + unit, x + offset + 3, y);
}

function referenceLines(ctx, references, range, y, width, height, unit) {
  for (const reference of references) {
    if (!Number.isFinite(reference.value) || reference.value < range[0] || reference.value > range[1]) continue;
    const py = Math.round(y(reference.value));
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = reference.color ?? '#ffd18a';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(width, py);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = reference.color ?? '#ffd18a';
    referenceLabel(ctx, reference, reference.value, unit, 8, Math.max(13, py - 7));
    ctx.restore();
  }
}

export function paint(box, history, frame, cursor, { range, unit, timeUnit, mode, color = '#5ce9bd', references = [] }) {
  const { ctx, width, height, left, top } = box;
  const [min, max] = range;
  const y = v => (max - v) / (max - min) * height;
  ctx.clearRect(0, 0, ctx.canvas.clientWidth, ctx.canvas.clientHeight);
  ctx.save();
  ctx.translate(left, top);
  grid(box, frame, range, y, unit, timeUnit, mode);
  referenceLines(ctx, references, range, y, width, height, unit);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  let above = false, below = false;
  for (const segment of frame.segments) {
    // Overwrite keeps the current pass first, followed by the older remainder.
    ctx.globalAlpha = mode === 'overwrite' && segment !== frame.segments[0] ? 0.3 : 1;
    ctx.beginPath();
    // Clip the line entering from the left, keeping the offscreen sample
    // out of the cursor's visible index range.
    if (mode === 'scroll' && segment.first > 0) {
      const before = history.at(segment.first - 1);
      ctx.moveTo(position(before, segment, frame), y(before.value));
    }
    trace(history, frame, segment, (x, value) => {
      above ||= value > max;
      below ||= value < min;
      ctx.lineTo(x, y(value));
    });
    ctx.stroke();
  }
  ctx.restore();
  if (above || below) {
    ctx.fillStyle = '#ffd18a';
    ctx.textAlign = 'right';
    if (above) ctx.fillText('↑ Off scale', width - 8, 15);
    if (below) ctx.fillText('↓ Off scale', width - 8, height - 15);
  }
  if (history.latest) {
    const x = position(history.latest, frame.segments[0], frame);
    const py = y(history.latest.value);
    if (py >= 0 && py <= height) {
      ctx.globalAlpha = 0.2;
      dot(ctx, x, py, 10, color);
      ctx.globalAlpha = 1;
      dot(ctx, x, py, 4.5, color);
    }
  }
  if (cursor) {
    const sample = history.at(cursor.index);
    const x = position(sample, cursor.segment, frame);
    const py = y(sample.value);
    ctx.strokeStyle = '#ffd18ac9';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    if (py >= 0 && py <= height) {
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();
    if (py >= 0 && py <= height) {
      dot(ctx, x, py, 6, '#0c131c');
      dot(ctx, x, py, 4, '#ffd18a');
    }
  }
  ctx.restore();
}

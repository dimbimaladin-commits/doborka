// Dimensions are millimetres. This is a uniform guillotine grid, not mixed nesting.
const EPS = 1e-7;
const clean = n => Math.round(n * 1e6) / 1e6;
const positive = (value, label) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1 || n > 100000) throw new Error(`${label}: введите размер от 1 до 100 000 мм.`);
  return n;
};
const nonnegative = (value, label) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10000) throw new Error(`${label}: введите число от 0 до 10 000 мм.`);
  return n;
};
function axis(dimension, part, kerf) {
  const count = Math.max(0, Math.floor((dimension + kerf + EPS) / (part + kerf)));
  const occupied = count ? count * part + (count - 1) * kerf : 0;
  // If a remainder exists, separating it also consumes a cut. Exact fits need no edge cut.
  const separatingCut = count && dimension - occupied > EPS ? Math.min(kerf, dimension - occupied) : 0;
  return { count, consumed: clean(occupied + separatingCut) };
}
function grid(width, length, partWidth, partHeight, kerf, rotated) {
  const across = axis(width, partWidth, kerf);
  const along = axis(length, partHeight, kerf);
  const count = across.count * along.count;
  return { count, cols: count ? across.count : 0, rows: count ? along.count : 0, rotated,
    partWidth, partHeight, usedWidth: count ? across.consumed : 0, usedLength: count ? along.consumed : 0 };
}
export function calculate(input) {
  const sheetWidth = positive(input.sheetWidth, 'Ширина листа');
  const sheetLength = positive(input.sheetLength, 'Длина листа');
  const blankWidth = positive(input.blankWidth, 'Ширина развёртки');
  const partLength = positive(input.partLength, 'Длина детали');
  const kerf = nonnegative(input.kerf ?? 0, 'Ширина реза');
  const trim = nonnegative(input.trim ?? 0, 'Подрезка каждого края');
  const usableWidth = clean(sheetWidth - 2 * trim);
  const usableLength = clean(sheetLength - 2 * trim);
  if (usableWidth <= 0 || usableLength <= 0) throw new Error('Подрезка краёв не оставляет рабочего листа.');
  let result = grid(usableWidth, usableLength, blankWidth, partLength, kerf, false);
  if (input.allowRotation === true) {
    const other = grid(usableWidth, usableLength, partLength, blankWidth, kerf, true);
    if (other.count > result.count || (other.count === result.count && other.cols < result.cols)) result = other;
  }
  if (result.count > 10000) throw new Error('Более 10 000 заготовок на листе. Уточните размеры или разделите расчёт.');
  const rectangles = [];
  const remnants = [];
  const { count, cols, rows, partWidth, partHeight, usedWidth, usedLength } = result;
  if (!count) {
    remnants.push({ x: trim, y: trim, width: usableWidth, height: usableLength });
  } else {
    for (let c = 0; c < cols; c++) {
      const x = clean(trim + c * (partWidth + kerf));
      for (let r = 0; r < rows && rectangles.length < 1500; r++) {
        rectangles.push({ x, y: clean(trim + r * (partHeight + kerf)), width: partWidth, height: partHeight });
      }
      if (usableLength - usedLength > EPS) {
        remnants.push({ x, y: clean(trim + usedLength), width: partWidth, height: clean(usableLength - usedLength) });
      }
    }
    if (usableWidth - usedWidth > EPS) {
      remnants.unshift({ x: clean(trim + usedWidth), y: trim, width: clean(usableWidth - usedWidth), height: usableLength });
    }
  }
  const blankArea = clean(count * partWidth * partHeight);
  const remnantArea = clean(remnants.reduce((s, r) => s + r.width * r.height, 0));
  const trimLossArea = clean(sheetWidth * sheetLength - usableWidth * usableLength);
  const cutLossArea = Math.max(0, clean(usableWidth * usableLength - blankArea - remnantArea));
  return { ...result, sheetWidth, sheetLength, blankWidth, partLength, kerf, trim,
    usableWidth, usableLength, offset: trim, rectangles, remnants, blankArea, remnantArea,
    yieldPercent: clean(100 * blankArea / (sheetWidth * sheetLength)), cutLossArea, trimLossArea,
    limitations: 'Одинаковые прямоугольные заготовки. Сначала продольные полосы, затем поперечные резы. Сравниваются две ориентации сетки; смешанный раскрой не рассчитывается.' };
}

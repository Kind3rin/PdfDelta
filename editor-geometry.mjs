// Annotations use the displayed page, with a bottom-left origin.
// PDF.js includes rotation, crop offsets and UserUnit in its viewport matrix.
export function annotationGeometry(viewport) {
  const [a,b,c,d,e,f] = viewport.transform;
  const determinant = a*d-b*c;
  const scale = Math.hypot(a,b);
  if (!Number.isFinite(determinant) || !determinant || !scale) throw new Error('Geometria pagina non valida.');
  return {
    scale,
    angle: Math.atan2(-b/determinant, d/determinant)*180/Math.PI,
    point({ x, y }) {
      const screenY = viewport.height-y;
      return { x: (d*(x-e)-c*(screenY-f))/determinant, y: (-b*(x-e)+a*(screenY-f))/determinant };
    },
  };
}

// Offsets are measured from the text baseline or the top-left of drawn ink.
export function placeMark(mark, point, page) {
  const { left, right, top, bottom } = mark.bounds;
  const gap = Math.min(4, page.width / 10, page.height / 10);
  mark.x = Math.max(gap + left, Math.min(point.x, page.width - gap - right));
  mark.y = Math.max(gap + bottom, Math.min(point.y, page.height - gap - top));
}

export function markAt(editor, point, padding) {
  return editor.marks.findLast(mark => {
    if (mark.page !== editor.pageNumber) return false;
    const { left, right, top, bottom } = mark.bounds;
    return point.x >= mark.x - left - padding && point.x <= mark.x + right + padding &&
      point.y >= mark.y - bottom - padding && point.y <= mark.y + top + padding;
  });
}

/** Rotation, uniform scale and translation: (x, y) -> (a x - b y + tx, b x + a y + ty). */
export interface Similarity {
  a: number
  b: number
  tx: number
  ty: number
}

export function similarity(scale: number, angle: number, tx: number, ty: number): Similarity {
  return { a: scale * Math.cos(angle), b: scale * Math.sin(angle), tx, ty }
}

/** Applies `inner` first, then `outer`. */
export function compose(outer: Similarity, inner: Similarity): Similarity {
  return {
    a: outer.a * inner.a - outer.b * inner.b,
    b: outer.a * inner.b + outer.b * inner.a,
    tx: outer.a * inner.tx - outer.b * inner.ty + outer.tx,
    ty: outer.b * inner.tx + outer.a * inner.ty + outer.ty,
  }
}

export function invert(value: Similarity): Similarity {
  const square = value.a ** 2 + value.b ** 2
  const a = value.a / square
  const b = -value.b / square
  return { a, b, tx: -(a * value.tx - b * value.ty), ty: -(b * value.tx + a * value.ty) }
}

export function apply(value: Similarity, x: number, y: number): [number, number] {
  return [value.a * x - value.b * y + value.tx, value.b * x + value.a * y + value.ty]
}

export function scaleOf(value: Similarity): number {
  return Math.hypot(value.a, value.b)
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** point as far before a as b is after it, to continue the curve past its ends */
const mirror = (a: Point, b: Point): Point => ({
  x: 2 * a.x - b.x,
  y: 2 * a.y - b.y,
  z: 2 * a.z - b.z
});

/** square root of the distance, which makes the curve centripetal (no loops) */
const knot = (a: Point, b: Point) =>
  ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2) ** 0.25;

/** cubic c0 + c1*t + c2*t^2 + c3*t^3 from p1 (t=0) to p2 (t=1) */
const cubic = (
  p0: number, p1: number, p2: number, p3: number,
  d0: number, d1: number, d2: number
) => {
  const m1 = ((p1 - p0) / d0 - (p2 - p0) / (d0 + d1) + (p2 - p1) / d1) * d1;
  const m2 = ((p2 - p1) / d1 - (p3 - p1) / (d1 + d2) + (p3 - p2) / d2) * d1;
  return [p1, m1, -3 * p1 + 3 * p2 - 2 * m1 - m2, 2 * p1 - 2 * p2 + m1 + m2];
};

/**
 * walks a smooth curve (centripetal Catmull-Rom) through the anchors and calls
 * visit for divisions + 1 points. The cubics are computed once per segment, as
 * there are thousands of points between two anchors.
 */
export const walkCurve = (
  anchors: Point[],
  divisions: number,
  visit: (x: number, y: number, z: number) => void
) => {
  const last = anchors.length - 1;
  let segment = -1;
  let x: number[] = [], y: number[] = [], z: number[] = [];

  for (let i = 0; i <= divisions; i++) {
    const pos = (last * i) / divisions;
    const s = Math.min(Math.floor(pos), last - 1);
    if (s !== segment) {
      segment = s;
      const p1 = anchors[s];
      const p2 = anchors[s + 1];
      const p0 = s > 0 ? anchors[s - 1] : mirror(p1, p2);
      const p3 = s + 2 <= last ? anchors[s + 2] : mirror(p2, p1);
      // anchors on the same spot would divide by zero
      let d1 = knot(p1, p2);
      if (d1 < 1e-4) d1 = 1;
      let d0 = knot(p0, p1);
      if (d0 < 1e-4) d0 = d1;
      let d2 = knot(p2, p3);
      if (d2 < 1e-4) d2 = d1;
      x = cubic(p0.x, p1.x, p2.x, p3.x, d0, d1, d2);
      y = cubic(p0.y, p1.y, p2.y, p3.y, d0, d1, d2);
      z = cubic(p0.z, p1.z, p2.z, p3.z, d0, d1, d2);
    }
    const t = pos - s;
    visit(
      x[0] + t * (x[1] + t * (x[2] + t * x[3])),
      y[0] + t * (y[1] + t * (y[2] + t * y[3])),
      z[0] + t * (z[1] + t * (z[2] + t * z[3]))
    );
  }
};

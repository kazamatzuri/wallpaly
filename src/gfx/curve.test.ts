import { walkCurve } from "./curve";

// CatmullRomCurve3.getPoints(10) of three.js 0.156 for these anchors; two of
// them are on the same spot
const anchors = [[0, 0, 1], [10, 5, -2], [10, 5, -2], [30, -8, 4], [55, 20, 0]]
  .map(([x, y, z]) => ({ x, y, z }));
const expected = [
  [0, 0, 1],
  [4.48, 2.24, -0.344],
  [8.64, 4.32, -1.592],
  [10.063804, 5.056804, -2.032133],
  [9.966652, 5.095383, -2.04846],
  [10, 5, -2],
  [16.552274, -0.790583, 0.363726],
  [25.669698, -7.227444, 3.231635],
  [34.98419, -5.523841, 4.009773],
  [44.988142, 6.457119, 2.20733],
  [55, 20, 0]
];

it("walks the same points as three.js", () => {
  const points: number[][] = [];
  walkCurve(anchors, 10, (x, y, z) => points.push([x, y, z]));
  expect(points).toHaveLength(expected.length);
  points.forEach((p, i) => p.forEach((v, axis) => expect(v).toBeCloseTo(expected[i][axis], 5)));
});

import React from "react";
import { render, unmountComponentAtNode } from "react-dom";
import { CircleCanvas } from "./CircleCanvas";
import { AuthProvider } from "../context/AuthContext";

const proto = HTMLCanvasElement.prototype as any;
const original = { getContext: proto.getContext, toDataURL: proto.toDataURL };
// a strip wide enough to cross the circle, whose radius is 300
const small = { width: 640, height: 40, lineNumber: 24, seed: 7 };
let image: any;
let div: HTMLDivElement;
let canvas: CircleCanvas;

beforeEach(() => {
  proto.getContext = () => ({
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4)
    }),
    putImageData: (img: any) => { image = img; }
  });
  proto.toDataURL = jest.fn(() => "data:image/png;base64,AA");
  (global as any).fetch = async () => ({ ok: false, json: async () => ({}) });
  div = document.body.appendChild(document.createElement("div"));
  const ref = React.createRef<CircleCanvas>();
  render(<AuthProvider><CircleCanvas ref={ref} /></AuthProvider>, div);
  canvas = ref.current!;
});

afterEach(() => {
  unmountComponentAtNode(div);
  div.remove();
  Object.assign(proto, original);
});

const draw = async (settings: object) => {
  canvas.setSetting({ ...small, ...settings });
  await canvas.redraw();
  return Buffer.from(image.data).toString("base64");
};

it("same settings give the same pixels, another seed does not", async () => {
  const settings = { randomColor: true };
  const first = await draw(settings);
  // compared as booleans: a diff of two images is unreadable
  expect((await draw(settings)) === first).toBe(true);
  expect((await draw({ ...settings, seed: 8 })) === first).toBe(false);
});

it("sizes the canvas to the chosen resolution, also without wiping", async () => {
  await draw({});
  await draw({ width: 100, height: 50, wipeOnRender: false });
  const el = div.querySelector("canvas")!;
  expect([el.width, el.height, image.data.length]).toEqual([100, 50, 20000]);
});

it("the dice draws with its own new color, and drawing encodes no PNG", async () => {
  // red ink leaves the red channel white and darkens the others
  await draw({});
  const random = jest.spyOn(Math, "random").mockReturnValue(0);
  const redraw = jest.spyOn(canvas, "redraw");
  const setSetting = canvas.setSetting;
  canvas.setSetting = s => setSetting({ ...s, color: { r: 255, g: 0, b: 0 } });
  div.querySelector<HTMLElement>('[aria-label="Randomize"]')!.click();
  await redraw.mock.results[0].value;
  random.mockRestore();
  const data = Array.from(image.data as Uint8ClampedArray);
  expect(data.filter((_, i) => i % 4 === 0).every(v => v === 255)).toBe(true);
  expect(data.some((v, i) => i % 4 === 1 && v < 255)).toBe(true);
  expect(proto.toDataURL).not.toHaveBeenCalled();
});

it("only the newest of two overlapping redraws finishes", async () => {
  const commit = jest.spyOn(canvas, "commitImage");
  canvas.setSetting(small);
  const old = canvas.redraw();
  await Promise.all([old, draw({ seed: 9 })]);
  expect(commit.mock.calls.map(c => c[1].seed)).toEqual([9]);
});

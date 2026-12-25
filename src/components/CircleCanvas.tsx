import React, { createRef, Component } from "react";
import { FuzzyWobbleCircle } from "../gfx/FuzzyWobbleCircle";
import { Point, walkCurve } from "../gfx/curve";
import { seededRandom } from "../gfx/random";
import { SettingsMenu } from "./SettingsMenu";
import DownloadComp from "./DownloadComp";
import RandomComp from "./RandomComp";
import styled from "@emotion/styled";
import { LinearProgress, Box, Typography } from "@mui/material";

const CanvasWrapper = styled.div`
  flex: 1;
  position: relative;
  overflow: hidden;
  min-height: 0;
`;

const TopRight = styled.div`
  display: flex;
  position: absolute;
  top: 8px;
  right: 16px;
  font-size: 18px;
  z-index: 100;
  gap: 8px;
`;

const ProgressOverlay = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.85);
  z-index: 200;
`;

const initialState = {
  version: 2, //0  1: seeds drew with seedrandom
  lineNumber: 60, //1
  width: 1920, //2
  height: 1080, //3
  seed: 1, //4
  anchorpoints: 29, //5
  jitterX: 5, //6
  jitterY: 11, //7
  colorspread: 5, //8
  initialAmplitude: 30, //9
  wipeOnRender: true, //10
  randomColor: false, //11
  color: { r: 0, g: 0, b: 0 }, //13
  rendering: false,
  progress: 0
};

export type CircleState = Readonly<typeof initialState>;

interface CircleCanvasProps {
  seed?: number;
}

export class CircleCanvas extends Component<CircleCanvasProps, CircleState> {
  private canvas = createRef<HTMLCanvasElement>();
  private pixeldata?: Float32Array;
  // settings the image on the canvas was drawn with; sliders may have moved since
  private drawn?: CircleState;
  // id of the latest redraw; older ones stop when it changes
  private run = 0;

  public state: CircleState = initialState;

  constructor(props: CircleCanvasProps) {
    super(props);

    let seed = 0;
    if (props.seed) {
      seed = props.seed;
    } else {
      seed = Math.floor(Math.random() * 1000000);
    }

    this.state = {
      ...initialState,
      seed: seed
    };
  }

  /**
   * commits the image data to the actual canvas
   * we're working with an inverted image, since the pixel array is initialized
   * with 0.
   */
  commitImage = (pixels: Float32Array, settings: CircleState) => {
    const cv = this.canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;

    cv.width = settings.width;
    cv.height = settings.height;
    const img = ctx.getImageData(0, 0, settings.width, settings.height);
    for (let t = 0; t < pixels.length; t++) {
      img.data[t] = Math.floor((1 - pixels[t]) * 255);
    }
    ctx.putImageData(img, 0, 0);
    this.pixeldata = pixels;
    this.drawn = settings;
  };

  getImageDataUrl = (): string => {
    if (this.canvas.current) {
      return this.canvas.current.toDataURL('image/png');
    }
    return '';
  };

  setSetting = (newstate: object) => {
    this.setState(newstate);
  };

  setSettingAndRender = (newstate: object) => {
    this.setSetting(newstate);
    this.redraw();
  };

  download = (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    /// create an "off-screen" anchor tag
    var lnk = document.createElement("a"),
      e;

    var filename = `wallpaper-${this.canvas.current?.width}x${this.canvas.current?.height}.png`;
    /// the key here is to set the download attribute of the a tag
    lnk.download = filename;

    /// convert canvas content to data-uri for link. When download
    /// attribute is set the content pointed to by link will be
    /// pushed as "download" in HTML5 capable browsers
    if (this.canvas.current != null) {
      lnk.href = this.canvas.current.toDataURL("image/png;base64");

      /// create a "fake" click-event to trigger the download
      if (document.createEvent) {
        e = document.createEvent("MouseEvents");
        e.initMouseEvent(
          "click",
          true,
          true,
          window,
          0,
          0,
          0,
          0,
          0,
          false,
          false,
          false,
          false,
          0,
          null
        );

        lnk.dispatchEvent(e);
      }
    }
  };

  componentDidMount = () => {
    this.redraw();
  };

  componentWillUnmount = () => {
    this.run++;
  };

  private yieldToUI = (): Promise<void> => {
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
  };

  redraw = async () => {
    const run = ++this.run;
    // wait until pending settings are applied, then draw from that snapshot
    await new Promise<void>(resolve =>
      this.setState({ rendering: true, progress: 0 }, resolve)
    );
    const settings = this.state;
    await this.yieldToUI();
    if (run !== this.run) return;

    const size = settings.width * settings.height * 4;
    const keep = !settings.wipeOnRender &&
      this.drawn?.width === settings.width &&
      this.drawn?.height === settings.height;
    const pixels = keep && this.pixeldata
      ? this.pixeldata.slice()
      : new Float32Array(size);

    if (!(await this.drawCurveMurder(pixels, settings, run))) return;
    this.commitImage(pixels, settings);
    this.setState({ rendering: false, progress: 100 });
  };

  /**
   * draws a set of curves with each subsequent one having its anchor
   * points moved around randomly a bit
   *
   * returns false if a newer redraw (or unmount) made this one obsolete
   */
  drawCurveMurder = async (
    pixels: Float32Array,
    settings: CircleState,
    run: number
  ) => {
    // own generator, so the same settings always give the same image
    const rng = seededRandom(settings.seed);
    const randomChannel = () => Math.floor(rng() * 255);
    const total = settings.lineNumber;
    const fwl = new FuzzyWobbleCircle(settings.width, settings, 300, rng);
    // above 60 lines each one gets fainter, so many lines don't saturate the image
    const strength = 0.04 * Math.min(1, 60 / total);
    let color = settings.color;

    for (let i = 0; i < total; i++) {
      // the image is inverted on commit, so add the inverse color
      const ink = [color.r, color.g, color.b].map(
        c => strength * ((255 - c) / 255)
      );
      this.drawSpreadCurve(pixels, settings, fwl.getAnchors(), ink, rng);
      if (settings.randomColor) {
        color = { r: randomChannel(), g: randomChannel(), b: randomChannel() };
      }
      fwl.next();

      if ((i + 1) % 6 === 0) {
        this.setState({ progress: Math.round(((i + 1) / total) * 100) });
        await this.yieldToUI();
        if (run !== this.run) return false;
      }
    }
    return true;
  };

  /**
   * spreads random specks of color at a right angle along the curve; the
   * z value of each point is the length of the line where specks can fall
   */
  drawSpreadCurve = (
    pixels: Float32Array,
    { width, height }: CircleState,
    anchors: Point[],
    ink: number[],
    rng: () => number
  ) => {
    let px = 0, py = 0, pz = 0;
    let first = true;

    walkCurve(anchors, width * 5, (cx, cy, cz) => {
      const dx = cx - px, dy = cy - py, dz = cz - pz;
      px = cx;
      py = cy;
      pz = cz;
      if (first) {
        first = false;
        return;
      }
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const grains = Math.floor(rng() * 20) + 5;
      const r = ink[0] / grains, g = ink[1] / grains, b = ink[2] / grains;

      for (let i = 0; i < grains; i++) {
        const t = ((rng() - 0.5) * cz) / length;
        // 0,0 is the middle of the canvas
        const x = Math.floor(cx - dy * t + width / 2);
        const y = Math.floor(cy + dx * t + height / 2);
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const offset = (y * width + x) * 4;
        pixels[offset] += r;
        pixels[offset + 1] += g;
        pixels[offset + 2] += b;
      }
    });
  };

  render = () => {
    const { rendering, progress } = this.state;
    return (
      <CanvasWrapper>
        <canvas id="circlecanvas" ref={this.canvas}></canvas>
        {rendering && (
          <ProgressOverlay>
            <Box sx={{ width: '300px', textAlign: 'center' }}>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Rendering... {progress}%
              </Typography>
              <LinearProgress variant="determinate" value={progress} />
            </Box>
          </ProgressOverlay>
        )}
        <TopRight>
          <RandomComp stateCallback={this.setSettingAndRender} />
          <DownloadComp
            cb={this.download}
            getImageDataUrl={this.getImageDataUrl}
            generationParams={this.drawn}
          />
          <SettingsMenu
            setSettings={this.setSetting}
            parentState={this.state}
            pRedraw={this.redraw}
          />
        </TopRight>
      </CanvasWrapper>
    );
  };
}

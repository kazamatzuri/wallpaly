import * as THREE from "three";
import { CircleState } from "../components/CircleCanvas";

class FuzzyWobble {
  protected anchors: Array<THREE.Vector3>;
  protected length: number;
  protected state: CircleState;
  protected rng: () => number;

  constructor(length: number, state: CircleState, rng: () => number) {
    this.length = length;
    this.state = state;
    this.rng = rng;
    this.anchors = this.basepoints();
  }

  /**
   * returns the set of anchorpoints for this curve
   */
  getAnchors = () => {
    return this.anchors;
  };

  myspread = (pos: number, radius: number) => {
    return Math.round(
      (this.rng() - 0.5) *
        radius *
        Math.sin((pos + this.length / 2) * (Math.PI / this.length)) ** 2
    );
  };

  next = () => {
    for (var step = 0; step < this.anchors.length; step++) {
      let p = this.anchors[step];
      let pos =
        step * (this.length / this.state.anchorpoints) - this.length / 2;
      p.y += this.myspread(pos, this.state.jitterY);
      p.z += this.myspread(pos, this.state.colorspread);
      p.x += this.myspread(pos, this.state.jitterX);
    }
  };

  /**
   * creates a initial set of anchor points spanning across the width of the canvas.
   * slight wiggle in both y location (tapering off to either end) and the degree
   * of color spread in each point (z)
   *
   * @param {number} amplitude amplitude of maximum spread of color in a singular point
   */

  basepoints = () => {
    let points = Array<THREE.Vector3>();

    return points;
  };
}

export { FuzzyWobble };

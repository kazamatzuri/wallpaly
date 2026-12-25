import * as THREE from "three";
import { CircleState } from "../components/CircleCanvas";
import { FuzzyWobble } from "./FuzzyWobble";

class FuzzyWobbleCircle extends FuzzyWobble {
  private radius: number;
  constructor(length: number, state: CircleState, radius: number, rng: () => number) {
    super(length, state, rng);
    this.radius = radius;

    this.anchors = this.basepoints();
  }

  /**
   * creates a initial set of anchor points spanning across the width of the canvas.
   * slight wiggle in both y location (tapering off to either end) and the degree
   * of color spread in each point (z)
   *
   * @param {number} amplitude amplitude of maximum spread of color in a singular point
   */
  basepoints = () => {
    let points = Array<THREE.Vector3>();
    let t = -this.length / 2;
    let l = Math.PI * this.radius;
    let stepsize = l / this.state.anchorpoints;
    for (let pos = t; pos < l; pos += stepsize) {
      let y =
        (this.rng() - 0.5) * this.state.initialAmplitude +
        Math.sin(pos / this.radius) * this.radius;
      //tapering off to either side
      //Math.sin((pos + this.length / 2) * (Math.PI / this.length));
      let x =
        (this.rng() - 0.5) * this.state.initialAmplitude +
        Math.cos(pos / this.radius) * this.radius;

      let z = (this.rng() - 0.5) * this.state.colorspread;
      //tapering off to either side
      //Math.sin((pos + this.length / 2) * (Math.PI / this.length));
      points = [...points, new THREE.Vector3(x, y, z)];
    }
    return points;
  };
}

export { FuzzyWobbleCircle };

import { describe, expect, it } from "vitest";
import { fit, MAX_SCALE, move, WHOLE, zoom } from "./zoom";

const frame = { width: 300, height: 600 };
/** An upright page that fills the width of the frame. */
const page = fit({ width: 1500, height: 2000 }, frame);

describe("looking closely at a photograph", () => {
  it("starts with the whole photograph", () => {
    expect(page).toEqual({ width: 300, height: 400 });
    expect(move(WHOLE, { x: 50, y: 50 }, page, frame)).toEqual(WHOLE);
  });

  it("keeps what is between the fingers in its place", () => {
    const point = { x: 60, y: -40 };
    const view = zoom(WHOLE, 3, page, frame, point);
    // The same spot of the photograph, before and after.
    expect((point.x - view.x) / view.scale).toBeCloseTo(point.x);
    expect((point.y - view.y) / view.scale).toBeCloseTo(point.y);
  });

  it("stops at the edges of the photograph", () => {
    const large = zoom(WHOLE, 2, page, frame);
    expect(move(large, { x: 9999, y: -9999 }, page, frame)).toEqual({
      scale: 2,
      x: 150,
      y: -100,
    });
  });

  it("never gets smaller than the frame or larger than the limit", () => {
    expect(zoom(WHOLE, 100, page, frame).scale).toBe(MAX_SCALE);
    const moved = move(zoom(WHOLE, 2, page, frame), { x: 100, y: 50 }, page, frame);
    expect(zoom(moved, 0.1, page, frame)).toEqual(WHOLE);
  });
});

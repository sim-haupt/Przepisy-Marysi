/* The arithmetic of looking at a photograph closely. Nothing here touches the screen. */

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** `x` and `y` are how far the middle of the photograph is from the middle of its frame. */
export type View = Point & { scale: number };

/** The whole photograph. */
export const WHOLE: View = { scale: 1, x: 0, y: 0 };

export const MAX_SCALE = 6;
/** What one press of a zoom button does. */
export const ZOOM_STEP = 1.5;

/** The size at which the whole photograph just fits into its frame. */
export function fit(photo: Size, frame: Size): Size {
  const scale = Math.min(frame.width / photo.width, frame.height / photo.height);
  return { width: photo.width * scale, height: photo.height * scale };
}

/** Keeps the photograph in its frame: no empty edge as long as there is more to see. */
function hold({ scale, x, y }: View, fitted: Size, frame: Size): View {
  const limit = (value: number, size: number, available: number) => {
    const most = Math.max((size * scale - available) / 2, 0);
    // Adding zero turns -0 into 0.
    return Math.min(Math.max(value, -most), most) + 0;
  };
  return {
    scale,
    x: limit(x, fitted.width, frame.width),
    y: limit(y, fitted.height, frame.height),
  };
}

export const move = (view: View, by: Point, fitted: Size, frame: Size): View =>
  hold({ ...view, x: view.x + by.x, y: view.y + by.y }, fitted, frame);

/**
 * Enlarges by `factor`. What is under `point` stays there. It is counted from the middle of
 * the frame, like everything here.
 */
export function zoom(
  view: View,
  factor: number,
  fitted: Size,
  frame: Size,
  point: Point = { x: 0, y: 0 },
): View {
  const scale = Math.min(Math.max(view.scale * factor, 1), MAX_SCALE);
  const change = scale / view.scale;
  return hold(
    {
      scale,
      x: point.x - (point.x - view.x) * change,
      y: point.y - (point.y - view.y) * change,
    },
    fitted,
    frame,
  );
}

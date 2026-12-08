// Progress is shared by the animation, buttons and scrubber.
export function createFold(initial) {
  let progress = initial;
  let target = initial;

  function seek(value) {
    progress = target = Math.max(0, Math.min(1, value));
  }

  return {
    seek,
    goTo(value, instant = false) {
      target = value;
      if (instant) seek(value);
    },
    advance(seconds) {
      const gap = target - progress;
      const travel = Math.min(Math.abs(gap), seconds / 1.65);
      progress = travel === Math.abs(gap) ? target : progress + Math.sign(gap) * travel;
      return progress;
    },
  };
}

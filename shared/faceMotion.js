// Hysteresis avoids counting tiny landmark fluctuations as repeated blinks.
export function recordBlink(state, eyeRatio, image) {
  if (eyeRatio >= 0.24) {
    if (state.open && state.closed && state.blinks.length < 3)
      state.blinks.push({ open: state.open, closed: state.closed, reopened: image })
    state.open = image
    state.closed = null
  } else if (eyeRatio <= 0.19 && state.open && !state.closed) state.closed = image
  return state.blinks.length
}

import { useLayoutEffect } from 'react'
import { observeMotion } from '../utils/motion'

export default function MotionEffects() {
  useLayoutEffect(observeMotion, [])
  return null
}

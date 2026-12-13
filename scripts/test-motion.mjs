import assert from 'node:assert/strict'
import { test } from 'node:test'
import { morphFrames } from '../src/utils/motion.js'

const panel = { left: 200, top: 150, width: 400, height: 500 }

test('modal morph connects the trigger and panel centers without changing layout', () => {
  const frames = morphFrames(panel, { left: 20, top: 30, width: 100, height: 40 }, '16px')
  assert.equal(frames[0].transform, 'translate(-330px, -350px) scale(0.25, 0.08)')
  assert.equal(frames[0].opacity, 0)
  assert.equal(frames[1].transform, 'translate(0px, 0px) scale(1, 1)')
  assert.equal(frames[1].borderRadius, '16px')
  assert.ok(frames.every((frame) => !('width' in frame) && !('height' in frame)))
})

test('missing or hidden triggers fall back to a centered scale and fade', () => {
  for (const trigger of [null, { left: 0, top: 0, width: 0, height: 0 }]) {
    assert.equal(morphFrames(panel, trigger, '12px')[0].transform, 'scale(0.92)')
  }
})

test('small-screen sheets expand from below regardless of the trigger', () => {
  const frames = morphFrames(panel, null, '16px', 844)
  assert.equal(frames[0].transform, 'translateY(694px) scale(0.96, 0.8)')
  assert.equal(frames[0].borderRadius, '32px 32px 0px 0px')
})

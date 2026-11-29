import { expect, it } from 'vitest'
import { BOT, spotPoint } from './route'

const box = { left: 100, right: 500, top: 200, bottom: 400, width: 400, height: 200 }

it('rides the top edge and straddles the side edges', () => {
  expect(spotPoint(box, 'top-left', 800)).toEqual({ x: 120, y: 200 - BOT + 7 })
  expect(spotPoint(box, 'top-right', 800).x).toBe(500 - BOT - 20)
  expect(spotPoint(box, 'top', 800).x).toBe(300 - BOT / 2)
  expect(spotPoint(box, 'left', 800)).toEqual({ x: 100 - BOT / 2, y: 300 - BOT / 2 })
  expect(spotPoint(box, 'right', 800).x).toBe(500 - BOT / 2)
})

it('keeps a side bot on screen when the target is taller than the viewport', () => {
  const tall = { ...box, top: -400, bottom: 3000, height: 3400 }
  expect(spotPoint(tall, 'left', 800).y).toBe(800 - 96 - BOT / 2)
})

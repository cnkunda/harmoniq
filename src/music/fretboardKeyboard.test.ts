import { describe, expect, it } from 'vitest'

import { resolveKeyboardSelection } from '@/src/music/fretboardKeyboard'

describe('fretboardKeyboard', () => {
  it('maps the number row to the low E string', () => {
    expect(resolveKeyboardSelection('1', false)).toEqual({ string: 6, fret: 0, midi: 40 })
    expect(resolveKeyboardSelection('=', false)).toEqual({ string: 6, fret: 11, midi: 51 })
  })

  it('maps q/a/z rows to strings 5/4/3', () => {
    expect(resolveKeyboardSelection('q', false)).toEqual({ string: 5, fret: 0, midi: 45 })
    expect(resolveKeyboardSelection('a', false)).toEqual({ string: 4, fret: 0, midi: 50 })
    expect(resolveKeyboardSelection('z', false)).toEqual({ string: 3, fret: 0, midi: 55 })
  })

  it('flips the top two rows when shift is held', () => {
    expect(resolveKeyboardSelection('1', true)).toEqual({ string: 2, fret: 0, midi: 59 })
    expect(resolveKeyboardSelection('q', true)).toEqual({ string: 1, fret: 0, midi: 64 })
    expect(resolveKeyboardSelection('a', true)).toEqual({ string: 4, fret: 0, midi: 50 })
  })

  it('returns null for unmapped keys or frets past the shortcut range', () => {
    expect(resolveKeyboardSelection(' ', false)).toBeNull()
    expect(resolveKeyboardSelection('#', false)).toBeNull()
  })
})

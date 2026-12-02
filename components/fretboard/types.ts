export type FretboardLastCellResult = {
  row: number
  fret: number
  result: 'hit' | 'close' | 'miss'
}

export type FretboardChordCell = { string: number; fret: number; interval?: number }

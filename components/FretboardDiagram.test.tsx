import { render, screen } from '@testing-library/react-native'
import { describe, expect, it } from 'vitest'

import { FretboardDiagram } from '@/components/FretboardDiagram'

describe('FretboardDiagram', () => {
  it('renders the toolbar and the board container', async () => {
    await render(<FretboardDiagram keyLabel="C major" positionLabel="" capoText="" />)

    expect(screen.getByText('Position map')).toBeTruthy()
    expect(screen.getByTestId('fretboard-diagram')).toBeTruthy()
  })

  it('renders without a MusicProvider (optional context)', async () => {
    await render(
      <FretboardDiagram keyLabel="A minor" positionLabel="" capoText="" overlayMode="note_names" />,
    )

    expect(screen.getByText('A minor')).toBeTruthy()
  })
})

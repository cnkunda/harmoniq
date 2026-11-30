import { fireEvent, render, screen } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'

import { ErrorBanner } from '@/components/ErrorBanner'

vi.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 0, Medium: 1, Heavy: 2 },
  impactAsync: vi.fn(async () => undefined),
}))

function rootClassName(result: Awaited<ReturnType<typeof render>>): string {
  const tree = result.toJSON()
  if (tree === null || Array.isArray(tree)) return ''
  return String(tree.props.className ?? '')
}

/** Banner pressables render as focusable, accessible host views; render order: action first, X last. */
function pressables(result: Awaited<ReturnType<typeof render>>) {
  return (
    result.root?.queryAll(
      (node) => node.props.focusable === true && node.props.accessible === true,
    ) ?? []
  )
}

describe('ErrorBanner', () => {
  it('renders the message', async () => {
    await render(<ErrorBanner message="Could not save" />)

    expect(screen.getByText('Could not save')).toBeTruthy()
  })

  it('renders the optional detail line', async () => {
    await render(<ErrorBanner message="Could not save" detail="Check your connection" />)

    expect(screen.getByText('Could not save')).toBeTruthy()
    expect(screen.getByText('Check your connection')).toBeTruthy()
  })

  it.each([
    ['warning', 'bg-amber-accent/12'],
    ['error', 'bg-danger/12'],
    ['info', 'bg-wood-700/50'],
  ] as const)('styles the "%s" variant', async (variant, expectedClass) => {
    const result = await render(<ErrorBanner message="Boom" variant={variant} />)

    expect(rootClassName(result)).toContain(expectedClass)
  })

  it('defaults to the warning styling', async () => {
    const result = await render(<ErrorBanner message="Boom" />)

    expect(rootClassName(result)).toContain('bg-amber-accent/12')
  })

  it('invokes the action handler', async () => {
    const onPress = vi.fn()
    await render(
      <ErrorBanner message="Could not save" action={{ label: 'Retry', onPress }} />,
    )

    await fireEvent.press(screen.getByText('Retry'))

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Could not save')).toBeTruthy()
  })

  it('hides the banner and reports dismissal when the X is pressed', async () => {
    const onDismissed = vi.fn()
    const result = await render(<ErrorBanner message="Could not save" onDismissed={onDismissed} />)
    const [dismissButton] = pressables(result)

    expect(dismissButton).toBeTruthy()
    await fireEvent.press(dismissButton!)

    expect(screen.queryByText('Could not save')).toBeNull()
    expect(onDismissed).toHaveBeenCalledTimes(1)
  })

  it('keeps the banner visible when only the action is pressed', async () => {
    const onDismissed = vi.fn()
    const onPress = vi.fn()
    const result = await render(
      <ErrorBanner
        message="Could not save"
        onDismissed={onDismissed}
        action={{ label: 'Retry', onPress }}
      />,
    )

    expect(pressables(result)).toHaveLength(2)
    await fireEvent.press(screen.getByText('Retry'))

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(onDismissed).not.toHaveBeenCalled()
    expect(screen.getByText('Could not save')).toBeTruthy()
  })

  it('omits the dismiss control when dismissible is false', async () => {
    const result = await render(<ErrorBanner message="Could not save" dismissible={false} />)

    expect(pressables(result)).toHaveLength(0)
    expect(screen.getByText('Could not save')).toBeTruthy()
  })

  it('renders no dismiss control for a dismissed banner', async () => {
    const result = await render(<ErrorBanner message="Could not save" />)
    const [dismissButton] = pressables(result)

    await fireEvent.press(dismissButton!)

    expect(result.toJSON()).toBeNull()
  })
})

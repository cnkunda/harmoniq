import { Text, View } from 'react-native'

export type FretboardInfoPanelProps = {
  chordName: string | null
  chordFullName: string | null
  chordNotes: readonly string[]
  chordExtensions: readonly string[]
  cell: { row: number; fret: number } | null
  pulseKey: number
  fretGuideFooterHint: string | null
}

export function FretboardInfoPanel({
  chordName,
  chordFullName,
  chordNotes,
  chordExtensions,
  cell,
  pulseKey,
  fretGuideFooterHint,
}: FretboardInfoPanelProps) {
  return (
    <>
      {chordName && chordNotes.length > 0 ? (
        <View className="mt-2 border-t border-wood-600/20 pt-3">
          <View className="flex-row items-center">
            <View className="flex-row items-baseline gap-3 pr-4 border-r border-wood-600/20">
              <Text className="font-serif text-3xl tracking-tight text-amber-accent">
                {chordName}
              </Text>
              {chordFullName ? (
                <Text className="font-sans-medium text-[11px] uppercase tracking-widest text-amber-accent/85">
                  {chordFullName}
                </Text>
              ) : null}
            </View>
            <View className="px-4 border-r border-wood-600/20">
              <Text className="font-sans-medium text-[9px] uppercase tracking-wider text-amber-accent/85 mb-0.5">
                Notes
              </Text>
              <View className="flex-row items-center gap-1.5">
                {chordNotes.map((note, idx) => (
                  <View key={note} className="flex-row items-center gap-1.5">
                    {idx > 0 && (
                      <View className="h-1 w-1 rounded-full bg-amber-accent/30" />
                    )}
                    <Text className="font-sans-medium text-sm text-amber-accent">{note}</Text>
                  </View>
                ))}
              </View>
            </View>
            {chordExtensions.length > 0 ? (
              <View className="flex-1 pl-4">
                <Text className="font-sans-medium text-[9px] uppercase tracking-wider text-amber-accent/85 mb-1">
                  Extended harmony
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {chordExtensions.map((ext) => (
                    <View
                      key={ext}
                      className="rounded-full border border-wood-600/30 px-2 py-0.5"
                    >
                      <Text className="font-sans-medium text-[10px] text-amber-accent/85">
                        {ext}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <Text className="ml-auto font-mono text-[10px] text-muted-brown">Tap a note to identify position</Text>
          </View>
        </View>
      ) : null}

      {cell ? (
        <Text className="mt-2 font-mono text-[10px] text-muted-brown">
          Selected · string {cell.row + 1} (tab) · fret {cell.fret} · pulse #{pulseKey}
        </Text>
      ) : !fretGuideFooterHint && !(chordName && chordNotes.length > 0) ? (
        <Text className="mt-2 font-mono text-[10px] text-muted-brown">Tap a note to identify position</Text>
      ) : fretGuideFooterHint ? (
        <Text className="mt-2 font-mono text-[10px] text-muted-brown">{fretGuideFooterHint}</Text>
      ) : null}
    </>
  )
}

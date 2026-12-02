import type { ComponentProps } from 'react'

import { ChordCorrectionModal } from '@/components/ChordCorrectionModal'
import { NoteCorrectionPanel } from '@/components/NoteCorrectionPanel'
import { SessionNoteDetailModal } from '@/components/SessionNoteDetailModal'
import { toast } from '@/components/ToastConfig'
import { correctChord, correctSoloNote } from '@/src/api/analyze'
import {
  buildPatchedChordLesson,
  patchLessonSoloNotes,
  type NoteCorrection,
} from '@/src/session/studyCorrections'
import { useCorrectionStore } from '@/src/stores/correctionStore'
import { useLessonStore } from '@/src/stores/lessonStore'
import type { LessonJSON, SoloNote } from '@/src/types'
import { findSoloNoteIndexForSelection } from '@/src/utils/feedback'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[Study]')

type NoteDetail = ComponentProps<typeof SessionNoteDetailModal>['detail']

export type StudyCorrectionModalsProps = {
  lesson: LessonJSON | null
  sectionIndex: number
  jobId: string
  isDemo: boolean
  soloNotesForFeedback: SoloNote[]
  selectedNote: { string?: number; fret?: number; midi?: number } | null
  positionSec: number
  correctedChordEvents: ReadonlyArray<{ timestamp: number; chord: string; confidence: number }> | null
  selectionDetail: NoteDetail
  currentChordVoicing: string | null

  noteDetailOpen: boolean
  onCloseNoteDetail: () => void

  chordModalVisible: boolean
  chordModalIndex: number
  chordModalChord: string
  onCloseChordModal: () => void

  noteModalVisible: boolean
  noteModalIndex: number
  noteModalPitch: number
  noteModalDuration: number
  noteModalStartTime: number
  noteModalTechnique: string[] | undefined
  noteModalString: number | undefined
  noteModalFret: number | undefined
  onOpenNoteCorrection: (payload: {
    index: number
    pitch: number
    duration: number
    startTime: number
    technique: string[] | undefined
    string: number | undefined
    fret: number | undefined
  }) => void
  onCloseNoteCorrection: () => void
}

export function StudyCorrectionModals({
  lesson,
  sectionIndex,
  jobId,
  isDemo,
  soloNotesForFeedback,
  selectedNote,
  positionSec,
  correctedChordEvents,
  selectionDetail,
  currentChordVoicing,
  noteDetailOpen,
  onCloseNoteDetail,
  chordModalVisible,
  chordModalIndex,
  chordModalChord,
  onCloseChordModal,
  noteModalVisible,
  noteModalIndex,
  noteModalPitch,
  noteModalDuration,
  noteModalStartTime,
  noteModalTechnique,
  noteModalString,
  noteModalFret,
  onOpenNoteCorrection,
  onCloseNoteCorrection,
}: StudyCorrectionModalsProps) {
  const reportFeedback = useCorrectionStore((s) => s.reportFeedback)
  const applyChordCorrectionStore = useCorrectionStore((s) => s.applyChordCorrection)
  const applyNoteCorrectionStore = useCorrectionStore((s) => s.applyNoteCorrection)

  function notifyFeedbackSaved(result: { serverSynced: boolean; syncError?: string }) {
    if (result.serverSynced) {
      toast.success('Feedback saved')
    } else if (result.syncError) {
      toast.error(`Feedback saved on this device; server sync failed: ${result.syncError}`)
    } else {
      toast.success('Feedback saved on this device')
    }
  }

  async function reportSelectedNote() {
    if (!jobId) {
      toast.error('No analyzed song is loaded for feedback.')
      return
    }
    const index = findSoloNoteIndexForSelection(soloNotesForFeedback, {
      midi: selectedNote?.midi,
      timeSec: positionSec,
    })
    if (index < 0) {
      toast.error('Could not match this note to the transcribed solo line.')
      return
    }
    const note = soloNotesForFeedback[index]!
    try {
      const result = await reportFeedback(
        jobId,
        {
          feedback_type: 'note_correction',
          event_index: index,
          original_value: { pitch: note.pitch, duration: note.duration, start_time: note.start_time },
          corrected_value: {},
        },
        { syncToServer: !isDemo },
      )
      notifyFeedbackSaved(result)
      onCloseNoteDetail()
    } catch (e) {
      toast.error(`Could not save feedback: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  function correctSelectedNote() {
    const sourceNotes = lesson?.solo_notes?.notes?.length ? lesson.solo_notes.notes : soloNotesForFeedback
    const index = findSoloNoteIndexForSelection(sourceNotes, {
      midi: selectedNote?.midi,
      timeSec: positionSec,
    })
    if (index < 0) {
      toast.error('Could not match this note to the transcribed solo line.')
      return
    }
    const note = sourceNotes[index]!
    onOpenNoteCorrection({
      index,
      pitch: note.pitch,
      duration: note.duration,
      startTime: note.start_time,
      technique: (note as { technique?: string[] }).technique,
      string: selectedNote?.string,
      fret: selectedNote?.fret,
    })
    onCloseNoteDetail()
  }

  async function submitChordCorrection(idx: number, newChord: string) {
    const original = correctedChordEvents?.[idx]?.chord ?? 'N'
    if (jobId) {
      void reportFeedback(
        jobId,
        {
          feedback_type: 'chord_correction',
          event_index: idx,
          original_value: { chord: original },
          corrected_value: { chord: newChord },
        },
        { syncToServer: !isDemo },
      ).then(notifyFeedbackSaved).catch((e) => {
        toast.error(`Could not save feedback: ${e instanceof Error ? e.message : 'unknown error'}`)
      })
    }
    await applyChordCorrectionStore(jobId, idx, original, newChord)
    // Re-apply to lesson for immediate display
    if (lesson && jobId) {
      const updatedCorrections = useCorrectionStore.getState().getCorrections(jobId)
      const patched = correctedChordEvents?.map((ev, i) => {
        const c = updatedCorrections.chordCorrections.find((cc) => cc.eventIndex === i)
        return c ? { ...ev, chord: c.correctedChord, confidence: 1.0 } : ev
      })
      useLessonStore.getState().saveLesson(buildPatchedChordLesson(lesson, patched ?? []))
    }
    // Commit 153: sync to backend so the rebuilt MusicXML can be re-fetched.
    if (jobId && !isDemo) {
      void correctChord(jobId, idx, { chord: newChord })
        .then(() => useLessonStore.getState().requestScoreRefetch(jobId))
        .catch((e) => {
          log.debug('chord correction sync failed', e)
          toast.error(
            `Chord saved locally, but the score could not refresh: ${e instanceof Error ? e.message : 'unknown error'}`,
          )
        })
    }
  }

  function markChordWrong() {
    if (!jobId) {
      toast.error('No analyzed song is loaded for feedback.')
      return
    }
    const original = correctedChordEvents?.[chordModalIndex]?.chord ?? chordModalChord
    void reportFeedback(
      jobId,
      {
        feedback_type: 'wrong_chord',
        event_index: chordModalIndex,
        original_value: { chord: original },
        corrected_value: null,
      },
      { syncToServer: !isDemo },
    ).then(notifyFeedbackSaved).catch((e) => {
      toast.error(`Could not save feedback: ${e instanceof Error ? e.message : 'unknown error'}`)
    })
  }

  async function submitNoteCorrection(idx: number, corrected: NoteCorrection) {
    if (jobId) {
      void reportFeedback(
        jobId,
        {
          feedback_type: 'note_correction',
          event_index: idx,
          original_value: {
            pitch: noteModalPitch,
            duration: noteModalDuration,
            start_time: noteModalStartTime,
          },
          corrected_value: corrected,
        },
        { syncToServer: !isDemo },
      ).then(notifyFeedbackSaved).catch((e) => {
        toast.error(`Could not save feedback: ${e instanceof Error ? e.message : 'unknown error'}`)
      })
    }
    await applyNoteCorrectionStore(
      jobId,
      idx,
      { pitch: noteModalPitch, duration: noteModalDuration, start_time: noteModalStartTime },
      corrected,
    )
    // Re-apply to lesson (global index) and to the visible section copy.
    if (lesson && jobId) {
      useLessonStore.getState().saveLesson(
        patchLessonSoloNotes(
          lesson,
          sectionIndex,
          idx,
          { start_time: noteModalStartTime, pitch: noteModalPitch },
          corrected,
        ),
      )
    }
    // Commit 153: sync to backend so the rebuilt MusicXML can be re-fetched.
    if (jobId && !isDemo) {
      void correctSoloNote(jobId, idx, corrected)
        .then(() => useLessonStore.getState().requestScoreRefetch(jobId))
        .catch((e) => {
          log.debug('note correction sync failed', e)
          toast.error(
            `Note saved locally, but the score could not refresh: ${e instanceof Error ? e.message : 'unknown error'}`,
          )
        })
    }
  }

  function reportWrongNote(idx: number) {
    if (!jobId) {
      toast.error('No analyzed song is loaded for feedback.')
      return
    }
    const note = soloNotesForFeedback[idx]
    if (!note) {
      toast.error('Could not find the transcribed note for feedback.')
      return
    }
    void reportFeedback(
      jobId,
      {
        feedback_type: 'note_correction',
        event_index: idx,
        original_value: { pitch: note.pitch, duration: note.duration, start_time: note.start_time },
        corrected_value: {},
      },
      { syncToServer: !isDemo },
    ).then(notifyFeedbackSaved).catch((e) => {
      toast.error(`Could not save feedback: ${e instanceof Error ? e.message : 'unknown error'}`)
    })
  }

  return (
    <>
      <SessionNoteDetailModal
        detail={selectionDetail}
        visible={noteDetailOpen}
        onClose={onCloseNoteDetail}
        currentChordVoicing={currentChordVoicing}
        onReportIncorrect={() => void reportSelectedNote()}
        onCorrectNote={correctSelectedNote}
      />

      {/* Commit 110: Chord correction modal */}
      <ChordCorrectionModal
        visible={chordModalVisible}
        currentChord={chordModalChord}
        songKey={lesson?.key ?? null}
        eventIndex={chordModalIndex}
        onSelect={(idx, newChord) => void submitChordCorrection(idx, newChord)}
        onMarkWrong={markChordWrong}
        onClose={onCloseChordModal}
      />

      {/* Commit 110: Note correction panel */}
      <NoteCorrectionPanel
        visible={noteModalVisible}
        noteIndex={noteModalIndex}
        originalPitch={noteModalPitch}
        originalDuration={noteModalDuration}
        originalStartTime={noteModalStartTime}
        originalTechnique={noteModalTechnique}
        currentString={noteModalString}
        currentFret={noteModalFret}
        onSelect={(idx, corrected) => void submitNoteCorrection(idx, corrected)}
        onReportWrong={reportWrongNote}
        onClose={onCloseNoteCorrection}
      />
    </>
  )
}

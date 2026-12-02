import { File } from 'expo-file-system'
import {
  AudioManager,
  AudioRecorder,
  FileDirectory,
  FileFormat,
} from 'react-native-audio-api'

import type { RecordedTake, SessionRecorder } from '@/src/audio/recordSession.types'
import { globalAudioManager } from './GlobalAudioManager'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[recordSession]')

const MIME_TYPE = 'audio/m4a'

function toFileUri(path: string): string {
  if (path.startsWith('file://')) return path
  return `file://${path.startsWith('/') ? '' : '/'}${path}`
}

class NativeSessionRecorder implements SessionRecorder {
  private recorder: AudioRecorder | null = null
  private startedAtMs = 0
  private active = false
  private recorderInstanceId = `session-recorder-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

  isRecording(): boolean {
    return this.active
  }

  async start(): Promise<void> {
    if (this.active) return

    const perm = await AudioManager.requestRecordingPermissions()
    if (perm !== 'Granted') throw new Error('MIC_PERMISSION_DENIED')

    AudioManager.setSystemOptions({
      ios: { category: 'playAndRecord', mode: 'default', options: ['defaultToSpeaker'] },
    })
    await AudioManager.setAudioSessionActivity(true)

    const recorder = new AudioRecorder()
    recorder.enableFileOutput({
      channelCount: 1,
      format: FileFormat.M4A,
      directory: FileDirectory.Cache,
      fileName: `take-${Date.now()}`,
    })

    const result = await recorder.start()
    if (result.status === 'error') {
      await AudioManager.setAudioSessionActivity(false).catch((e) => {
        log.warn('failed to deactivate audio session after start error:', e)
      })
      throw new Error(`[recordSession] start failed: ${result.message}`)
    }

    this.recorder = recorder
    this.startedAtMs = Date.now()
    this.active = true

    globalAudioManager.registerInstance(
      this.recorderInstanceId,
      'audio-api-recorder',
      recorder,
      async () => {
        if (this.active) {
          await this.stop()
        }
      },
    )
  }

  async stop(): Promise<RecordedTake> {
    const recorder = this.recorder
    if (!recorder || !this.active) {
      return { durationMs: 0, audioBytes: new Uint8Array(0), mimeType: MIME_TYPE }
    }

    this.recorder = null
    this.active = false

    try {
      const result = await recorder.stop()
      if (result.status === 'error') {
        throw new Error(`[recordSession] stop failed: ${result.message}`)
      }

      const durationMs =
        result.duration > 0 ? result.duration * 1000 : Math.max(0, Date.now() - this.startedAtMs)
      const path = result.paths[0]
      if (!path) {
        return { durationMs, audioBytes: new Uint8Array(0), mimeType: MIME_TYPE }
      }

      const bytes = await new File(toFileUri(path)).bytes()
      return { durationMs, audioBytes: bytes, mimeType: MIME_TYPE }
    } finally {
      this.startedAtMs = 0
      await AudioManager.setAudioSessionActivity(false).catch((e) => {
        log.warn('failed to deactivate audio session:', e)
      })
      void globalAudioManager.unregisterInstance(this.recorderInstanceId)
    }
  }
}

export function createSessionRecorder(): SessionRecorder {
  return new NativeSessionRecorder()
}

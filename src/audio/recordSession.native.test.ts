import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => {
  const state = {
    permission: 'Granted' as 'Granted' | 'Denied' | 'Undetermined',
    startError: null as string | null,
    stopError: null as string | null,
    paths: ['/tmp/take.m4a'] as string[],
    duration: 1.5,
    sessionActivationError: null as Error | null,
  }

  class FakeRecorder {
    static instances: FakeRecorder[] = []
    private recording = false
    enableFileOutput = vi.fn((_options: unknown) => {})
    start = vi.fn(async () => {
      if (state.startError) return { status: 'error' as const, message: state.startError }
      this.recording = true
      return { status: 'success' as const }
    })
    stop = vi.fn(async () => {
      this.recording = false
      if (state.stopError) return { status: 'error' as const, message: state.stopError }
      return {
        status: 'success' as const,
        paths: state.paths,
        size: 0.1,
        duration: state.duration,
      }
    })
    isRecording = vi.fn(() => this.recording)
    clearOnAudioReady = vi.fn()

    constructor() {
      FakeRecorder.instances.push(this)
    }
  }

  return {
    state,
    FakeRecorder,
    AudioManager: {
      requestRecordingPermissions: vi.fn(async () => state.permission),
      setSystemOptions: vi.fn(),
      setAudioSessionActivity: vi.fn(async (_enabled: boolean) => {
        if (state.sessionActivationError) throw state.sessionActivationError
      }),
    },
    FileFormat: { M4A: 2 },
    FileDirectory: { Cache: 1 },
  }
})

const fileSystem = vi.hoisted(() => {
  const state = { bytes: new Uint8Array([1, 2, 3]), error: null as Error | null }
  class FakeFile {
    static instances: FakeFile[] = []
    uri: string
    bytes = vi.fn(async () => {
      if (state.error) throw state.error
      return state.bytes
    })

    constructor(uri: string) {
      this.uri = uri
      FakeFile.instances.push(this)
    }
  }
  return { state, FakeFile }
})

vi.mock('react-native-audio-api', () => ({
  AudioManager: api.AudioManager,
  AudioRecorder: api.FakeRecorder,
  FileFormat: api.FileFormat,
  FileDirectory: api.FileDirectory,
}))

vi.mock('expo-file-system', () => ({
  File: fileSystem.FakeFile,
}))

vi.mock('expo-audio', () => ({
  setAudioModeAsync: vi.fn(async () => {}),
}))

type NativeRecorder = ReturnType<typeof import('@/src/audio/recordSession.native')['createSessionRecorder']>

async function loadRecorder(): Promise<{
  recorder: NativeRecorder
  manager: typeof import('@/src/audio/GlobalAudioManager')['globalAudioManager']
}> {
  vi.resetModules()
  const recorderModule = await import('@/src/audio/recordSession.native')
  const managerModule = await import('@/src/audio/GlobalAudioManager')
  return { recorder: recorderModule.createSessionRecorder(), manager: managerModule.globalAudioManager }
}

const emptyBytes = new Uint8Array(0)

beforeEach(() => {
  api.state.permission = 'Granted'
  api.state.startError = null
  api.state.stopError = null
  api.state.paths = ['/tmp/take.m4a']
  api.state.duration = 1.5
  api.state.sessionActivationError = null
  api.AudioManager.requestRecordingPermissions.mockClear()
  api.AudioManager.setSystemOptions.mockClear()
  api.AudioManager.setAudioSessionActivity.mockClear()
  api.FakeRecorder.instances.length = 0
  fileSystem.state.bytes = new Uint8Array([1, 2, 3])
  fileSystem.state.error = null
  fileSystem.FakeFile.instances.length = 0
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('NativeSessionRecorder', () => {
  describe('start', () => {
    it('requests permission, configures audio-api file output, and registers with the audio manager', async () => {
      const { recorder, manager } = await loadRecorder()

      await recorder.start()

      expect(api.AudioManager.requestRecordingPermissions).toHaveBeenCalledTimes(1)
      expect(api.AudioManager.setSystemOptions).toHaveBeenCalledWith({
        ios: { category: 'playAndRecord', mode: 'default', options: ['defaultToSpeaker'] },
      })
      expect(api.AudioManager.setAudioSessionActivity).toHaveBeenCalledWith(true)
      expect(api.FakeRecorder.instances).toHaveLength(1)
      const recording = api.FakeRecorder.instances[0]!
      expect(recording.enableFileOutput).toHaveBeenCalledWith(
        expect.objectContaining({ channelCount: 1, format: api.FileFormat.M4A, directory: api.FileDirectory.Cache }),
      )
      expect(recording.start).toHaveBeenCalledTimes(1)
      expect(recorder.isRecording()).toBe(true)
      expect(manager.getInstanceCount('audio-api-recorder')).toBe(1)
    })

    it('is a no-op when already recording', async () => {
      const { recorder } = await loadRecorder()

      await recorder.start()
      await recorder.start()

      expect(api.AudioManager.requestRecordingPermissions).toHaveBeenCalledTimes(1)
      expect(api.FakeRecorder.instances).toHaveLength(1)
      expect(recorder.isRecording()).toBe(true)
    })

    it('throws MIC_PERMISSION_DENIED when permission is refused', async () => {
      api.state.permission = 'Denied'
      const { recorder, manager } = await loadRecorder()

      await expect(recorder.start()).rejects.toThrow('MIC_PERMISSION_DENIED')
      expect(recorder.isRecording()).toBe(false)
      expect(api.AudioManager.setAudioSessionActivity).not.toHaveBeenCalled()
      expect(api.FakeRecorder.instances).toHaveLength(0)
      expect(manager.getInstanceCount()).toBe(0)
    })

    it('rejects when the audio session cannot be activated', async () => {
      api.state.sessionActivationError = new Error('session boom')
      const { recorder, manager } = await loadRecorder()

      await expect(recorder.start()).rejects.toThrow('session boom')
      expect(recorder.isRecording()).toBe(false)
      expect(api.FakeRecorder.instances).toHaveLength(0)
      expect(manager.getInstanceCount()).toBe(0)
    })

    it('propagates a recorder start failure, deactivates the session, and stays inactive', async () => {
      api.state.startError = 'start boom'
      const { recorder, manager } = await loadRecorder()

      await expect(recorder.start()).rejects.toThrow('start boom')
      expect(recorder.isRecording()).toBe(false)
      expect(api.AudioManager.setAudioSessionActivity).toHaveBeenLastCalledWith(false)
      expect(manager.getInstanceCount()).toBe(0)
    })
  })

  describe('stop', () => {
    it('returns an empty take when never started', async () => {
      const { recorder } = await loadRecorder()

      const take = await recorder.stop()

      expect(take).toEqual({ durationMs: 0, audioBytes: emptyBytes, mimeType: 'audio/m4a' })
      expect(recorder.isRecording()).toBe(false)
    })

    it('returns recorded bytes, deactivates the session, and unregisters the instance', async () => {
      const { recorder, manager } = await loadRecorder()
      await recorder.start()

      const take = await recorder.stop()

      expect(fileSystem.FakeFile.instances[0]!.uri).toBe('file:///tmp/take.m4a')
      expect(take.audioBytes).toEqual(new Uint8Array([1, 2, 3]))
      expect(take.mimeType).toBe('audio/m4a')
      expect(take.durationMs).toBe(1500)
      expect(recorder.isRecording()).toBe(false)
      expect(api.AudioManager.setAudioSessionActivity).toHaveBeenLastCalledWith(false)
      await vi.waitFor(() => expect(manager.getInstanceCount('audio-api-recorder')).toBe(0))
    })

    it('returns an empty byte take when the recording has no path', async () => {
      api.state.paths = []
      const { recorder } = await loadRecorder()
      await recorder.start()

      const take = await recorder.stop()

      expect(take.audioBytes).toEqual(emptyBytes)
      expect(take.mimeType).toBe('audio/m4a')
      expect(take.durationMs).toBe(1500)
      expect(fileSystem.FakeFile.instances).toHaveLength(0)
      expect(recorder.isRecording()).toBe(false)
    })

    it('returns an empty take when stopped twice', async () => {
      const { recorder } = await loadRecorder()
      await recorder.start()

      const first = await recorder.stop()
      const second = await recorder.stop()

      expect(first.mimeType).toBe('audio/m4a')
      expect(second).toEqual({ durationMs: 0, audioBytes: emptyBytes, mimeType: 'audio/m4a' })
      expect(api.FakeRecorder.instances[0]!.stop).toHaveBeenCalledTimes(1)
    })

    it('propagates a recorder stop failure', async () => {
      api.state.stopError = 'stop boom'
      const { recorder } = await loadRecorder()
      await recorder.start()

      await expect(recorder.stop()).rejects.toThrow('stop boom')
      expect(recorder.isRecording()).toBe(false)
    })
  })

  describe('GlobalAudioManager integration', () => {
    it('cleanupAll stops an active recording through the registered cleanup', async () => {
      const { recorder, manager } = await loadRecorder()
      await recorder.start()
      expect(manager.getInstanceCount('audio-api-recorder')).toBe(1)

      await manager.cleanupAll()

      expect(recorder.isRecording()).toBe(false)
      expect(manager.getInstanceCount('audio-api-recorder')).toBe(0)
      expect(api.FakeRecorder.instances[0]!.stop).toHaveBeenCalledTimes(1)
    })
  })
})

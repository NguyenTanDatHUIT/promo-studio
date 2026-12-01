export {
  loadBuiltInPronDict,
  mergePronDict,
  normalizeVi,
  numberToVietnameseWords,
  readDigitsIndividually,
  type NormalizeTraceItem,
  type NormalizeViContext,
  type NormalizeViResult,
  type NumberStyleOptions,
  type PronDict,
  type PronDictEntry,
  type UnresolvedTerm,
} from './normalizeVi';
export {
  buildEdgeSsml,
  buildElevenLabsTextAndParams,
  buildVieNeuSegments,
  escapeXmlForSsml,
  formatEdgeRatePercent,
  sanitizeSpeechTags,
} from './ssml';
export {
  alignAsrWordsToSpoken,
  alignLineWords,
  alignSpokenBoundariesToDisplay,
  evenWordTimingsFallback,
  type AlignedWordTiming,
  type WhisperCliOptions,
} from './whisperAlign';
export {
  segmentViWithEnglish,
  type SegmentViWithEnglishResult,
  type SpokenSegment,
} from './englishSegments';
export {
  concatVoiceClips,
  measureLoudnessEbur128,
  mixAudioTracks,
  probeAudioDurationMs,
  stitchVoiceSegmentsCrossfade,
  trimLeadingTrailingSilence,
  writeSilentWav,
  type LoudnessReport,
  type MixAudioOptions,
  type MixAudioResult,
  type SfxEventInput,
  type StitchVoiceSegmentsResult,
  type VoiceClipInput,
  type VoiceSegmentInput,
} from './mix';
export {
  isMultilingualEdgeVoice,
  remapTrimmedSegmentWords,
  resolveMatchedEnglishVoice,
  shouldSegmentCodeSwitch,
  synthesizeCodeSwitchSegments,
  type SynthesizeCodeSwitchParams,
  type SynthesizeCodeSwitchResult,
} from './tts/codeSwitch';
export { edgeTtsProvider, parseEdgeWordBoundaryJson } from './tts/edge';
export { aggregateCharactersToWords, createElevenLabsProvider, estimateElevenLabsCharacters } from './tts/elevenlabs';
export { encodePcm16MonoWav, mockTtsProvider } from './tts/mock';
export {
  calculateSceneTimingFrames,
  computeLineTtsHash,
  findLinesAffectedByTerm,
  TtsService,
  type PreviewLineParams,
  type SynthesizedLineClip,
  type SynthesizeScriptVoiceParams,
  type TtsServiceDependencies,
} from './tts/ttsService';
export { createVieNeuProvider, type VieNeuConfig } from './tts/vieneu';
export type {
  TtsCapabilities,
  TtsProvider,
  TtsProviderId,
  TtsSynthesizeRequest,
  TtsSynthesizeResult,
  VoiceInfo,
} from './tts/types';

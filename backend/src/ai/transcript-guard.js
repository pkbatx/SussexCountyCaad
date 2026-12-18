// Whisper invents text when a clip has no speech (pager tones, squelch,
// dead air). These checks drop the invented parts using the per-segment
// statistics a faster-whisper server returns with response_format=verbose_json.

// Whisper normally flags a repetition loop at a compression ratio of 2.4, but
// dispatchers read each message twice, so real calls here measure 2.0 to 3.4
// while tone-only garbage measures 13 and up. The statistics cover a whole
// 30-second decoding window, not one sentence.
const MAX_COMPRESSION_RATIO = 6.0;
const NO_SPEECH_PROB = 0.8;
const LOW_LOGPROB = -0.7;
const STOCK_FILLER = new Set([
  "you",
  "thank you",
  "thanks",
  "thanks for watching",
  "thank you for watching",
  "bye",
  "bye bye"
]);
const STOCK_PATTERN = /(www\.|\.gov\b|\.com\b|subscribe|for more information visit)/i;

function isInventedSegment(segment) {
  const text = String(segment?.text || "").trim();
  if (!text) return true;
  // Endlessly repeated tokens compress far better than speech does.
  if (Number(segment.compression_ratio) > MAX_COMPRESSION_RATIO) return true;
  // no_speech_prob alone is unreliable on radio audio; require low confidence too.
  if (
    Number(segment.no_speech_prob) > NO_SPEECH_PROB &&
    Number(segment.avg_logprob) < LOW_LOGPROB
  ) {
    return true;
  }
  if (STOCK_FILLER.has(normalizeFiller(text))) return true;
  return STOCK_PATTERN.test(text);
}

function normalizeFiller(text) {
  return text.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
}

// Returns { text, droppedSegments, totalSegments }. Falls back to the plain
// text field when the server sent no segments.
function filterTranscript(json) {
  const segments = Array.isArray(json?.segments) ? json.segments : null;
  let text;
  let dropped = 0;
  if (segments) {
    const kept = segments.filter((segment) => !isInventedSegment(segment));
    dropped = segments.length - kept.length;
    text = kept.map((segment) => String(segment.text).trim()).join(" ");
  } else {
    text = String(json?.text || "");
  }
  text = text.replace(/\s+/g, " ").trim();
  if (!segments && STOCK_FILLER.has(normalizeFiller(text))) {
    text = "";
  }
  return {
    text,
    droppedSegments: dropped,
    totalSegments: segments ? segments.length : 0
  };
}

module.exports = { filterTranscript, isInventedSegment };

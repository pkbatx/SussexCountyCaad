const test = require("node:test");
const assert = require("node:assert/strict");
const { filterTranscript } = require("../../src/ai/transcript-guard");

// Segment statistics below are the values measured on real recordings.
test("drops a tone-only clip that decoded as a repeated token", () => {
  const result = filterTranscript({
    text: "A-1-M-S-S-S-S-S-S-S",
    segments: [
      { text: " A-1-M-S-S-S-S-S", no_speech_prob: 0.66, compression_ratio: 13.1, avg_logprob: -0.08 },
      { text: " S-S-S-S-S-S", no_speech_prob: 0.12, compression_ratio: 17.2, avg_logprob: -0.02 }
    ]
  });
  assert.equal(result.text, "");
  assert.equal(result.droppedSegments, 2);
});

test("drops a lone filler word from a silent clip", () => {
  const result = filterTranscript({
    text: "You",
    segments: [{ text: " You", no_speech_prob: 0.87, compression_ratio: 0.3, avg_logprob: -0.88 }]
  });
  assert.equal(result.text, "");
});

test("keeps a real dispatch, including repeats and a high no-speech segment", () => {
  const result = filterTranscript({
    segments: [
      { text: " 85 fire in the area 255 Beaver Run Road.", no_speech_prob: 0.4, compression_ratio: 2.0, avg_logprob: -0.29 },
      { text: " 85 fire in the area 255 Beaver Run Road.", no_speech_prob: 0.4, compression_ratio: 2.0, avg_logprob: -0.29 },
      { text: " 85 fire ground Bravo upon arrival 0035.", no_speech_prob: 0.78, compression_ratio: 0.8, avg_logprob: -0.36 }
    ]
  });
  assert.equal(
    result.text,
    "85 fire in the area 255 Beaver Run Road. 85 fire in the area 255 Beaver Run Road. 85 fire ground Bravo upon arrival 0035."
  );
  assert.equal(result.droppedSegments, 0);
});

test("keeps a twice-read dispatch whose window compresses above 2.4, drops the filler after it", () => {
  const result = filterTranscript({
    segments: [
      { text: " Franklin EMS, 151 Main Street, chest pain, that\u0027s Franklin EMS, 151 Main Street, chest pain.", no_speech_prob: 0.02, compression_ratio: 3.34, avg_logprob: -0.15 },
      { text: " Thank you.", no_speech_prob: 0.97, compression_ratio: 0.56, avg_logprob: -0.88 }
    ]
  });
  assert.equal(result.text, "Franklin EMS, 151 Main Street, chest pain, that\u0027s Franklin EMS, 151 Main Street, chest pain.");
  assert.equal(result.droppedSegments, 1);
});

test("keeps a quiet but real trailing segment", () => {
  const result = filterTranscript({
    segments: [{ text: " Fire ground Bravo upon arrival 0035.", no_speech_prob: 0.69, compression_ratio: 0.8, avg_logprob: -0.9 }]
  });
  assert.equal(result.text, "Fire ground Bravo upon arrival 0035.");
});

test("drops a stock web-address tail but keeps the dispatch before it", () => {
  const result = filterTranscript({
    segments: [
      { text: " Franklin EMS, 151 Main Street, chest pain.", no_speech_prob: 0.2, compression_ratio: 1.6, avg_logprob: -0.3 },
      { text: " For more information visit www.fema.gov", no_speech_prob: 0.5, compression_ratio: 0.9, avg_logprob: -0.5 }
    ]
  });
  assert.equal(result.text, "Franklin EMS, 151 Main Street, chest pain.");
});

test("passes plain text through when the server sent no segments", () => {
  assert.equal(filterTranscript({ text: " 43 fire, 6 Harborview Drive. " }).text, "43 fire, 6 Harborview Drive.");
});

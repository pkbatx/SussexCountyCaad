const fs = require("fs");
const { filterTranscript } = require("../transcript-guard");
const path = require("path");
const { Blob } = require("buffer");

const OPENAI_TRANSCRIBE_URL = "https://api.openai.com/v1/audio/transcriptions";

// TRANSCRIPTION_BASE_URL points transcription at any OpenAI-compatible server
// (e.g. a self-hosted Whisper) without touching chat or embeddings.
function transcribeUrl(config) {
  if (config.transcriptionBaseUrl) {
    return `${config.transcriptionBaseUrl.replace(/\/+$/, "")}/v1/audio/transcriptions`;
  }
  return OPENAI_TRANSCRIBE_URL;
}
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_EMBEDDINGS_URL = "https://api.openai.com/v1/embeddings";

async function complete({ config, systemPrompt, userPrompt }) {
  if (!config.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is required for JSON completion");
  }

  const startedAt = Date.now();
  const response = await fetch(OPENAI_CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: config.openaiModel || "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0
    })
  });

  const latencyMs = Date.now() - startedAt;
  const json = await response.json();

  if (!response.ok) {
    throw new Error(json.error?.message || "OpenAI JSON completion failed");
  }

  const content = json.choices?.[0]?.message?.content;
  return {
    content,
    model: json.model,
    usage: json.usage ?? null,
    latencyMs,
    provider: "openai"
  };
}

async function transcribe({ config, filePath, prompt, language }) {
  if (!config.openaiApiKey && !config.transcriptionBaseUrl) {
    throw new Error("OPENAI_API_KEY or TRANSCRIPTION_BASE_URL is required for transcription");
  }

  const buffer = fs.readFileSync(filePath);
  const blob = new Blob([buffer]);
  const form = new FormData();
  form.append("file", blob, path.basename(filePath));
  const model = config.openaiTranscriptionModel || "gpt-4o-transcribe";
  form.append("model", model);
  if (prompt) {
    form.append("prompt", prompt);
  }
  if (language) {
    form.append("language", language);
  }
  const selfHosted = Boolean(config.transcriptionBaseUrl);
  if (selfHosted) {
    // Self-hosted Whisper: its voice-activity filter garbles real dispatches,
    // so leave it off and ask for per-segment statistics instead, which let
    // us drop text the model invented over tones or dead air.
    form.append("vad_filter", "false");
    form.append("response_format", "verbose_json");
  }

  const startedAt = Date.now();
  const response = await fetch(transcribeUrl(config), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey || "local"}`
    },
    body: form
  });

  const latencyMs = Date.now() - startedAt;
  const json = await response.json();

  if (!response.ok) {
    throw new Error(json.error?.message || json.detail || "Transcription failed");
  }

  const filtered = selfHosted ? filterTranscript(json) : null;

  return {
    text: filtered ? filtered.text : json.text,
    droppedSegments: filtered ? filtered.droppedSegments : 0,
    model,
    usage: json.usage ?? null,
    latencyMs
  };
}

async function embedTexts({ config, input, model }) {
  if (!config.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is required for embeddings");
  }
  const startedAt = Date.now();
  const response = await fetch(OPENAI_EMBEDDINGS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: model || config.openaiEmbeddingsModel || "text-embedding-3-small",
      input
    })
  });
  const latencyMs = Date.now() - startedAt;
  const json = await response.json();
  if (!response.ok) {
    throw new Error(json.error?.message || "OpenAI embeddings failed");
  }
  return {
    embeddings: (json.data || []).map((item) => item.embedding),
    model: json.model,
    usage: json.usage ?? null,
    latencyMs
  };
}

module.exports = {
  complete,
  transcribe,
  embedTexts
};

let cachedKoreanVoice = null;
let audioUnlocked = false;

function findBestKoreanVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Prioriza voces locales nativas de Apple iPadOS/iOS (ej. Yuna)
  cachedKoreanVoice =
    voices.find((v) => v.lang === 'ko-KR' && v.localService) ||
    voices.find((v) => v.lang === 'ko-KR') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('ko')) ||
    null;

  return cachedKoreanVoice;
}

if ('speechSynthesis' in window) {
  findBestKoreanVoice();
  window.speechSynthesis.onvoiceschanged = () => {
    findBestKoreanVoice();
  };
}

/**
 * Desbloquea el motor de síntesis en Safari iPadOS tras el primer toque del usuario.
 */
export function unlockAudio() {
  if (audioUnlocked || !('speechSynthesis' in window)) return;
  try {
    const silent = new SpeechSynthesisUtterance('');
    silent.volume = 0;
    window.speechSynthesis.speak(silent);
    audioUnlocked = true;
  } catch (_) {
    // Silencioso
  }
}

export function stopAudio() {
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (_) {
      // Silencioso
    }
  }
}

/**
 * Reproduce texto en coreano (ko-KR) con control de velocidad y tono (pitch).
 * @param {string} text - Texto en Hangul a pronunciar.
 * @param {object} options - { rate?: number, pitch?: number, onEnd?: () => void }
 */
export function speakKorean(text, options = {}) {
  if (!text || !('speechSynthesis' in window)) {
    if (typeof options.onEnd === 'function') options.onEnd();
    return;
  }

  const { rate = 0.92, pitch = 1.0, onEnd = null } = options;

  try {
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(String(text).trim());
    utterance.lang = 'ko-KR';
    utterance.rate = rate;
    utterance.pitch = pitch;

    const voice = cachedKoreanVoice || findBestKoreanVoice();
    if (voice) {
      utterance.voice = voice;
    }

    if (typeof onEnd === 'function') {
      utterance.onend = () => onEnd();
      utterance.onerror = () => onEnd();
    }

    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn('Error reproduciendo TTS ko-KR:', err);
    if (typeof onEnd === 'function') onEnd();
  }
}

/**
 * Utilidad compartida de análisis Unicode de Batchim (consonante final Hangul)
 * para concordancia de partículas en estructuras y ejercicios.
 */
export function getBatchimInfo(word) {
  const clean = String(word || '').trim().replace(/[?.!,~"'()]/g, '');
  if (!clean) return { hasBatchim: false, isRieul: false };
  const code = clean.charCodeAt(clean.length - 1);
  if (code < 0xac00 || code > 0xd7a3) {
    return { hasBatchim: false, isRieul: false };
  }
  const jong = (code - 0xac00) % 28;
  return {
    hasBatchim: jong !== 0,
    isRieul: jong === 8 // 8 corresponde a ㄹ
  };
}
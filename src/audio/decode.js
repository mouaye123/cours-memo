/**
 * Décodage d'un fichier audio (webm/mp4) en PCM 16 kHz mono pour les
 * transcriptions différées. Utilise OfflineAudioContext (exact + rapide).
 */
import { downsampleLinear } from './pcm.js';

export async function decodeAudioTo16k(blob) {
  let AudioCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AudioCtor) {
    AudioCtor = window.OfflineAudioContext;
  }
  const arrayBuf = await blob.arrayBuffer();
  // 1) décode à la fréquence native via un AudioContext classique
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const decoded = await ac.decodeAudioData(arrayBuf.slice(0));
  ac.close?.().catch?.(() => {});
  // 2) rend à 16 kHz mono via un OfflineAudioContext dédié
  const off = new AudioCtor(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start(0);
  const rendered = await off.startRendering();
  let data = rendered.getChannelData(0);
  if (Math.abs(rendered.sampleRate - 16000) > 1) {
    data = downsampleLinear(data, rendered.sampleRate, 16000);
  }
  return new Float32Array(data); // copie propre, tableau "plain"
}

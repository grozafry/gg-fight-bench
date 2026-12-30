// Fight sound effects, synthesized with Web Audio (no audio files).
// Everything goes to a master bus that feeds both the speakers (mutable) and a recording stream,
// so exported videos always carry the sound even when the speakers are muted.
const Sfx = (() => {
  let ac = null, master, speakers, recDest, noiseBuf;
  let muted = false;
  try { muted = localStorage.getItem('gg-muted') === '1'; } catch { /* storage unavailable */ }

  function init() {
    if (ac) return;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = 0.7;
    speakers = ac.createGain();
    speakers.gain.value = muted ? 0 : 1;
    master.connect(speakers);
    speakers.connect(ac.destination);
    recDest = ac.createMediaStreamDestination();
    master.connect(recDest);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // Browsers only allow audio after a user gesture; call this from click handlers.
  function resume() {
    init();
    if (ac.state === 'suspended') ac.resume();
  }

  function env(g, t0, attack, dur, peak) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  function tone(t0, dur, { type = 'sine', f0, f1 = f0, gain = 0.5, attack = 0.005 }) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, attack, dur, gain);
    o.connect(g).connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function noise(t0, dur, { filter = 'lowpass', f0 = 1000, f1 = f0, q = 1, gain = 0.4, attack = 0.003 }) {
    const s = ac.createBufferSource(), bq = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf;
    bq.type = filter; bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, attack, dur, gain);
    s.connect(bq).connect(g).connect(master);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
  }

  const SOUNDS = {
    step(t) { tone(t, 0.07, { f0: 95, f1: 55, gain: 0.25 }); noise(t, 0.05, { f0: 400, gain: 0.12 }); },
    jump(t) { noise(t, 0.22, { filter: 'bandpass', f0: 300, f1: 1100, q: 2, gain: 0.25 }); },
    swing(t, o = {}) {
      if (o.sword) noise(t, 0.16, { filter: 'bandpass', f0: 1800, f1: 5200, q: 3, gain: 0.35 });
      else noise(t, o.heavy ? 0.22 : 0.14, { filter: 'bandpass', f0: 500, f1: 1500, q: 1.5, gain: o.heavy ? 0.35 : 0.25 });
    },
    hit(t, o = {}) {
      const k = Math.min(1, 0.45 + (o.dmg || 8) / 25);
      tone(t, 0.2, { f0: 150, f1: 42, gain: 0.9 * k });
      noise(t, 0.09, { f0: 1600, f1: 300, gain: 0.55 * k });
      if (o.sword) { noise(t, 0.12, { filter: 'highpass', f0: 4500, gain: 0.35 }); tone(t, 0.25, { type: 'triangle', f0: 2600, gain: 0.08 }); }
      if ((o.dmg || 0) >= 15) tone(t + 0.01, 0.45, { f0: 70, f1: 32, gain: 0.7 });
    },
    block(t, o = {}) {
      const base = o.sword ? 900 : 620;
      [1, 1.59, 2.48].forEach((m, i) => tone(t, 0.35 - i * 0.07, { type: 'triangle', f0: base * m, gain: 0.22 / (i + 1) }));
      noise(t, 0.04, { filter: 'highpass', f0: 3000, gain: 0.25 });
    },
    parry(t) {
      [1568, 2349, 3136].forEach((f, i) => tone(t + i * 0.015, 0.8, { f0: f, gain: 0.16 }));
      noise(t, 0.05, { filter: 'highpass', f0: 5000, gain: 0.2 });
    },
    whoosh(t) { noise(t, 0.3, { filter: 'bandpass', f0: 350, f1: 1400, q: 1.2, gain: 0.3 }); },
    miss(t) { noise(t, 0.12, { filter: 'bandpass', f0: 800, f1: 400, q: 1, gain: 0.1 }); },
    throw(t) {
      noise(t, 0.05, { f0: 2500, gain: 0.2 });
      tone(t + 0.12, 0.4, { f0: 110, f1: 35, gain: 0.9 });
      noise(t + 0.12, 0.2, { f0: 900, f1: 200, gain: 0.5 });
    },
    splat(t) { tone(t, 0.3, { f0: 90, f1: 40, gain: 0.8 }); noise(t, 0.15, { filter: 'bandpass', f0: 1800, q: 1, gain: 0.4 }); },
    knockdown(t) { tone(t + 0.15, 0.35, { f0: 80, f1: 40, gain: 0.6 }); noise(t + 0.15, 0.2, { f0: 500, gain: 0.3 }); },
    bell(t) { [880, 1320, 1760].forEach((f, i) => tone(t, 1.0, { f0: f, gain: 0.18 / (i + 1) })); },
    ko(t) {
      tone(t, 1.5, { f0: 75, f1: 24, gain: 1.0 });
      noise(t, 1.1, { f0: 700, f1: 80, gain: 0.6 });
      [440, 660].forEach((f) => tone(t + 0.05, 1.4, { type: 'triangle', f0: f, f1: f * 0.7, gain: 0.08 }));
    },
    decision(t) { [523, 659, 784].forEach((f, i) => tone(t + i * 0.12, 0.6, { type: 'triangle', f0: f, gain: 0.18 })); },
    impact(t) {
      noise(t, 0.5, { filter: 'bandpass', f0: 200, f1: 2500, q: 0.8, gain: 0.25 });
      tone(t + 0.45, 1.2, { f0: 58, f1: 36, gain: 0.9 });
      noise(t + 0.45, 0.4, { f0: 600, f1: 100, gain: 0.4 });
    },
  };

  return {
    resume,
    play(name, opts) {
      if (!ac || !SOUNDS[name]) return;
      SOUNDS[name](ac.currentTime + 0.01, opts);
    },
    // Audio track for MediaRecorder (null until audio has been started by a click).
    audioTrack() { return recDest ? recDest.stream.getAudioTracks()[0] : null; },
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      try { localStorage.setItem('gg-muted', m ? '1' : '0'); } catch { /* storage unavailable */ }
      if (speakers) speakers.gain.value = m ? 0 : 1;
    },
  };
})();

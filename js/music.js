/* 五行夜渡 · 原创五声配乐。只借用音效已经解锁的上下文和总线，无独立计时器。 */
window.ASG = window.ASG || {};

(() => {
  const major = [0, 2, 4, 7, 9];
  const minor = [0, 3, 5, 7, 10];

  // 每行八拍，第一对音为铺底声部，其后为 [拍位, 五声音级, 力度, 是否滑入]。
  // 0 是主音，5 高一八度，负数为低音。留出的空拍让琴音自然散开。
  const moon = {
    root: 62, scale: major, bpm: 68,
    phrases: [
      [[-5,-2], [0,3], [0.77,4,.74], [1.45,5,1,true], [3.54,3,.83], [5.1,1,.8], [6,2]],
      [[-6,-3], [0.3,1], [1.74,-1,.76], [2.27,1,.92], [3.6,3], [5.88,2,.8], [6.5,1,.64]],
      [[-7,-4], [0,0], [1.2,2,.75], [1.94,3,.96,true], [4.39,6,.7], [5,5], [6.63,4,.74]],
      [[-5,-2], [0,3], [1.58,2], [2.35,1,.8], [3.38,-2,.7], [4.2,0,1,true], [6.6,-2,.55]],
      [[-5,-2], [0,3,.84], [0.67,4,.7], [1.5,5], [2.86,6,.8], [3.4,7,.95], [5,6,.72], [6.31,5]],
      [[-6,-3], [0,4], [2.2,3,.85], [3.08,2], [4.43,1,.76], [5.5,-1,.81], [6.33,1,.7]],
      [[-7,-4], [0.42,-2], [1.24,0,.85], [2.5,3], [3.66,4,.67], [4,5,.83,true], [6.7,3,.8]],
      [[-5,-2], [0,2], [1.04,1,.82], [2.68,-2,.75], [3.46,0], [5.74,5,.54]],
    ],
  };

  const ferry = {
    root: 55, scale: major, bpm: 81,
    phrases: [
      [[-5,-2], [0,0,.9], [0.58,2,.8], [1,3], [2.42,5], [3.07,6,.76], [4.9,8,.92,true], [6.24,7,.8]],
      [[-4,-1], [0.08,6], [1.82,4,.73], [2.3,3,.62], [3,4], [4.44,6,.8], [5.78,5], [6.4,3,.65]],
      [[-3,0], [0,2], [0.96,3,.76], [1.76,5,1,true], [3.65,7,.88], [4.35,6,.57], [4.92,5], [6.57,4,.75]],
      [[-7,-4], [0,3], [1.33,1,.7], [2.06,3], [3.65,4,.85], [4.42,6,.88], [6.29,1,.8]],
      [[-5,-2], [0,0,.82], [0.55,2,.65], [1.08,3], [2.57,5,.9], [3.31,7], [4.12,8,.83,true], [6.05,10,.72]],
      [[-6,-3], [0.32,9], [1.9,8,.8], [2.8,7], [4.36,5,.75], [5.08,4], [6.67,2,.8]],
      [[-4,-1], [0,1], [1.32,3,.8], [2.07,4], [3.52,6,.95,true], [5.19,5,.67], [6.26,3]],
      [[-5,-2], [0,2,.96], [1,1,.76], [2.45,0], [4.05,3,.61], [5.5,5,.76]],
    ],
  };

  const embers = {
    root: 59, scale: minor, bpm: 74,
    phrases: [
      [[-5,-2], [0,-2], [1.51,0,.83], [2.36,1], [4.17,3,1,true], [5.81,2,.76], [6.5,0]],
      [[-6,-3], [0,-1], [1.8,2], [3.09,4,.76], [3.72,3,.89], [5.37,2], [7.13,-1,.58]],
      [[-4,-2], [0,1], [1.66,0,.78], [2.34,1,.73], [3,3], [4.64,5,.85,true], [6.77,3,.81]],
      [[-5,-2], [0,2], [1.04,1,.8], [2.74,-2], [4.17,0], [6.9,-5,.64]],
      [[-5,-2], [0,-2], [0.8,0,.69], [1.5,1,.82], [2.15,3], [4.67,6,.89], [5.46,5,.8], [6.46,3]],
      [[-6,-3], [0.37,4], [1.97,2,.87], [2.7,-1,.93], [4.2,2,.85], [6.17,0,.6]],
      [[-4,-2], [0,1], [0.75,3,.84], [1.8,5], [3.75,6], [5.03,5,.74], [5.8,3,.68], [6.4,2]],
      [[-5,-2], [0,1], [1.67,-2,.7], [2.5,0,.95,true], [4.64,3,.57], [6.18,0,.7]],
    ],
  };

  // 守关战保留第三章的调式，将旋律压低，以错落的短音加强紧迫感。
  const duel = {
    root: 59, scale: minor, bpm: 96,
    phrases: [
      [[-5,-2], [0,-5,1.1], [1.48,-2,.75], [2,1], [2.7,0,.8], [4,-5], [4.73,-2,.77], [5.49,3], [7,2,.8]],
      [[-6,-3], [0,-6], [1,-3,.84], [2.23,-1], [3,2,.87], [4.46,-3], [5.18,4,.8], [6,3], [6.71,2,.67]],
      [[-4,-2], [0,-4], [0.83,-2,.74], [1.51,1], [2.53,3,.96,true], [4,-4], [5.5,5,.81], [6.45,3]],
      [[-5,-2], [0,-5], [1.45,2,.93], [2.23,1], [3,-2,.8], [4,0], [5.13,-5,.7], [6.4,-2,.79]],
    ],
  };
  const chapters = [moon, ferry, embers];

  function pitch(score, degree) {
    const midi = score.root + score.scale[(degree % 5 + 5) % 5] + Math.floor(degree / 5) * 12;
    return 440 * 2 ** ((midi - 69) / 12);
  }

  const pads = new WeakMap();
  function padWave(ctx) {
    if (!pads.has(ctx)) {
      const spectrum = Float32Array.from([0, 1, .34, .15, .12, .053, .023]);
      pads.set(ctx, ctx.createPeriodicWave(new Float32Array(spectrum.length), spectrum));
    }
    return pads.get(ctx);
  }

  const reference = 392; // G4
  let sample;
  // 只合成一次拨弦采样。琴弦刚性让高次泛音略高于整倍数，且更快衰减。
  // 每一对 x、y 代表一个泛音，以固定角度转动并逐步缩小。
  function zither(ctx) {
    if (sample) return sample;
    const rate = 24000;
    sample = ctx.createBuffer(1, rate * 3.2, rate);
    const data = sample.getChannelData(0);
    for (let h = 1; h <= 18; h++) {
      const omega = reference * 2 * Math.PI / rate * h * (1 + .00005 * h * h);
      const loss = 1.24 + .3 * h ** 1.5;
      const decay = Math.exp(-loss / rate);
      const c = Math.cos(omega) * decay;
      const s = Math.sin(omega) * decay;
      let x = 0;
      let y = Math.sin(h * .44) / (h ** 1.2);
      const length = Math.min(data.length, Math.ceil(7 * rate / loss));
      for (let i = 0; i < length; i++) {
        data[i] += x;
        const next = x * c - y * s;
        y = x * s + y * c;
        x = next;
      }
    }
    return sample;
  }

  class Ensemble {
    constructor(engine, score) {
      this.ctx = engine.sfx.ctx;
      this.master = engine.sfx.master;
      this.score = score;
      this.world = engine.world;
      this.beat = 60 / score.bpm;
      this.voices = new Set();
      this.strings = zither(this.ctx);
      this.pad = padWave(this.ctx);

      // 四个短延时模拟空间反射。每个通道只衰减一次，不形成反馈。
      this.output = this.ctx.createGain();
      this.output.connect(this.master);
      this.room = this.ctx.createGain();
      this.room.connect(this.output);
      const air = this.ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = 2350;
      this.room.connect(air);
      for (const [seconds, volume] of [[.064,.14], [.137,.103], [.219,.072], [.354,.05]]) {
        const delay = this.ctx.createDelay(seconds + .01);
        const wet = this.ctx.createGain();
        delay.delayTime.value = seconds;
        wet.gain.value = volume;
        air.connect(delay);
        delay.connect(wet);
        wet.connect(this.output);
      }

      // 暂停恢复后从已用时间对应的乐句续奏，首领战另起一段。
      const elapsed = score === duel || engine.elapsed < .2 ? 0 : engine.elapsed;
      this.measure = Math.floor(elapsed / (8 * this.beat));
      this.start = this.ctx.currentTime + .035 - elapsed % (8 * this.beat);
      this.next = 0;
    }

    play(source, at, duration, pan, envelope) {
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      for (const [offset, level] of envelope) {
        gain.gain.linearRampToValueAtTime(level, at + offset);
      }
      source.connect(gain);
      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = pan;
        gain.connect(panner);
        panner.connect(this.room);
      } else {
        gain.connect(this.room);
      }
      this.voices.add(source);
      source.onended = () => {
        this.voices.delete(source);
        source.disconnect();
        if (this.closing && !this.voices.size) this.output.disconnect();
      };
      source.start(at);
      source.stop(at + duration);
    }

    chord(at, span, notes) {
      for (let i = 0; i < notes.length; i++) {
        const level = i ? .008 : .012;
        const duration = span + 1.3;
        const pan = i ? .62 : -.54;
        const osc = this.ctx.createOscillator();
        osc.setPeriodicWave(this.pad);
        osc.frequency.value = pitch(this.score, notes[i]);
        osc.detune.setValueAtTime(pan * 10, at);
        osc.detune.linearRampToValueAtTime(-pan * 9, at + duration * .6);
        osc.detune.linearRampToValueAtTime(pan * 5, at + duration);
        this.play(osc, at, duration, pan, [
          [Math.min(1.1, span * .36), level], [span * .78, level * .73], [duration, 0],
        ]);
      }
    }

    pluck(at, note, velocity = 1, slide) {
      const duration = this.score === duel ? 1.45 : 2.28;
      const level = velocity * .054;
      const source = this.ctx.createBufferSource();
      source.buffer = this.strings;
      const rate = pitch(this.score, note) / reference;
      // 偶尔从下方滑入主音，随后以细微的揉弦收尾。
      source.playbackRate.setValueAtTime(rate * (slide ? .927 : 1.008), at);
      source.playbackRate.linearRampToValueAtTime(rate, at + (slide ? .14 : .063));
      source.playbackRate.linearRampToValueAtTime(rate * 1.006, at + .42);
      source.playbackRate.linearRampToValueAtTime(rate * .995, at + .67);
      source.playbackRate.linearRampToValueAtTime(rate * .998, at + 1.11);
      const pan = Math.sin(note * 2.3 + this.measure) * .23;
      this.play(source, at, duration, pan, [
        [.004, level], [.19, level * .78], [.48, level * .55], [duration * .62, level * .168], [duration, 0],
      ]);
    }

    update(elapsed) {
      this.elapsed = elapsed;
      const now = this.ctx.currentTime;
      const bar = 8 * this.beat;
      const ahead = now + .15;
      // 音频时钟独立于渲染帧率。跳过卡顿期间错过的音，避免同帧齐响。
      if (this.start + bar <= now) {
        const missed = Math.floor((now - this.start) / bar);
        this.measure += missed;
        this.start += missed * bar;
        this.next = 0;
      }
      while (this.start < ahead) {
        const phrases = this.score.phrases;
        const phrase = phrases[this.measure % phrases.length];
        if (this.next === 0) {
          const at = Math.max(this.start, now + .005);
          const span = this.start + bar - at;
          if (span > .3) this.chord(at, span, phrase[0]);
          this.next = 1;
        }
        while (this.next < phrase.length) {
          const [beat, note, velocity, slide] = phrase[this.next];
          const at = this.start + beat * this.beat;
          if (at > ahead) return;
          if (at >= now - .05) this.pluck(Math.max(at, now + .005), note, velocity, slide);
          this.next++;
        }
        this.next = 0;
        this.measure++;
        this.start += bar;
      }
    }

    stop() {
      this.closing = true;
      const at = this.ctx.currentTime;
      if (this.ctx.state !== 'running' || !this.voices.size) {
        this.output.disconnect();
        for (const source of this.voices) {
          source.onended = null;
          source.disconnect();
          source.stop(at);
        }
        this.voices.clear();
        return;
      }
      this.output.gain.setValueAtTime(1, at);
      this.output.gain.linearRampToValueAtTime(0, at + .035);
      for (const source of this.voices) source.stop(at + .04);
    }
  }

  let current = null;
  ASG.Music = {
    enabled: true,

    update(engine) {
      const sfx = engine.sfx;
      if (!this.enabled || engine.state !== 'playing' || document.hidden ||
          !sfx.master || sfx.muted || sfx.ctx?.state !== 'running' ||
          window.navigator?.userActivation?.hasBeenActive === false) {
        this.stop();
        return;
      }
      const level = engine.world.levelIndex;
      let score = chapters[level] || moon;
      if (score === embers) {
        const range = current?.score === duel ? 650 : 500;
        if (engine.entities.some(e => e.type === 'boss' && !e.dead &&
            Math.abs(e.spawnX - engine.player.x) <= range)) score = duel;
      }
      if (!current || current.master !== sfx.master || current.score !== score ||
          current.world !== engine.world || current.elapsed > engine.elapsed) {
        this.stop();
        current = new Ensemble(engine, score);
      }
      current.update(engine.elapsed);
    },

    stop() {
      current?.stop();
      current = null;
    },

    toggle() {
      this.enabled = !this.enabled;
      if (!this.enabled) this.stop();
      try { window.localStorage.setItem('stickline.music', this.enabled ? '1' : '0'); } catch {}
      return this.enabled;
    },
  };
  try { ASG.Music.enabled = window.localStorage.getItem('stickline.music') !== '0'; } catch {}
})();

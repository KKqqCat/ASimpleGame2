/** 每关分别保留最佳用时和两个可跨局完成的额外挑战。存储不可用时仍能在本页通关。 */
window.ASG = window.ASG || {};

ASG.Progress = class {
  static key = 'stickline.progress.v1';
  static trialKey = 'stickline.trial.v1';

  constructor() {
    this.records = ASG.Levels.map(() => null);
    this.trialBest = null;
    this.persistent = true;
    this.load();
  }

  // 每种记录单独解析，连战数据损坏时单章进度仍可读写。
  read(key) {
    let text;
    try {
      text = window.localStorage.getItem(key);
    } catch {
      this.persistent = false;
      return null;
    }
    try { return JSON.parse(text); } catch { return null; }
  }

  load() {
    const data = this.read(ASG.Progress.key);
    if (Array.isArray(data)) {
      for (let i = 0; i < this.records.length; i++) {
        const record = data[i];
        if (!Number.isFinite(record?.time) || record.time <= 0) continue;
        this.merge(i, record);
      }
    }
    const trial = this.read(ASG.Progress.trialKey);
    if (Number.isFinite(trial?.time) && trial.time > 0 && Number.isInteger(trial.score) && trial.score >= 0) {
      this.mergeTrial(trial.time, trial.score);
    }
  }

  merge(index, run) {
    const best = this.records[index];
    this.records[index] = {
      time: Math.min(run.time, best?.time ?? Infinity),
      spirits: best?.spirits || run.spirits === true,
      enemies: best?.enemies || run.enemies === true,
    };
  }

  mergeTrial(time, score) {
    this.trialBest = {
      time: Math.min(time, this.trialBest?.time ?? Infinity),
      score: Math.max(score, this.trialBest?.score ?? 0),
    };
  }

  get cleared() { return this.records.every(Boolean); }

  get next() {
    const index = this.records.indexOf(null);
    return index < 0 ? 0 : index;
  }

  unlocked(index) {
    return index >= 0 && index < this.records.length && this.records.slice(0, index).every(Boolean);
  }

  record(engine) {
    if (!engine.win || !engine.elapsed || engine.demoInput) return;
    if (engine.trial && !engine.lastChapter) return;
    // 合并其他标签页在这局期间完成的挑战。
    this.load();
    if (engine.trial) {
      this.mergeTrial(engine.elapsed, engine.score);
    } else {
      this.merge(engine.world.levelIndex, {
        time: engine.elapsed,
        spirits: engine.collected === engine.spiritTotal,
        enemies: engine.kills === engine.enemyTotal,
      });
    }
    try {
      const key = engine.trial ? ASG.Progress.trialKey : ASG.Progress.key;
      window.localStorage.setItem(key, JSON.stringify(engine.trial ? this.trialBest : this.records));
      this.persistent = true;
    } catch {
      this.persistent = false;
    }
  }
};

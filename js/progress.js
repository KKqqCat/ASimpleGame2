/** 每关分别保留最佳用时和两个可跨局完成的额外挑战。存储不可用时仍能在本页通关。 */
window.ASG = window.ASG || {};

ASG.Progress = class {
  static key = 'stickline.progress.v1';

  constructor() {
    this.records = ASG.Levels.map(() => null);
    this.persistent = true;
    this.load();
  }

  load() {
    try {
      const data = JSON.parse(window.localStorage.getItem(ASG.Progress.key));
      if (!Array.isArray(data)) return;
      for (let i = 0; i < this.records.length; i++) {
        const record = data[i];
        if (!Number.isFinite(record?.time) || record.time <= 0) continue;
        this.merge(i, record);
      }
    } catch {
      this.persistent = false;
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

  get next() {
    const index = this.records.indexOf(null);
    return index < 0 ? 0 : index;
  }

  unlocked(index) {
    return index >= 0 && index < this.records.length && this.records.slice(0, index).every(Boolean);
  }

  record(engine) {
    if (!engine.win || !engine.elapsed || engine.demoInput) return;
    // 合并其他标签页在这局期间完成的挑战。
    this.load();
    this.merge(engine.world.levelIndex, {
      time: engine.elapsed,
      spirits: engine.collected === engine.spiritTotal,
      enemies: engine.kills === engine.world.enemies.length,
    });
    try {
      window.localStorage.setItem(ASG.Progress.key, JSON.stringify(this.records));
      this.persistent = true;
    } catch {
      this.persistent = false;
    }
  }
};

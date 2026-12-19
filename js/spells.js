/** 技能说明、施法入口与出生特效共用一张表。持续命中判定留给各技能实体。 */
window.ASG = window.ASG || {};

ASG.Spells = {
  gold: {
    name: '流金波', hint: '光波沿坡前行，可穿透敌人。', sound: 'wave', shape: 'spark',
    create: (p, x, y) => new ASG.GoldWave(x, y, p.facing),
  },
  wood: {
    name: '青风刃', hint: '月牙风刃可贯穿一列敌人。', sound: 'wood', shape: 'leaf',
    create: (p, x, y) => new ASG.WindBlade(x, y, p.facing),
  },
  water: {
    name: '玄冰落', hint: '冰锥优先砸向前方近敌。', sound: 'water', shape: 'shard',
    create: (p) => new ASG.IcePillar(p.x + p.facing * 110),
  },
  fire: {
    name: '赤焰线', hint: '向前射出长距离光束。', sound: 'fire', shape: 'spark',
    create: (p, x, y) => new ASG.FireLaser(x, y, p.facing, p),
  },
  earth: {
    name: '磐石盾', hint: '护盾持续三秒，可重复施放。', sound: 'earth', shape: 'shard',
    create(p, x, y, engine) {
      const shield = engine.activeShield;
      if (!shield) return new ASG.EarthShield(p);
      shield.refresh();
      return null;
    },
  },
};

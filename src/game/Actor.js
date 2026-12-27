import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Character } from './Character.js';

/** Shared state for the player and the five bots. */
export class Actor {
  constructor(game, def, index) {
    this.game = game;
    this.id = def.id;
    this.name = def.name;
    this.team = def.team;
    this.isPlayer = !!def.isPlayer;
    this.isBot = !def.isPlayer;
    this.index = index;
    this.def = def;
    this.look = def.look;
    this.teamDef = CONFIG.TEAMS[this.team];

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.health = CONFIG.PLAYER.maxHealth;
    this.alive = true;
    this.respawnTimer = 0;
    this.spawnProtectUntil = 0;
    this.lastShotTime = -10;
    this.lastDamageTime = -10;
    this.kills = 0;
    this.deaths = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;

    this.character = new Character({
      look: def.look,
      teamColor: this.teamDef.color,
      isPlayer: this.isPlayer,
      name: def.name,
      hasHpBar: !this.isPlayer,
      hpColor: CONFIG.TEAMS[this.team].hp,
      castShadow: !!(game.world && game.world.characterShadows),
    });
    game.scene.add(this.character.root);
  }

  get maxHealth() {
    return this.isPlayer ? CONFIG.PLAYER.maxHealth : CONFIG.BOT.maxHealth;
  }

  get radius() {
    return this.isPlayer ? CONFIG.PLAYER.radius : CONFIG.BOT.radius;
  }

  get height() {
    return this.isPlayer ? CONFIG.PLAYER.height : CONFIG.BOT.height;
  }

  get eyeHeight() {
    return this.isPlayer ? 1.55 : 1.5;
  }

  isShielded(now) {
    return now < this.spawnProtectUntil;
  }

  /** Sync the character root to the logical position and look direction. */
  syncVisual() {
    const ch = this.character;
    ch.root.position.copy(this.pos);
    ch.root.rotation.y = this.yaw;
    ch.setVisible(this.alive);
  }

  updateCharacter(dt, speed = 0, grounded = true, reload = 0) {
    this.syncVisual();
    this.character.update(dt, { speed, grounded, reload });
  }
}

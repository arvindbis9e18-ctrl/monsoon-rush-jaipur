import { clamp, formatDuration } from '../game/utils.js';

/** DOM overlay controller: menus, HUD, kill feed, hit markers and results. */
export class UI {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      boot: $('boot'),
      fatal: $('fatal'),
      fatalCopy: $('fatal-copy'),
      hud: $('hud'),
      touch: $('touch-controls'),
      menu: $('menu'),
      pause: $('pause'),
      result: $('result'),
      playBtn: $('play-btn'),
      howBtn: $('how-btn'),
      howPanel: $('how-panel'),
      pauseBtn: $('pause-btn'),
      pauseSummary: $('pause-summary'),
      resumeBtn: $('resume-btn'),
      pauseRestartBtn: $('pause-restart-btn'),
      pauseMenuBtn: $('pause-menu-btn'),
      aimSetting: $('aim-setting'),
      reloadBtn: $('btn-reload'),
      bootBar: $('boot-bar'),
      bootStep: $('boot-step'),
      bootPercent: $('boot-percent'),
      bootProgress: document.querySelector('.boot-progress'),
      bootQuality: $('boot-quality'),
      againBtn: $('again-btn'),
      resultMenuBtn: $('result-menu-btn'),
      resultKicker: $('result-kicker'),
      resultTitle: $('result-title'),
      resultCopy: $('result-copy'),
      resultScore0: $('result-score-marigold'),
      resultScore1: $('result-score-monsoon'),
      statKills: $('stat-kills'),
      statAccuracy: $('stat-accuracy'),
      statTime: $('stat-time'),
      score0: $('score-marigold'),
      score1: $('score-monsoon'),
      matchStatus: $('match-status'),
      timer: $('timer'),
      clock: document.querySelector('.clock'),
      feed: $('kill-feed'),
      crosshair: $('crosshair'),
      hitmarker: $('hitmarker'),
      respawn: $('respawn-notice'),
      respawnCount: $('respawn-count'),
      healthValue: $('health-value'),
      healthFill: $('health-fill'),
      shieldNote: $('shield-note'),
      reloadLabel: $('reload-label'),
      ammoMag: $('ammo-mag'),
      ammoReserve: $('ammo-reserve'),
      reloadFill: $('reload-fill'),
      vignette: $('vignette'),
      damageFlash: $('damage-flash'),
      lookHint: $('look-hint'),
      rotateHint: $('rotate-hint'),
    };

    this.last = {};
    this.timers = {};
    this.howOpen = false;
    this.endedHidden = false;
    this.respawningActive = false;
    this.pauseAuto = false;
    this.bootTimer = null;
    this.touchMode = false;
    this.enemyAimOn = false;
    this.crosshairHiddenNow = false;
    this.reloadAttention = false;

    this.el.howBtn.addEventListener('click', () => {
      this.howOpen = !this.howOpen;
      this.el.howPanel.classList.toggle('hidden', !this.howOpen);
      this.el.howBtn.setAttribute('aria-expanded', String(this.howOpen));
      this.el.howBtn.textContent = this.howOpen ? 'HIDE CONTROLS' : 'HOW TO PLAY';
    });
  }

  bindHandlers(h) {
    this.handlers = h;
    const on = (el, fn) => {
      if (!el) return;
      el.addEventListener('click', (e) => {
        e.preventDefault();
        fn();
      });
    };
    on(this.el.playBtn, () => h.onPlay());
    on(this.el.pauseBtn, () => h.onPause());
    on(this.el.resumeBtn, () => h.onResume());
    on(this.el.pauseRestartBtn, () => h.onRestart());
    on(this.el.againBtn, () => h.onRestart());
    on(this.el.pauseMenuBtn, () => h.onMenu());
    on(this.el.resultMenuBtn, () => h.onMenu());
  }

  setBootProgress(percent, message) {
    const p = clamp(Math.round(percent), 0, 100);
    if (this.el.bootBar) this.el.bootBar.style.width = `${p}%`;
    if (this.el.bootPercent) this.el.bootPercent.textContent = `${p}%`;
    if (message && this.el.bootStep) this.el.bootStep.textContent = message;
    if (this.el.bootProgress) this.el.bootProgress.setAttribute('aria-valuenow', String(p));
  }

  setBootQuality(text) {
    if (this.el.bootQuality && text) this.el.bootQuality.textContent = text;
  }

  hideBoot() {
    document.documentElement.classList.remove('is-loading');
    const boot = this.el.boot;
    if (!boot) return;
    boot.classList.add('leaving');
    clearTimeout(this.bootTimer);
    this.bootTimer = setTimeout(() => boot.classList.add('hidden'), 520);
  }

  showBootError(message) {
    document.documentElement.classList.remove('is-loading');
    if (this.el.boot) this.el.boot.classList.add('hidden');
    if (this.el.menu) this.el.menu.classList.add('hidden');
    if (this.el.fatalCopy) {
      this.el.fatalCopy.textContent =
        message ||
        'This game needs WebGL. Open it in a recent version of Chrome on Android or on desktop.';
    }
    if (this.el.fatal) this.el.fatal.classList.remove('hidden');
  }

  /* ------------------------------------------------------------------ */
  /* Screen visibility                                                  */
  /* ------------------------------------------------------------------ */

  showMenu() {
    this.hidePause();
    this.hideResult();
    this.hideHud();
    this.showTouch(false);
    clearTimeout(this.timers.rotate);
    this.el.rotateHint.classList.add('quiet');
    this.el.menu.classList.remove('hidden');
    this.el.menu.scrollTop = 0;
  }

  hideMenu() {
    this.el.menu.classList.add('hidden');
    this.howOpen = false;
    this.el.howPanel.classList.add('hidden');
    this.el.howBtn.setAttribute('aria-expanded', 'false');
    this.el.howBtn.textContent = 'HOW TO PLAY';
  }

  showHud() {
    this.el.hud.classList.remove('hidden');
  }

  hideHud() {
    this.el.hud.classList.add('hidden');
  }

  showTouch(visible) {
    this.el.touch.classList.toggle('hidden', !visible);
  }

  resetTransient() {
    this.clearFeed();
    this.last = {};
    this.endedHidden = false;
    this.respawningActive = false;
    this.pauseAuto = false;
    this.enemyAimOn = false;
    this.crosshairHiddenNow = false;
    this.reloadAttention = false;
    if (this.el.reloadBtn) this.el.reloadBtn.classList.remove('attention');
    this.el.crosshair.classList.remove('enemy', 'spread', 'hidden-ch');
    this.el.hitmarker.classList.remove('show', 'kill');
    this.el.vignette.classList.remove('low');
    this.el.damageFlash.classList.remove('hit');
    this.el.respawn.classList.add('hidden');
    clearTimeout(this.timers.crosshair);
    clearTimeout(this.timers.hit);
    clearTimeout(this.timers.damage);
  }

  resetForMatch(touchMode) {
    this.touchMode = !!touchMode;
    this.hideMenu();
    this.hidePause();
    this.hideResult();
    this.resetTransient();
    this.el.lookHint.classList.remove('used');
    this.el.result.classList.remove('victory', 'defeat');
    // Show the landscape hint for a short while, then get it out of the view.
    clearTimeout(this.timers.rotate);
    this.el.rotateHint.classList.remove('quiet');
    this.timers.rotate = setTimeout(() => this.el.rotateHint.classList.add('quiet'), 8000);
  }

  markLookHintUsed() {
    if (this.el.lookHint) this.el.lookHint.classList.add('used');
  }

  /* ------------------------------------------------------------------ */
  /* Pause                                                              */
  /* ------------------------------------------------------------------ */

  showPause(summary) {
    this.el.pauseSummary.textContent = summary;
    this.el.pause.classList.remove('hidden');
    this.pauseAuto = false;
    const eyebrow = this.el.pause.querySelector('.eyebrow');
    if (eyebrow) eyebrow.textContent = 'TAKE A BREATH';
    if (this.el.aimSetting) this.el.aimSetting.classList.toggle('hidden', !this.touchMode);
  }

  setPauseAutoNote(auto) {
    if (this.pauseAuto === auto) return;
    this.pauseAuto = auto;
    const eyebrow = this.el.pause.querySelector('.eyebrow');
    if (eyebrow) eyebrow.textContent = auto ? 'AUTO-PAUSED' : 'TAKE A BREATH';
  }

  hidePause() {
    this.el.pause.classList.add('hidden');
    this.pauseAuto = false;
  }

  /* ------------------------------------------------------------------ */
  /* Result                                                             */
  /* ------------------------------------------------------------------ */

  showResult(data) {
    this.hidePause();
    this.hideHud();
    this.showTouch(false);
    const win = data.victory;
    this.el.result.classList.toggle('victory', win);
    this.el.result.classList.toggle('defeat', !win);
    this.el.resultKicker.textContent = win ? 'ROOFTOPS SECURED' : 'THE STORM TOOK IT';
    this.el.resultTitle.textContent = win ? 'VICTORY' : 'DEFEAT';
    this.el.resultCopy.textContent = win
      ? 'The Marigold crew rules the rooftops of Jaipur. The Pink City is yours tonight.'
      : 'The Monsoon crew swept the rooftops tonight. Regroup, reload and run it back.';
    this.el.resultScore0.textContent = String(data.scores[0]);
    this.el.resultScore1.textContent = String(data.scores[1]);
    this.el.statKills.textContent = String(data.kills);
    this.el.statAccuracy.textContent = `${Math.round(data.accuracy * 100)}%`;
    this.el.statTime.textContent = formatDuration(data.duration);
    this.el.result.classList.remove('hidden');
    this.el.result.scrollTop = 0;
  }

  hideResult() {
    this.el.result.classList.add('hidden');
  }

  /* ------------------------------------------------------------------ */
  /* Kill feed / notices                                                */
  /* ------------------------------------------------------------------ */

  pushKill(killer, victim) {
    const item = document.createElement('div');
    item.className = 'feed-item';
    if (killer.isPlayer || victim.isPlayer) item.classList.add('you');
    const skull =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a8 8 0 0 0-8 8c0 2.6 1.2 4.5 3 5.8V19a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-3.2c1.8-1.3 3-3.2 3-5.8a8 8 0 0 0-8-8zm-3 8.2a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zm6 0a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM10 17h4l-2 2z"/></svg>';
    item.innerHTML =
      `<span class="p${killer.team}">${killer.name}</span>` +
      skull +
      `<span class="p${victim.team}">${victim.name}</span>`;
    this.appendFeed(item);
  }

  pushNotice(text) {
    const item = document.createElement('div');
    item.className = 'feed-item notice';
    item.textContent = text;
    this.appendFeed(item);
  }

  appendFeed(item) {
    const feed = this.el.feed;
    if (!feed) return;
    feed.appendChild(item);
    while (feed.children.length > 4) feed.removeChild(feed.firstChild);
    setTimeout(() => {
      if (!item.isConnected) return;
      item.classList.add('out');
      setTimeout(() => {
        if (item.parentNode) item.parentNode.removeChild(item);
      }, 430);
    }, 4600);
  }

  clearFeed() {
    if (this.el.feed) this.el.feed.replaceChildren();
  }

  /* ------------------------------------------------------------------ */
  /* Per-frame HUD                                                      */
  /* ------------------------------------------------------------------ */

  updateHud(d) {
    const c = this.last;
    const el = this.el;

    // Scores.
    if (d.scores[0] !== c.s0) {
      c.s0 = d.scores[0];
      el.score0.textContent = String(d.scores[0]);
    }
    if (d.scores[1] !== c.s1) {
      c.s1 = d.scores[1];
      el.score1.textContent = String(d.scores[1]);
    }

    // Clock.
    if (d.timeText !== c.timeText) {
      c.timeText = d.timeText;
      el.timer.textContent = d.timeText;
    }
    if (d.statusText !== c.statusText) {
      c.statusText = d.statusText;
      el.matchStatus.textContent = d.statusText;
    }
    if (d.urgent !== c.urgent) {
      c.urgent = d.urgent;
      el.clock.classList.toggle('urgent', d.urgent);
    }
    if (d.sudden !== c.sudden) {
      c.sudden = d.sudden;
      el.clock.classList.toggle('sudden', d.sudden);
    }

    // Health.
    const pct = clamp((d.health / d.maxHealth) * 100, 0, 100);
    const healthRounded = Math.max(0, Math.ceil(d.health));
    if (healthRounded !== c.healthNum) {
      c.healthNum = healthRounded;
      el.healthValue.textContent = String(healthRounded);
    }
    if (pct !== c.healthPct) {
      c.healthPct = pct;
      el.healthFill.style.width = `${pct}%`;
    }
    const low = pct <= 32;
    const mid = pct <= 60 && !low;
    if (low !== c.low) {
      c.low = low;
      el.healthFill.classList.toggle('low', low);
    }
    if (mid !== c.mid) {
      c.mid = mid;
      el.healthFill.classList.toggle('mid', mid);
    }
    const vignetteLow = low && d.health > 0 && !d.respawning;
    if (vignetteLow !== c.vignetteLow) {
      c.vignetteLow = vignetteLow;
      el.vignette.classList.toggle('low', vignetteLow);
    }

    if (d.shielding !== c.shielding) {
      c.shielding = d.shielding;
      el.shieldNote.classList.toggle('on', d.shielding);
    }

    // Ammo and reload.
    if (d.ammo !== c.ammo) {
      c.ammo = d.ammo;
      el.ammoMag.textContent = String(d.ammo);
    }
    if (d.reserve !== c.reserve) {
      c.reserve = d.reserve;
      el.ammoReserve.textContent = String(d.reserve);
    }
    let label = '';
    if (d.resupply) label = 'RESUPPLY';
    else if (d.reloading) label = 'RELOADING';
    else if (d.empty) label = 'RELOAD';
    if (label !== c.reloadLabel) {
      c.reloadLabel = label;
      el.reloadLabel.textContent = label;
    }
    const reloadWidth = d.reloading ? Math.round(d.reloadProgress * 100) : d.resupply ? 100 : 0;
    if (reloadWidth !== c.reloadWidth) {
      c.reloadWidth = reloadWidth;
      el.reloadFill.style.width = `${reloadWidth}%`;
    }
    const barEmpty = !d.reloading && (d.empty || d.resupply);
    if (barEmpty !== c.barEmpty) {
      c.barEmpty = barEmpty;
      el.reloadFill.classList.toggle('empty', barEmpty);
    }

    // Reload button hint for touch players.
    const attention = !d.reloading && d.empty;
    if (attention !== this.reloadAttention) {
      this.reloadAttention = attention;
      if (this.el.reloadBtn) this.el.reloadBtn.classList.toggle('attention', attention);
    }

    // Respawn overlay.
    if (d.respawning !== this.respawningActive) {
      this.respawningActive = d.respawning;
      el.respawn.classList.toggle('hidden', !d.respawning);
    }
    if (d.respawning) {
      const secs = Math.max(0, d.respawnSeconds).toFixed(1);
      if (secs !== c.respawnText) {
        c.respawnText = secs;
        el.respawnCount.textContent = secs;
      }
    }
    this.applyCrosshairHidden();
  }

  applyCrosshairHidden() {
    const hide = this.respawningActive || this.endedHidden;
    if (hide === this.crosshairHiddenNow) return;
    this.crosshairHiddenNow = hide;
    this.el.crosshair.classList.toggle('hidden-ch', hide);
  }

  updateRespawnSeconds(secs) {
    // Small helper for tests/debug; normal path goes through updateHud.
    this.el.respawnCount.textContent = Math.max(0, secs).toFixed(1);
  }

  pulseShot() {
    const ch = this.el.crosshair;
    ch.classList.add('spread');
    clearTimeout(this.timers.crosshair);
    this.timers.crosshair = setTimeout(() => ch.classList.remove('spread'), 85);
  }

  setEnemyAim(on) {
    const value = !!on;
    if (value === this.enemyAimOn) return;
    this.enemyAimOn = value;
    this.el.crosshair.classList.toggle('enemy', value);
  }

  crosshairHidden(hidden) {
    this.endedHidden = !!hidden;
    this.applyCrosshairHidden();
  }

  hitMarker(kill) {
    const h = this.el.hitmarker;
    h.classList.remove('show', 'kill');
    void h.offsetWidth;
    h.classList.add('show');
    if (kill) h.classList.add('kill');
    clearTimeout(this.timers.hit);
    this.timers.hit = setTimeout(() => h.classList.remove('show', 'kill'), 470);
  }

  damageFlash() {
    const f = this.el.damageFlash;
    f.classList.remove('hit');
    void f.offsetWidth;
    f.classList.add('hit');
    clearTimeout(this.timers.damage);
    this.timers.damage = setTimeout(() => f.classList.remove('hit'), 460);
  }
}

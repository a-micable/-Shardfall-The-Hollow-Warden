import { G, TOTAL_SHARDS, TOTAL_BOTS, v3 } from './state.js';
import { fx, project, drawTexts } from './fx.js';

const $ = (id) => document.getElementById(id);

export function initUI() {
  const el = {
    hp: $('hpFill'), hpChip: $('hpChip'), hpBar: $('hpBar'), sta: $('staFill'), staBar: $('staBar'),
    pips: [...document.querySelectorAll('.pip')], focusFill: $('focusFill'), flasks: $('flaskN'), spell: $('spellCd'), spellIcon: $('spellIcon'),
    coins: $('coinN'), shards: $('shardN'), bots: $('botN'),
    boss: $('boss'), bossName: $('bossName'), bossFill: $('bossFill'), bossChip: $('bossChip'),
    prompt: $('prompt'), banner: $('banner'), big: $('big'), bigT: $('bigT'), bigS: $('bigS'), timer: $('timer'),
    flash: $('flash'), ov: $('ov'), hud: $('hud'), lvl: $('lvlN'), cache: $('cache'),
  };
  const ctx = el.ov.getContext('2d');
  let promptText = '', bannerT = 0, bigT = 0, hpChip = 100, bossChip = 1, lastCoins = -1;

  const ui = {
    el,
    beginFrame() { promptText = ''; },
    prompt(t) { if (!promptText) promptText = t; },
    banner(t) { el.banner.textContent = t; el.banner.classList.add('on'); bannerT = performance.now() + 2600; },
    bigBanner(title, sub, kind = 'gold', dur = 3.2) {
      el.bigT.textContent = title; el.bigS.textContent = sub || '';
      el.big.className = 'on ' + kind; bigT = performance.now() + dur * 1000;
    },
    hideBig() { el.big.className = ''; bigT = 0; },
    timer(t) { if (t === null) { el.timer.classList.remove('on'); return; } el.timer.classList.add('on'); el.timer.textContent = t.toFixed(1); el.timer.classList.toggle('warn', t < 8); },
    bossBar(on, name) { el.boss.classList.toggle('on', on); if (name) el.bossName.textContent = name; if (on) bossChip = 1; },
    update(dtReal) {
      const P = G.player;
      const hpPct = P.hp / P.maxHp * 100;
      el.hp.style.width = hpPct + '%';
      hpChip = Math.max(hpPct, hpChip - dtReal * (G.time - P.lastHurt > 0.6 ? 40 : 0));
      if (hpChip < hpPct) hpChip = hpPct;
      el.hpChip.style.width = hpChip + '%';
      el.hpBar.style.width = (P.maxHp * 2.4) + 'px';
      el.staBar.style.width = (P.maxSta * 2.0) + 'px';
      el.sta.style.width = Math.max(0, P.sta / P.maxSta * 100) + '%';
      el.sta.classList.toggle('low', P.sta <= 0);
      const f = P.focus;
      el.pips.forEach((p, i) => { p.classList.toggle('full', f >= (i + 1) * 100); p.style.setProperty('--fill', Math.max(0, Math.min(1, (f - i * 100) / 100))); });
      el.flasks.textContent = P.flasks;
      el.spellIcon.classList.toggle('cd', P.spellCd > 0);
      el.spell.textContent = P.spellCd > 0 ? Math.ceil(P.spellCd) : '';
      if (G.stats.coins !== lastCoins) { el.coins.textContent = G.stats.coins; if (lastCoins >= 0) { el.coins.parentElement.classList.remove('bump'); void el.coins.offsetWidth; el.coins.parentElement.classList.add('bump'); } lastCoins = G.stats.coins; }
      el.shards.textContent = `${G.stats.shards}/${TOTAL_SHARDS}`;
      el.bots.textContent = `${G.stats.bots}/${TOTAL_BOTS}`;
      el.lvl.textContent = P.level;
      // boss
      const B = G.boss;
      if (B && el.boss.classList.contains('on')) {
        const pct = B.hp / B.maxHp;
        el.bossFill.style.width = pct * 100 + '%';
        if (G.time - B.lastHit > 0.8) bossChip = Math.max(pct, bossChip - dtReal * 0.35);
        if (bossChip < pct) bossChip = pct;
        el.bossChip.style.width = bossChip * 100 + '%';
        el.boss.classList.toggle('p2', B.phase === 2);
      }
      el.prompt.textContent = promptText; el.prompt.classList.toggle('on', !!promptText);
      const nowMs = performance.now();
      if (bannerT && nowMs > bannerT) { el.banner.classList.remove('on'); bannerT = 0; }
      if (bigT && nowMs > bigT) { el.big.className = ''; bigT = 0; }
      el.flash.style.background = `rgba(${fx.flashColor},${fx.flash * 0.5})`;
      el.hud.style.setProperty('--hurt', Math.max(0, 1 - (G.time - P.lastHurt) * 2) * 0.6 + (P.hp / P.maxHp < 0.25 ? 0.25 + Math.sin(G.time * 6) * 0.1 : 0));
    },
    drawOverlay(cam) {
      const c = el.ov, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      if (G.state === 'title') return;
      const P = G.player;
      // enemy bars
      for (const e of G.enemies) {
        if (e.dead || e.isBoss) continue;
        const recent = G.time - e.lastHit < 4 || G.lockTarget === e;
        if (!recent) continue;
        const s = project(e.pos.clone().add(v3(0, e.height + 0.55, 0)), cam, w, h); if (!s) continue;
        const bw = e.brute ? 90 : 56;
        ctx.fillStyle = 'rgba(12,8,18,0.75)'; ctx.fillRect(s.x - bw / 2 - 2, s.y - 2, bw + 4, 9);
        ctx.fillStyle = '#d9473f'; ctx.fillRect(s.x - bw / 2, s.y, bw * e.hp / e.maxHp, 5);
        ctx.fillStyle = '#ffcf5a'; ctx.fillRect(s.x - bw / 2, s.y + 5, bw * (1 - e.poise / e.maxPoise), 2);
        if (e.frozen > 0) { ctx.fillStyle = '#ffd36f'; ctx.font = '700 11px "Chakra Petch",sans-serif'; ctx.textAlign = 'center'; ctx.fillText('IMMOBILIZED', s.x, s.y - 8); }
      }
      // lock-on reticle
      const L = G.lockTarget;
      if (L && !L.dead) {
        const s = project(L.pos.clone().add(v3(0, L.height * (L.isBoss ? 0.62 : 0.55), 0)), cam, w, h);
        if (s) {
          const t = G.time, r = 13 + Math.sin(t * 6) * 2;
          ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(t * 1.2);
          ctx.strokeStyle = '#fff4d6'; ctx.lineWidth = 2; ctx.shadowColor = '#ffb340'; ctx.shadowBlur = 10;
          for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(r + 7, -4); ctx.lineTo(r + 7, 4); ctx.closePath(); ctx.stroke(); }
          ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff4d6'; ctx.fill();
          ctx.restore();
        }
      }
      // bot help bubbles
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const b of G.bots) {
        if (b.phase !== 'wait') continue;
        const d = b.pos.distanceTo(P.pos); if (d > 30) continue;
        const s = project(b.pos.clone().add(v3(0, 1.75, 0)), cam, w, h); if (!s) continue;
        const a = Math.min(1, (30 - d) / 8); ctx.globalAlpha = a;
        const txt = d < 9 ? b.hint : 'Help!';
        ctx.font = '700 14px "Chakra Petch",sans-serif'; const tw = ctx.measureText(txt).width + 16;
        ctx.fillStyle = '#fff'; roundRect(ctx, s.x - tw / 2, s.y - 13 + Math.sin(G.time * 4 + b.pos.x) * 2, tw, 24, 12); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s.x - 5, s.y + 10); ctx.lineTo(s.x + 5, s.y + 10); ctx.lineTo(s.x, s.y + 17); ctx.fill();
        ctx.fillStyle = '#1a2036'; ctx.fillText(txt, s.x, s.y + Math.sin(G.time * 4 + b.pos.x) * 2);
        ctx.globalAlpha = 1;
      }
      // lost cache marker
      if (G.lostCache) {
        const s = project(G.lostCache.pos.clone().add(v3(0, 2.4, 0)), cam, w, h);
        if (s) { ctx.font = '700 13px "Chakra Petch",sans-serif'; ctx.fillStyle = '#ffd36f'; ctx.fillText(`◆ ${G.lostCache.coins}`, s.x, s.y); }
      }
      drawTexts(ctx, cam, w, h);
    },
  };
  return ui;
}
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

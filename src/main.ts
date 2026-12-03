import gearCatalog from '../data/gear.json';
import { playWinterSfx } from './audio.ts';
import { buildAmazonUrl, type GearItem } from './affiliate.ts';

declare const __AMAZON_AFFILIATE_TAG__: string | undefined;
const AFFILIATE_TAG =
  typeof __AMAZON_AFFILIATE_TAG__ !== 'undefined' ? __AMAZON_AFFILIATE_TAG__ : '';

const BEST_SCORE_KEY = 'snowrider3d_html5_best_v3';
const TOTAL_GIFTS_KEY = 'snowrider3d_html5_total_gifts_v1';
const SLED_SKIN_KEY = 'snowrider3d_html5_sled_v2';
const LOGICAL_W = 960;
const LOGICAL_H = 540;

interface SledTheme {
  id: string;
  name: string;
  req: number;
  deck: string;
  rails: string;
  trim: string;
}

const SLED_THEMES: SledTheme[] = [
  { id: 'wood', name: 'Classic Red Wood', req: 0, deck: '#DC2626', rails: '#78350F', trim: '#FDE68A' },
  { id: 'santa', name: 'Santa Gold Sleigh', req: 5, deck: '#B91C1C', rails: '#FACC15', trim: '#FFFFFF' },
  { id: 'mint', name: 'Mint Cruiser', req: 10, deck: '#10B981', rails: '#064E3B', trim: '#D1FAE5' },
  { id: 'cobalt', name: 'Cobalt Racer', req: 15, deck: '#0284C7', rails: '#38BDF8', trim: '#E0F2FE' },
  { id: 'candy', name: 'Candy Cane', req: 22, deck: '#F43F5E', rails: '#FFFFFF', trim: '#FDA4AF' },
  { id: 'carbon', name: 'Shadow Carbon', req: 30, deck: '#0F172A', rails: '#F97316', trim: '#94A3B8' },
  { id: 'royal', name: 'Royal Violet', req: 40, deck: '#7C3AED', rails: '#FACC15', trim: '#EDE9FE' },
  { id: 'aurora', name: 'Aurora Pro', req: 55, deck: '#06B6D4', rails: '#EC4899', trim: '#FEF08A' },
];

const ZONES = [
  { name: 'Morning Slopes', skyTop: '#38BDF8', skyBot: '#E0F2FE', peak: '#7DD3FC', snowTop: '#E2F1FC', snowBot: '#FFFFFF' },
  { name: 'Pine Gorge', skyTop: '#0369A1', skyBot: '#BAE6FD', peak: '#38BDF8', snowTop: '#DBEAFE', snowBot: '#F8FAFC' },
  { name: 'Ice Cavern', skyTop: '#1E1B4B', skyBot: '#38BDF8', peak: '#312E81', snowTop: '#CFFAFE', snowBot: '#ECFEFF' },
  { name: 'Blizzard Peak', skyTop: '#0F172A', skyBot: '#475569', peak: '#334155', snowTop: '#CBD5E1', snowBot: '#F1F5F9' },
];

interface SnowWasmExports {
  memory: WebAssembly.Memory;
  reset(seed: number): void;
  step(dt: number, steer: number, jump: number, relaxed: number): number;
  state_ptr(): number;
  render_items_ptr(): number;
  render_items_len(): number;
  track_edges_ptr(): number;
  sled_screen_ptr(): number;
  particles_ptr(): number;
  particles_len(): number;
}

const canvas = document.getElementById('snow-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const canvasFrame = document.getElementById('canvas-frame')!;

const hudZone = document.getElementById('hud-zone')!;
const hudScore = document.getElementById('hud-score')!;
const hudGifts = document.getElementById('hud-gifts')!;
const hudTricks = document.getElementById('hud-tricks')!;
const hudBest = document.getElementById('hud-best')!;
const activeSledLabel = document.getElementById('active-sled-label')!;
const unlockedCount = document.getElementById('unlocked-count')!;
const relaxedCheck = document.getElementById('relaxed-mode') as HTMLInputElement;
const contrastCheck = document.getElementById('contrast-mode') as HTMLInputElement;
const gamepadStatus = document.getElementById('gamepad-status')!;
const openGarageBtn = document.getElementById('open-garage-btn')!;
const theaterBtn = document.getElementById('theater-btn')!;
const fullscreenBtn = document.getElementById('fullscreen-btn')!;
const muteBtn = document.getElementById('mute-btn')!;
const pauseBtn = document.getElementById('pause-btn')!;
const restartBtn = document.getElementById('restart-btn')!;
const titleOverlay = document.getElementById('title-overlay')!;
const titleBest = document.getElementById('title-best')!;
const titleGifts = document.getElementById('title-gifts')!;
const startPlayBtn = document.getElementById('start-play-btn')!;
const titleGarageBtn = document.getElementById('title-garage-btn')!;
const garageOverlay = document.getElementById('garage-overlay')!;
const closeGarageBtn = document.getElementById('close-garage-btn')!;
const garageGiftsTotal = document.getElementById('garage-gifts-total')!;
const garageGrid = document.getElementById('garage-grid')!;
const crashOverlay = document.getElementById('crash-overlay')!;
const crashSummary = document.getElementById('crash-summary')!;
const nextUnlockNote = document.getElementById('next-unlock-note')!;
const crashRetry = document.getElementById('crash-retry')!;
const crashGarage = document.getElementById('crash-garage')!;
const btnLeft = document.getElementById('btn-left')!;
const btnJump = document.getElementById('btn-jump')!;
const btnRight = document.getElementById('btn-right')!;
const gearList = document.getElementById('gear-list')!;

let wasm: SnowWasmExports | null = null;
let bestScore = readNumber(BEST_SCORE_KEY);
let lifetimeGifts = readNumber(TOTAL_GIFTS_KEY);
let activeSledId = 'wood';
let screenMode: 'title' | 'playing' | 'crashed' = 'title';
let muted = false;
let paused = false;
let lastZone = 0;
let zoneBannerTimer = 0;
let zoneBannerText = '';
let lastTs = performance.now();

const keys = { left: false, right: false, jump: false };
const touch = { left: false, right: false, jump: false };

const flakes = Array.from({ length: 64 }, (_, i) => ({
  x: (i * 197) % 960,
  y: (i * 113) % 540,
  r: 1.4 + (i % 3),
  vy: 42 + (i % 4) * 20,
}));

const trackHistory: Array<{ sx: number; sy: number }> = [];

function readNumber(key: string): number {
  try {
    return Number(localStorage.getItem(key) || '0') || 0;
  } catch {
    return 0;
  }
}

function writeNumber(key: string, val: number): void {
  try {
    localStorage.setItem(key, String(val));
  } catch {
    // ignore storage quota
  }
}

function getActiveSled(): SledTheme {
  const found = SLED_THEMES.find((s) => s.id === activeSledId && lifetimeGifts >= s.req);
  return found || SLED_THEMES[0];
}

function updateGarageBadges(): void {
  const count = SLED_THEMES.filter((s) => lifetimeGifts >= s.req).length;
  unlockedCount.textContent = String(count);
  activeSledLabel.textContent = `Sled: ${getActiveSled().name}`;
  titleBest.textContent = String(bestScore);
  titleGifts.textContent = String(lifetimeGifts);
  hudBest.textContent = String(bestScore);
}

function renderGarage(): void {
  garageGiftsTotal.textContent = String(lifetimeGifts);
  garageGrid.innerHTML = '';
  const cur = getActiveSled();
  for (const sled of SLED_THEMES) {
    const unlocked = lifetimeGifts >= sled.req;
    const equipped = cur.id === sled.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sled-card${equipped ? ' equipped' : ''}${unlocked ? '' : ' locked'}`;
    btn.disabled = !unlocked;
    btn.innerHTML = `
      <span class="sled-preview" style="background:${sled.deck}; border-bottom: 6px solid ${sled.rails}; box-shadow: inset 0 5px 0 ${sled.trim};"></span>
      <strong>${sled.name}</strong>
      <small>${unlocked ? (equipped ? 'EQUIPPED' : 'Click to Equip') : `${lifetimeGifts}/${sled.req} gifts`}</small>
    `;
    btn.addEventListener('click', () => {
      activeSledId = sled.id;
      try {
        localStorage.setItem(SLED_SKIN_KEY, sled.id);
      } catch {
        // ignore
      }
      updateGarageBadges();
      renderGarage();
    });
    garageGrid.appendChild(btn);
  }
}

async function loadWasmEngine(): Promise<SnowWasmExports> {
  const url = './snowrider3d_engine.wasm';
  if (WebAssembly.instantiateStreaming) {
    try {
      const res = await WebAssembly.instantiateStreaming(fetch(url), {});
      return res.instance.exports as unknown as SnowWasmExports;
    } catch {
      // Fallback
    }
  }
  const bytes = await (await fetch(url)).arrayBuffer();
  const res = await WebAssembly.instantiate(bytes, {});
  return res.instance.exports as unknown as SnowWasmExports;
}

function f32Slice(ptr: number, len: number): Float32Array {
  if (!wasm || !ptr || len <= 0) return new Float32Array(0);
  return new Float32Array(wasm.memory.buffer, ptr, len);
}

function syncHiDpiCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(LOGICAL_W * dpr);
  const h = Math.round(LOGICAL_H * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function startRun(): void {
  if (!wasm) return;
  wasm.reset(Math.floor(Math.random() * 100000) + 1);
  screenMode = 'playing';
  paused = false;
  lastZone = 0;
  zoneBannerTimer = 0;
  trackHistory.length = 0;
  pauseBtn.textContent = 'Pause (P)';
  titleOverlay.classList.add('hidden');
  garageOverlay.classList.add('hidden');
  crashOverlay.classList.add('hidden');
  hudZone.textContent = 'Morning';
  hudScore.textContent = '0';
  hudGifts.textContent = '0';
  hudTricks.textContent = '0';
}

function pollGamepad(): { steer: number; jump: boolean } {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of pads) {
    if (!pad) continue;
    gamepadStatus.textContent = `Gamepad: ${pad.id.slice(0, 16)}`;
    const axis = Math.abs(pad.axes[0] || 0) > 0.16 ? pad.axes[0] : 0;
    const dpadLeft = pad.buttons[14]?.pressed ? -1 : 0;
    const dpadRight = pad.buttons[15]?.pressed ? 1 : 0;
    const jumpBtn = Boolean(pad.buttons[0]?.pressed || pad.buttons[12]?.pressed);
    return { steer: axis || dpadLeft + dpadRight, jump: jumpBtn };
  }
  gamepadStatus.textContent = 'Gamepad: Standby';
  return { steer: 0, jump: false };
}

function drawProjectedItem(
  kind: number,
  bx: number,
  by: number,
  topSy: number,
  halfW: number,
  hiContrast: boolean
): void {
  const h = Math.max(4, by - topSy);
  const w = Math.max(4, halfW * 2);

  if (kind === 0) {
    ctx.fillStyle = '#5C3A21';
    ctx.fillRect(bx - w * 0.12, by - h * 0.18, w * 0.24, h * 0.18);
    ctx.fillStyle = hiContrast ? '#052E16' : '#14532D';
    ctx.beginPath();
    ctx.moveTo(bx, topSy);
    ctx.lineTo(bx - w * 0.62, by - h * 0.16);
    ctx.lineTo(bx + w * 0.62, by - h * 0.16);
    ctx.closePath();
    ctx.fill();
    // Snow cap
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(bx, topSy);
    ctx.lineTo(bx - w * 0.22, topSy + h * 0.28);
    ctx.lineTo(bx + w * 0.22, topSy + h * 0.28);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 1) {
    ctx.fillStyle = hiContrast ? '#0F172A' : '#64748B';
    ctx.beginPath();
    ctx.ellipse(bx, by - h * 0.45, w * 0.55, h * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 2) {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = hiContrast ? '#0F172A' : '#94A3B8';
    ctx.lineWidth = hiContrast ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(bx, by - h * 0.25, h * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, by - h * 0.62, h * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(bx - h * 0.16, by - h * 0.48, h * 0.32, h * 0.08);
    ctx.fillStyle = '#0F2942';
    ctx.fillRect(bx - h * 0.15, by - h * 0.92, h * 0.3, h * 0.14);
  } else if (kind === 3) {
    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = hiContrast ? '#0F172A' : '#64748B';
    ctx.lineWidth = hiContrast ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(bx, by - h * 0.5, h * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 4) {
    ctx.fillStyle = hiContrast ? '#0369A1' : '#0284C7';
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, by);
    ctx.lineTo(bx + w * 0.5, by);
    ctx.lineTo(bx + w * 0.4, topSy);
    ctx.lineTo(bx - w * 0.4, topSy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#BAE6FD';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (kind === 5) {
    const size = Math.max(8, w * 0.78);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(bx - size / 2, by - size, size, size);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(bx - size * 0.12, by - size, size * 0.24, size);
    ctx.fillRect(bx - size / 2, by - size * 0.6, size, size * 0.2);
  } else if (kind === 6) {
    const depthH = Math.max(7, w * 0.24);
    ctx.fillStyle = hiContrast ? '#020617' : '#0C4A6E';
    ctx.fillRect(bx - w * 0.5, by - depthH * 0.35, w, depthH);
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(bx - w * 0.5, by - depthH * 0.35, w, depthH);
  } else {
    const logH = Math.max(5, h * 0.8);
    ctx.fillStyle = '#78350F';
    ctx.fillRect(bx - w * 0.5, by - logH, w, logH);
    ctx.fillStyle = '#B45309';
    ctx.fillRect(bx - w * 0.45, by - logH * 0.72, w * 0.9, logH * 0.24);
  }
}

function drawScene(dt: number): void {
  if (!wasm) return;
  syncHiDpiCanvas();

  const state = f32Slice(wasm.state_ptr(), 15);
  const steerVx = state[2];
  const distance = state[4];
  const status = Math.round(state[8]);
  const grounded = state[11] > 0.5;
  const zoneIdx = Math.min(3, Math.max(0, Math.round(state[13])));
  const zone = ZONES[zoneIdx];
  const hiContrast = contrastCheck.checked;
  const horizonY = LOGICAL_H * 0.36;

  // Dynamic zone sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, zone.skyTop);
  skyGrad.addColorStop(1, zone.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, LOGICAL_W, horizonY);

  // Sun / moon glow
  ctx.fillStyle = zoneIdx >= 2 ? 'rgba(186, 230, 253, 0.32)' : 'rgba(254, 240, 138, 0.65)';
  ctx.beginPath();
  ctx.arc(790, 68, 34, 0, Math.PI * 2);
  ctx.fill();

  // Alpine peaks
  ctx.fillStyle = zone.peak;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(140, horizonY - 82);
  ctx.lineTo(310, horizonY);
  ctx.lineTo(490, horizonY - 102);
  ctx.lineTo(700, horizonY);
  ctx.lineTo(840, horizonY - 74);
  ctx.lineTo(960, horizonY);
  ctx.closePath();
  ctx.fill();

  // Snow slope
  const snowGrad = ctx.createLinearGradient(0, horizonY, 0, LOGICAL_H);
  snowGrad.addColorStop(0, zone.snowTop);
  snowGrad.addColorStop(1, zone.snowBot);
  ctx.fillStyle = snowGrad;
  ctx.fillRect(0, horizonY, LOGICAL_W, LOGICAL_H - horizonY);

  // Perspective track edges from Rust
  const edges = f32Slice(wasm.track_edges_ptr(), 8);
  ctx.strokeStyle = hiContrast ? '#0284C7' : '#94A3B8';
  ctx.lineWidth = hiContrast ? 4 : 2;
  ctx.beginPath();
  ctx.moveTo(edges[0], edges[1]);
  ctx.lineTo(edges[2], edges[3]);
  ctx.moveTo(edges[4], edges[5]);
  ctx.lineTo(edges[6], edges[7]);
  ctx.stroke();

  // Twin carved ski tracks behind grounded sled
  const sledScreen = f32Slice(wasm.sled_screen_ptr(), 5);
  const [shadowX, shadowY, sledX, sledY] = sledScreen;
  if (screenMode === 'playing' && !paused && grounded) {
    trackHistory.push({ sx: shadowX, sy: shadowY + 8 });
    if (trackHistory.length > 16) trackHistory.shift();
  }
  if (trackHistory.length > 2) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 3;
    for (const off of [-16, 16]) {
      ctx.beginPath();
      trackHistory.forEach((pt, idx) => {
        const ySlide = pt.sy + (trackHistory.length - idx) * 4.5;
        if (idx === 0) ctx.moveTo(pt.sx + off, ySlide);
        else ctx.lineTo(pt.sx + off, ySlide);
      });
      ctx.stroke();
    }
  }

  // Painter-sorted 3D items from Rust
  const items = f32Slice(wasm.render_items_ptr(), wasm.render_items_len());
  for (let i = 0; i < items.length; i += 8) {
    drawProjectedItem(
      Math.round(items[i]),
      items[i + 1],
      items[i + 2],
      items[i + 3],
      items[i + 4],
      hiContrast
    );
  }

  // Player sled shadow & equipped sled model
  const theme = getActiveSled();
  ctx.fillStyle = 'rgba(15, 41, 66, 0.25)';
  ctx.beginPath();
  ctx.ellipse(shadowX, shadowY + 5, 36, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(sledX, sledY);
  ctx.rotate(steerVx * 0.026);
  ctx.fillStyle = theme.deck;
  ctx.fillRect(-28, -13, 56, 17);
  ctx.fillStyle = theme.trim;
  ctx.fillRect(-22, -10, 44, 5);
  ctx.fillStyle = theme.rails;
  ctx.fillRect(-32, 4, 64, 6);
  ctx.restore();

  // Snow spray & gift bursts
  const parts = f32Slice(wasm.particles_ptr(), wasm.particles_len());
  for (let i = 0; i < parts.length; i += 4) {
    const [px, py, life, kind] = [parts[i], parts[i + 1], parts[i + 2], parts[i + 3]];
    ctx.globalAlpha = life;
    ctx.fillStyle = kind > 0.5 ? '#FACC15' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px, py, 3 * life + 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Ambient falling snow (heavier in Blizzard zone)
  const snowBoost = zoneIdx === 3 ? 2.1 : 1.0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const f of flakes) {
    f.y = (f.y + f.vy * snowBoost * dt) % LOGICAL_H;
    f.x = (f.x - (steerVx * 8 + (zoneIdx === 3 ? 90 : 0)) * dt + LOGICAL_W) % LOGICAL_W;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // High-speed edge wind lines
  if (screenMode === 'playing' && distance > 180) {
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const y = ((performance.now() * 0.4 + i * 90) % LOGICAL_H);
      const x = i % 2 === 0 ? 20 + i * 12 : LOGICAL_W - 20 - i * 12;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 32);
      ctx.stroke();
    }
  }

  // Zone transition banner
  if (zoneBannerTimer > 0) {
    zoneBannerTimer = Math.max(0, zoneBannerTimer - dt);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(LOGICAL_W * 0.25, 24, LOGICAL_W * 0.5, 42);
    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(zoneBannerText, LOGICAL_W / 2, 51);
    ctx.textAlign = 'start';
  }

  if (paused && screenMode === 'playing' && status === 0) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — Press P to Resume', LOGICAL_W / 2, LOGICAL_H / 2);
    ctx.textAlign = 'start';
  }
}

function tick(now: number): void {
  const dt = Math.min((now - lastTs) / 1000, 0.05);
  lastTs = now;

  if (!wasm) {
    requestAnimationFrame(tick);
    return;
  }

  const gp = pollGamepad();
  const keySteer = (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0);
  const steer = Math.abs(keySteer) > 0 ? keySteer : gp.steer;
  const jump = keys.jump || touch.jump || gp.jump;

  if (screenMode === 'playing' && !paused) {
    const ev = wasm.step(dt, steer, jump ? 1 : 0, relaxedCheck.checked ? 1 : 0);
    if (ev & 1) playWinterSfx('jump', muted);
    if (ev & 2) playWinterSfx('ramp', muted);
    if (ev & 4) {
      playWinterSfx('gift', muted);
      lifetimeGifts += 1;
      writeNumber(TOTAL_GIFTS_KEY, lifetimeGifts);
      updateGarageBadges();
    }
    if ((ev & 8) || (ev & 32)) playWinterSfx('nearmiss', muted);
    if (ev & 16) playWinterSfx('crash', muted);

    const state = f32Slice(wasm.state_ptr(), 15);
    const dist = Math.round(state[4]);
    const score = Math.round(state[5]);
    const gifts = Math.round(state[6]);
    const nearMisses = Math.round(state[7]);
    const status = Math.round(state[8]);
    const zoneIdx = Math.min(3, Math.max(0, Math.round(state[13])));
    const airTricks = Math.round(state[14]);

    if (zoneIdx > lastZone) {
      lastZone = zoneIdx;
      zoneBannerText = `ZONE ${zoneIdx + 1}: ${ZONES[zoneIdx].name.toUpperCase()}`;
      zoneBannerTimer = 2.6;
    }

    hudZone.textContent = ZONES[zoneIdx].name.split(' ')[0];
    hudScore.textContent = String(score);
    hudGifts.textContent = String(gifts);
    hudTricks.textContent = String(airTricks + nearMisses);

    if (score > bestScore) {
      bestScore = score;
      writeNumber(BEST_SCORE_KEY, bestScore);
      hudBest.textContent = String(bestScore);
    }

    if (status === 1) {
      screenMode = 'crashed';
      crashSummary.textContent = `Score: ${score} · Distance: ${dist}m · Gifts: +${gifts} · Tricks: ${airTricks + nearMisses}`;
      const nextLocked = SLED_THEMES.find((s) => lifetimeGifts < s.req);
      nextUnlockNote.textContent = nextLocked
        ? `Next Sled Unlock: ${nextLocked.name} (${lifetimeGifts}/${nextLocked.req} lifetime gifts)`
        : 'All 8 Sleds Unlocked in Garage!';
      crashOverlay.classList.remove('hidden');
    }
  }

  drawScene(paused ? 0 : dt);
  requestAnimationFrame(tick);
}

function renderGear(): void {
  gearList.innerHTML = '';
  for (const item of gearCatalog as GearItem[]) {
    const url = buildAmazonUrl(item, AFFILIATE_TAG);
    const card = document.createElement('div');
    card.className = 'gear-row';
    card.innerHTML = `
      <strong>${item.name}</strong>
      <p>${item.benefit}</p>
      <div class="gear-meta">
        <span class="mono small muted">${item.spec}</span>
        <a class="amz-link" href="${url}" target="_blank" rel="sponsored noopener noreferrer">
          Check price on Amazon
        </a>
      </div>
    `;
    gearList.appendChild(card);
  }
}

window.addEventListener('keydown', (e) => {
  if ((e.code === 'Space' || e.code === 'Enter') && screenMode !== 'playing') {
    e.preventDefault();
    startRun();
    return;
  }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    keys.jump = true;
  }
  if (e.code === 'KeyR') startRun();
  if (e.code === 'KeyP' && screenMode === 'playing') {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Resume (P)' : 'Pause (P)';
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') keys.jump = false;
});

function bindTouchBtn(btn: HTMLElement, field: 'left' | 'right' | 'jump'): void {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (screenMode !== 'playing') {
      startRun();
      return;
    }
    touch[field] = true;
  });
  window.addEventListener('pointerup', () => {
    touch[field] = false;
  });
}

bindTouchBtn(btnLeft, 'left');
bindTouchBtn(btnRight, 'right');
bindTouchBtn(btnJump, 'jump');

startPlayBtn.addEventListener('click', startRun);
openGarageBtn.addEventListener('click', () => {
  renderGarage();
  garageOverlay.classList.remove('hidden');
});
titleGarageBtn.addEventListener('click', () => {
  renderGarage();
  garageOverlay.classList.remove('hidden');
});
crashGarage.addEventListener('click', () => {
  renderGarage();
  garageOverlay.classList.remove('hidden');
});
closeGarageBtn.addEventListener('click', () => garageOverlay.classList.add('hidden'));

theaterBtn.addEventListener('click', () => {
  document.body.classList.toggle('theater-mode');
  theaterBtn.textContent = document.body.classList.contains('theater-mode') ? 'Exit Theater' : 'Theater';
});

pauseBtn.addEventListener('click', () => {
  if (screenMode !== 'playing') return;
  paused = !paused;
  pauseBtn.textContent = paused ? 'Resume (P)' : 'Pause (P)';
});

fullscreenBtn.addEventListener('click', () => {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (canvasFrame.requestFullscreen) {
    canvasFrame.requestFullscreen().catch(() => {});
  }
});

muteBtn.addEventListener('click', () => {
  muted = !muted;
  muteBtn.textContent = muted ? 'Sound: OFF' : 'Sound: ON';
});

restartBtn.addEventListener('click', startRun);
crashRetry.addEventListener('click', startRun);

async function init(): Promise<void> {
  try {
    const saved = localStorage.getItem(SLED_SKIN_KEY);
    if (saved) activeSledId = saved;
  } catch {
    // ignore
  }
  updateGarageBadges();
  renderGear();

  wasm = await loadWasmEngine();
  wasm.reset(101);
  requestAnimationFrame(tick);
}

init();

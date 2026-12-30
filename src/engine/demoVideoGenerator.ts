import type { DemoSceneId } from '../types/studio';

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Render one of 3 animated, filmic Canvas 2D demo scenes at deterministic timeSec.
 * Zero external network calls, smooth 60fps, high visual contrast ideal for grading & Art modes.
 */
export function renderDemoScene(
  ctx: CanvasRenderingContext2D,
  sceneId: DemoSceneId,
  width: number,
  height: number,
  timeSec: number,
): void {
  ctx.save();
  if (sceneId === 'golden-coast') {
    drawGoldenCoast(ctx, width, height, timeSec);
  } else if (sceneId === 'tokyo-rain') {
    drawTokyoRain(ctx, width, height, timeSec);
  } else {
    drawStudioPortrait(ctx, width, height, timeSec);
  }
  ctx.restore();
}

function drawGoldenCoast(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
): void {
  const horizon = h * 0.56;
  const sunX = w * (0.58 + Math.sin(t * 0.35) * 0.04);
  const sunY = horizon - h * (0.11 - Math.sin(t * 0.2) * 0.025);

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#142038');
  sky.addColorStop(0.38, '#53415b');
  sky.addColorStop(0.72, '#c86f49');
  sky.addColorStop(1, '#f4bc6c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 2);

  // Sun halo
  const halo = ctx.createRadialGradient(sunX, sunY, w * 0.01, sunX, sunY, w * 0.36);
  halo.addColorStop(0, 'rgba(255, 245, 210, 0.96)');
  halo.addColorStop(0.18, 'rgba(255, 198, 112, 0.72)');
  halo.addColorStop(0.55, 'rgba(235, 112, 62, 0.22)');
  halo.addColorStop(1, 'rgba(235, 112, 62, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, horizon + h * 0.2);

  // Sun disc
  ctx.fillStyle = '#fff5da';
  ctx.beginPath();
  ctx.arc(sunX, sunY, Math.min(w, h) * 0.075, 0, Math.PI * 2);
  ctx.fill();

  // Drifting stylized cinema clouds
  for (let i = 0; i < 6; i++) {
    const cx = ((hash(i * 11) * w * 1.4 + t * (8 + i * 2.4)) % (w * 1.35)) - w * 0.2;
    const cy = h * (0.12 + hash(i * 17) * 0.28);
    const cw = w * (0.16 + hash(i * 23) * 0.16);
    const ch = h * (0.025 + hash(i * 31) * 0.022);
    const cg = ctx.createLinearGradient(cx, cy - ch, cx, cy + ch);
    cg.addColorStop(0, 'rgba(255, 214, 168, 0.42)');
    cg.addColorStop(1, 'rgba(92, 54, 68, 0.38)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant mountain ridge
  ctx.fillStyle = '#2d2336';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += w / 24) {
    const ridge = Math.sin(x * 0.014 + 0.8) * h * 0.06 + Math.cos(x * 0.032) * h * 0.025;
    ctx.lineTo(x, horizon - h * 0.04 - Math.abs(ridge));
  }
  ctx.lineTo(w, horizon);
  ctx.closePath();
  ctx.fill();

  // Ocean base
  const sea = ctx.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, '#c87148');
  sea.addColorStop(0.24, '#3e4257');
  sea.addColorStop(0.7, '#182538');
  sea.addColorStop(1, '#0b111c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Shimmering sun reflection ripples
  const rows = 28;
  for (let i = 0; i < rows; i++) {
    const p = i / rows;
    const ry = horizon + 4 + Math.pow(p, 1.35) * (h - horizon - 8);
    const spread = w * (0.045 + p * 0.22);
    const drift = Math.sin(t * 2.4 + i * 0.9) * w * 0.015;
    const barW = spread * (0.45 + 0.55 * hash(i * 19 + Math.floor(t * 2) * 0.1));
    ctx.fillStyle = `rgba(255, 224, 152, ${0.72 - p * 0.45})`;
    ctx.fillRect(sunX - barW * 0.5 + drift, ry, barW, Math.max(1.5, 1.8 + p * 3.8));
  }

  // Rolling foreground wave crests
  for (let layer = 0; layer < 4; layer++) {
    const baseY = horizon + (h - horizon) * (0.28 + layer * 0.19);
    ctx.strokeStyle = layer % 2 === 0 ? 'rgba(245, 210, 170, 0.22)' : 'rgba(130, 165, 200, 0.18)';
    ctx.lineWidth = 1.5 + layer * 0.7;
    ctx.beginPath();
    for (let x = 0; x <= w; x += Math.max(8, w / 48)) {
      const y = baseY + Math.sin(x * 0.02 + t * (1.2 + layer * 0.35) + layer) * (3 + layer * 2.4);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Foreground headland & lighthouse silhouette (sharp edges for Pencil/Anime modes!)
  ctx.fillStyle = '#0f121a';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, horizon + h * 0.06);
  ctx.quadraticCurveTo(w * 0.12, horizon - h * 0.08, w * 0.29, horizon + h * 0.02);
  ctx.quadraticCurveTo(w * 0.36, horizon + h * 0.08, w * 0.33, h);
  ctx.closePath();
  ctx.fill();

  const lx = w * 0.21;
  const ly = horizon - h * 0.025;
  const lhW = Math.max(10, w * 0.024);
  const lhH = h * 0.16;
  ctx.fillStyle = '#181c26';
  ctx.beginPath();
  ctx.moveTo(lx - lhW * 0.65, ly);
  ctx.lineTo(lx - lhW * 0.38, ly - lhH);
  ctx.lineTo(lx + lhW * 0.38, ly - lhH);
  ctx.lineTo(lx + lhW * 0.65, ly);
  ctx.closePath();
  ctx.fill();

  // Lighthouse roof + glowing beacon beam
  ctx.fillStyle = '#e5a93c';
  ctx.beginPath();
  ctx.arc(lx, ly - lhH + lhW * 0.15, lhW * 0.28, 0, Math.PI * 2);
  ctx.fill();

  const beamAngle = Math.sin(t * 1.1) * 0.22;
  ctx.save();
  ctx.translate(lx, ly - lhH + lhW * 0.15);
  ctx.rotate(beamAngle);
  const beamGrad = ctx.createLinearGradient(0, 0, w * 0.42, 0);
  beamGrad.addColorStop(0, 'rgba(255, 234, 165, 0.55)');
  beamGrad.addColorStop(1, 'rgba(255, 234, 165, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(0, -lhW * 0.2);
  ctx.lineTo(w * 0.42, -h * 0.09);
  ctx.lineTo(w * 0.42, h * 0.09);
  ctx.lineTo(0, lhW * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Soaring silhouettes
  ctx.strokeStyle = '#151822';
  ctx.lineWidth = Math.max(1.5, w * 0.0025);
  for (let b = 0; b < 4; b++) {
    const bx = ((w * 0.32 + b * w * 0.11 + t * (16 + b * 4)) % (w * 1.15)) - w * 0.08;
    const by = h * (0.18 + Math.sin(t * 1.6 + b * 1.9) * 0.03 + b * 0.035);
    const wing = Math.sin(t * 5.2 + b * 1.7) * (h * 0.012);
    const span = w * 0.018;
    ctx.beginPath();
    ctx.moveTo(bx - span, by - wing);
    ctx.quadraticCurveTo(bx - span * 0.4, by - Math.abs(wing) - 3, bx, by);
    ctx.quadraticCurveTo(bx + span * 0.4, by - Math.abs(wing) - 3, bx + span, by - wing);
    ctx.stroke();
  }
}

function drawTokyoRain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
): void {
  // Deep cyber-noir night sky
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070b17');
  bg.addColorStop(0.55, '#111b31');
  bg.addColorStop(0.68, '#1a152a');
  bg.addColorStop(1, '#090b12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const vanishX = w * 0.5;
  const horizon = h * 0.58;

  // Architectural towers flanking the avenue
  const buildings = [
    { x: 0, bw: 0.14, bh: 0.62, c: '#0d1526', neon: '#e5534b' },
    { x: 0.13, bw: 0.12, bh: 0.48, c: '#111c30', neon: '#35b5d4' },
    { x: 0.24, bw: 0.11, bh: 0.36, c: '#141e33', neon: '#f2b14b' },
    { x: 0.65, bw: 0.12, bh: 0.38, c: '#141c30', neon: '#e85b8f' },
    { x: 0.76, bw: 0.12, bh: 0.54, c: '#101829', neon: '#40cad6' },
    { x: 0.87, bw: 0.14, bh: 0.68, c: '#0c1322', neon: '#f5a638' },
  ];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const bx = b.x * w;
    const bw = b.bw * w;
    const by = horizon - b.bh * h;
    ctx.fillStyle = b.c;
    ctx.fillRect(bx, by, bw, horizon - by + h * 0.08);

    // Warm/cool window grid
    const cols = 3;
    const rows = 8;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = hash(i * 53 + r * 11 + c * 7);
        if (lit > 0.42) {
          ctx.fillStyle = lit > 0.78 ? 'rgba(255, 224, 165, 0.72)' : 'rgba(110, 198, 225, 0.46)';
          const wx = bx + bw * (0.14 + c * 0.28);
          const wy = by + (horizon - by) * (0.08 + r * 0.11);
          ctx.fillRect(wx, wy, bw * 0.18, (horizon - by) * 0.055);
        }
      }
    }

    // Glowing vertical neon sign
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.8 + i * 1.4);
    const sx = i < 3 ? bx + bw * 0.72 : bx + bw * 0.14;
    const sy = by + h * 0.08;
    const sw = bw * 0.18;
    const sh = h * 0.16;
    ctx.save();
    ctx.shadowColor = b.neon;
    ctx.shadowBlur = 18 * pulse;
    ctx.fillStyle = b.neon;
    ctx.globalAlpha = pulse;
    ctx.fillRect(sx, sy, sw, sh);
    ctx.restore();
  }

  // Soft distant street bokeh glow
  const bokeh = [
    { x: 0.41, y: 0.5, r: 0.055, c: 'rgba(245, 168, 72, 0.28)' },
    { x: 0.59, y: 0.49, r: 0.06, c: 'rgba(62, 198, 222, 0.26)' },
    { x: 0.5, y: 0.55, r: 0.09, c: 'rgba(232, 86, 130, 0.2)' },
  ];
  for (const bk of bokeh) {
    const cx = bk.x * w + Math.sin(t * 0.8 + bk.x * 10) * 6;
    const cy = bk.y * h;
    const gr = ctx.createRadialGradient(cx, cy, 2, cx, cy, bk.r * w);
    gr.addColorStop(0, bk.c);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(cx - bk.r * w, cy - bk.r * w, bk.r * w * 2, bk.r * w * 2);
  }

  // Wet asphalt street perspective
  const road = ctx.createLinearGradient(0, horizon, 0, h);
  road.addColorStop(0, '#121828');
  road.addColorStop(0.5, '#0e1320');
  road.addColorStop(1, '#070910');
  ctx.fillStyle = road;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(w * 0.29, horizon);
  ctx.lineTo(w * 0.71, horizon);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Animated neon street reflections
  for (let i = 0; i < 26; i++) {
    const p = i / 26;
    const y = horizon + Math.pow(p, 1.45) * (h - horizon);
    const shimmer = Math.sin(t * 4.2 + i * 1.1) * w * 0.02;
    const colors = ['#40cad6', '#e85b8f', '#f5a638', '#e5534b'];
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.14 + (1 - p) * 0.14;
    const rw = w * (0.04 + p * 0.24);
    const rx = vanishX + (i % 2 === 0 ? -rw * 0.9 : rw * 0.12) + shimmer;
    ctx.fillRect(rx, y, rw * 0.78, Math.max(2, 2 + p * 6));
  }
  ctx.globalAlpha = 1;

  // Passing center-lane headlights sweeping forward
  const carPhase = (t * 0.38) % 1;
  const carY = horizon + Math.pow(carPhase, 2.0) * (h - horizon * 0.95);
  const spread = 8 + carPhase * w * 0.11;
  const hlR = 6 + carPhase * w * 0.08;
  for (const dir of [-1, 1]) {
    const hx = vanishX + dir * spread;
    const hg = ctx.createRadialGradient(hx, carY, 1, hx, carY, hlR);
    hg.addColorStop(0, 'rgba(255, 248, 224, 0.92)');
    hg.addColorStop(0.35, 'rgba(245, 200, 120, 0.38)');
    hg.addColorStop(1, 'rgba(245, 200, 120, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, carY, hlR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp falling rain streaks
  ctx.strokeStyle = 'rgba(195, 225, 255, 0.38)';
  ctx.lineWidth = Math.max(1, w * 0.0014);
  const rainCount = 65;
  ctx.beginPath();
  for (let i = 0; i < rainCount; i++) {
    const rx = hash(i * 29) * w;
    const speed = 340 + hash(i * 41) * 260;
    const ry = ((hash(i * 67) * h + t * speed) % (h + 60)) - 30;
    const len = 14 + hash(i * 13) * 18;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + len);
  }
  ctx.stroke();

  // Foreground lantern silhouette
  const lx = w * 0.16;
  const ly = h * 0.36 + Math.sin(t * 1.4) * 3;
  ctx.fillStyle = '#e5534b';
  ctx.beginPath();
  ctx.ellipse(lx, ly, w * 0.032, h * 0.068, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffbe6b';
  ctx.beginPath();
  ctx.ellipse(lx, ly, w * 0.018, h * 0.044, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#180c0d';
  ctx.lineWidth = 2;
  ctx.strokeRect(lx - w * 0.02, ly - h * 0.072, w * 0.04, h * 0.012);
  ctx.strokeRect(lx - w * 0.02, ly + h * 0.06, w * 0.04, h * 0.012);
}

function drawStudioPortrait(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
): void {
  // Seamless editorial charcoal cyclorama
  const sweepX = w * (0.34 + Math.sin(t * 0.65) * 0.18);
  const sweepY = h * (0.34 + Math.cos(t * 0.5) * 0.08);
  const bg = ctx.createRadialGradient(sweepX, sweepY, w * 0.04, w * 0.5, h * 0.5, w * 0.85);
  bg.addColorStop(0, '#5a4332');
  bg.addColorStop(0.35, '#2b2421');
  bg.addColorStop(0.75, '#14151a');
  bg.addColorStop(1, '#090a0d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Studio floor horizon sheen
  const floorY = h * 0.78;
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, '#1f1c1d');
  floorGrad.addColorStop(1, '#0b0c10');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, w, h - floorY);

  // Architectural studio arch backdrop
  const archX = w * 0.5;
  const archR = Math.min(w, h) * 0.34;
  ctx.strokeStyle = 'rgba(232, 185, 118, 0.25)';
  ctx.lineWidth = Math.max(2, w * 0.004);
  ctx.beginPath();
  ctx.arc(archX, h * 0.44, archR, Math.PI, 0);
  ctx.lineTo(archX + archR, floorY);
  ctx.moveTo(archX - archR, h * 0.44);
  ctx.lineTo(archX - archR, floorY);
  ctx.stroke();

  // Warm key ring halo behind sculptural subject
  const halo = ctx.createRadialGradient(
    archX + Math.sin(t * 0.9) * w * 0.04,
    h * 0.38,
    w * 0.02,
    archX,
    h * 0.42,
    archR * 0.95,
  );
  halo.addColorStop(0, 'rgba(245, 200, 134, 0.62)');
  halo.addColorStop(0.45, 'rgba(205, 128, 78, 0.2)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(archX, h * 0.44, archR * 0.98, 0, Math.PI * 2);
  ctx.fill();

  // Sculptural minimalist cinema bust & shoulders (clean editorial silhouette)
  const bob = Math.sin(t * 1.1) * 4;
  const headX = archX;
  const headY = h * 0.39 + bob;
  const headR = Math.min(w, h) * 0.115;

  // Shoulders
  const bodyGrad = ctx.createLinearGradient(archX - headR * 2.2, h * 0.55, archX + headR * 2.2, floorY);
  bodyGrad.addColorStop(0, '#c89b72');
  bodyGrad.addColorStop(0.32, '#4a3529');
  bodyGrad.addColorStop(0.8, '#161419');
  bodyGrad.addColorStop(1, '#3b5169');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(archX - headR * 2.15, floorY);
  ctx.quadraticCurveTo(archX - headR * 1.95, h * 0.56 + bob, archX - headR * 0.45, h * 0.54 + bob);
  ctx.lineTo(archX + headR * 0.45, h * 0.54 + bob);
  ctx.quadraticCurveTo(archX + headR * 1.95, h * 0.56 + bob, archX + headR * 2.15, floorY);
  ctx.closePath();
  ctx.fill();

  // Neck
  ctx.fillStyle = '#5c4132';
  ctx.fillRect(headX - headR * 0.36, headY + headR * 0.78, headR * 0.72, h * 0.12);

  // Head sculpted sphere with warm key + cool rim lighting
  const headGrad = ctx.createRadialGradient(
    headX - headR * 0.42,
    headY - headR * 0.25,
    headR * 0.1,
    headX,
    headY,
    headR * 1.15,
  );
  headGrad.addColorStop(0, '#f2cc9d');
  headGrad.addColorStop(0.42, '#9e6b4a');
  headGrad.addColorStop(0.82, '#2d2224');
  headGrad.addColorStop(1, '#4c7596');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(headX, headY, headR * 0.88, headR * 1.08, -0.06, 0, Math.PI * 2);
  ctx.fill();

  // Subtle rim crescent highlight on right edge
  ctx.strokeStyle = 'rgba(135, 200, 240, 0.55)';
  ctx.lineWidth = Math.max(2, headR * 0.06);
  ctx.beginPath();
  ctx.ellipse(headX, headY, headR * 0.87, headR * 1.07, -0.06, -0.8, 0.9);
  ctx.stroke();

  // Floating golden dust motes in studio key beam
  for (let i = 0; i < 32; i++) {
    const mx = ((hash(i * 19) * w + t * (9 + hash(i * 3) * 14)) % w);
    const my = ((hash(i * 23) * h - t * (6 + hash(i * 7) * 10) + h) % h);
    const mr = 1.2 + hash(i * 37) * 2.6;
    ctx.fillStyle = `rgba(255, 224, 168, ${0.2 + hash(i * 11) * 0.48})`;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Minimalist color calibration strip in lower corner (great for evaluating filters/LUTs)
  const swatches = ['#e25f5f', '#e5a93c', '#52b788', '#4da3c4', '#f3f4f6', '#2a2f39'];
  const swSize = Math.max(10, Math.round(w * 0.022));
  const sx0 = w - swatches.length * (swSize + 4) - 18;
  const sy0 = h - swSize - 18;
  swatches.forEach((col, idx) => {
    ctx.fillStyle = col;
    ctx.fillRect(sx0 + idx * (swSize + 4), sy0, swSize, Math.round(swSize * 0.65));
  });
}

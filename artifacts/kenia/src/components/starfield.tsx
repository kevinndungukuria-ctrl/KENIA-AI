import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  size: number;
  brightness: number;
  twinkleSpeed: number;
  twinkleOffset: number;
  color: string;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  alpha: number;
  life: number;
  maxLife: number;
}

interface NebulaOrb {
  x: number;
  y: number;
  r: number;
  color: string;
  vx: number;
  vy: number;
  alpha: number;
}

const STAR_COLORS = [
  "#ffffff", "#cce8ff", "#d4e8ff", "#a8c8ff", "#ffd4a8", "#00d4ff", "#80e8ff",
];

const NEBULA_COLORS = [
  "rgba(0,180,255,", "rgba(80,0,180,", "rgba(0,80,200,",
  "rgba(0,220,200,", "rgba(100,0,160,", "rgba(0,100,255,",
];

function randomBetween(a: number, b: number) {
  return a + Math.random() * (b - a);
}

export default function Starfield() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number>(0);
  const warpRef = useRef<{ active: boolean; progress: number }>({ active: false, progress: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let W = (canvas.width = window.innerWidth);
    let H = (canvas.height = window.innerHeight);

    const STAR_COUNT = 320;
    const stars: Star[] = Array.from({ length: STAR_COUNT }, () => {
      const x = randomBetween(0, W);
      const y = randomBetween(0, H);
      return {
        x, y, baseX: x, baseY: y,
        size: randomBetween(0.3, 1.8),
        brightness: randomBetween(0.4, 1),
        twinkleSpeed: randomBetween(0.4, 1.8),
        twinkleOffset: randomBetween(0, Math.PI * 2),
        color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
      };
    });

    const NEBULA_COUNT = 6;
    const nebulae: NebulaOrb[] = Array.from({ length: NEBULA_COUNT }, () => ({
      x: randomBetween(0, W),
      y: randomBetween(0, H),
      r: randomBetween(160, 380),
      color: NEBULA_COLORS[Math.floor(Math.random() * NEBULA_COLORS.length)],
      vx: randomBetween(-0.08, 0.08),
      vy: randomBetween(-0.05, 0.05),
      alpha: randomBetween(0.025, 0.065),
    }));

    const shootingStars: ShootingStar[] = [];
    let lastShoot = 0;
    let nextShootInterval = randomBetween(2200, 4800);

    const spawnShootingStar = () => {
      const angle = randomBetween(Math.PI * 0.1, Math.PI * 0.4);
      const speed = randomBetween(8, 18);
      shootingStars.push({
        x: randomBetween(W * 0.1, W * 0.8),
        y: randomBetween(0, H * 0.4),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: randomBetween(80, 180),
        alpha: 1,
        life: 0,
        maxLife: randomBetween(40, 80),
      });
    };

    // Listen for warp event
    const onWarp = () => {
      warpRef.current = { active: true, progress: 0 };
    };
    window.addEventListener("kenia:warp", onWarp);

    const resize = () => {
      W = canvas.width = window.innerWidth;
      H = canvas.height = window.innerHeight;
      stars.forEach((s) => {
        s.baseX = s.x = randomBetween(0, W);
        s.baseY = s.y = randomBetween(0, H);
      });
    };
    window.addEventListener("resize", resize);

    const draw = (ts: number) => {
      animRef.current = requestAnimationFrame(draw);
      const t = ts * 0.001;

      ctx.clearRect(0, 0, W, H);

      // Deep space background
      const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.8);
      bg.addColorStop(0, "#04060f");
      bg.addColorStop(0.5, "#020408");
      bg.addColorStop(1, "#010206");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Nebulae
      nebulae.forEach((n) => {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < -n.r) n.x = W + n.r;
        if (n.x > W + n.r) n.x = -n.r;
        if (n.y < -n.r) n.y = H + n.r;
        if (n.y > H + n.r) n.y = -n.r;

        const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
        grad.addColorStop(0, `${n.color}${n.alpha})`);
        grad.addColorStop(0.4, `${n.color}${n.alpha * 0.5})`);
        grad.addColorStop(1, `${n.color}0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Warp animation
      const warp = warpRef.current;
      if (warp.active) {
        warp.progress += 0.035;
        if (warp.progress >= 1) {
          warp.active = false;
          warp.progress = 0;
          // Reset star positions
          stars.forEach((s) => { s.x = s.baseX; s.y = s.baseY; });
        }
      }

      // Stars
      const cx = W / 2;
      const cy = H / 2;

      stars.forEach((s) => {
        let drawX = s.x;
        let drawY = s.y;
        let streakLen = 0;

        if (warp.active) {
          const ease = warp.progress < 0.5
            ? 4 * warp.progress * warp.progress * warp.progress
            : 1 - Math.pow(-2 * warp.progress + 2, 3) / 2;

          const dx = s.baseX - cx;
          const dy = s.baseY - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const warpFactor = ease * 5;
          drawX = s.baseX + dx * warpFactor * 0.3;
          drawY = s.baseY + dy * warpFactor * 0.3;
          streakLen = dist * ease * 0.4;
        }

        const twinkle = 0.5 + 0.5 * Math.sin(t * s.twinkleSpeed + s.twinkleOffset);
        const alpha = s.brightness * (0.5 + 0.5 * twinkle);
        const r = s.size * (0.8 + 0.2 * twinkle);

        ctx.save();
        ctx.globalAlpha = alpha;

        // Warp streak
        if (warp.active && streakLen > 2) {
          const dx = drawX - cx;
          const dy = drawY - cy;
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          const nx = dx / len;
          const ny = dy / len;
          const tailX = drawX - nx * streakLen;
          const tailY = drawY - ny * streakLen;

          const streakGrad = ctx.createLinearGradient(tailX, tailY, drawX, drawY);
          streakGrad.addColorStop(0, `rgba(255,255,255,0)`);
          streakGrad.addColorStop(1, s.color);
          ctx.strokeStyle = streakGrad;
          ctx.lineWidth = r * 0.8;
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(drawX, drawY);
          ctx.stroke();
        }

        // Glow for brighter stars
        if (s.brightness > 0.75) {
          const glow = ctx.createRadialGradient(drawX, drawY, 0, drawX, drawY, r * 4);
          glow.addColorStop(0, s.color);
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(drawX, drawY, r * 4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(drawX, drawY, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Shooting stars (skip during warp)
      if (!warp.active) {
        if (ts - lastShoot > nextShootInterval) {
          spawnShootingStar();
          lastShoot = ts;
          nextShootInterval = randomBetween(2200, 4800);
        }

        for (let i = shootingStars.length - 1; i >= 0; i--) {
          const ss = shootingStars[i];
          ss.life++;
          ss.x += ss.vx;
          ss.y += ss.vy;
          ss.alpha = 1 - ss.life / ss.maxLife;

          if (ss.alpha <= 0) { shootingStars.splice(i, 1); continue; }

          const tailX = ss.x - ss.vx * (ss.len / 16);
          const tailY = ss.y - ss.vy * (ss.len / 16);
          const grad = ctx.createLinearGradient(tailX, tailY, ss.x, ss.y);
          grad.addColorStop(0, "rgba(255,255,255,0)");
          grad.addColorStop(0.6, `rgba(180,230,255,${ss.alpha * 0.5})`);
          grad.addColorStop(1, `rgba(255,255,255,${ss.alpha})`);

          ctx.save();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = grad;
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(ss.x, ss.y);
          ctx.stroke();
          ctx.globalAlpha = ss.alpha;
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(ss.x, ss.y, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    animRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animRef.current);
      window.removeEventListener("resize", resize);
      window.removeEventListener("kenia:warp", onWarp);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0 }}
    />
  );
}

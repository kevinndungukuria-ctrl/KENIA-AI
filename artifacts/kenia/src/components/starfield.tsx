import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  z: number;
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
  "#ffffff",
  "#cce8ff",
  "#d4e8ff",
  "#a8c8ff",
  "#ffd4a8",
  "#00d4ff",
  "#80e8ff",
];

const NEBULA_COLORS = [
  "rgba(0,180,255,",
  "rgba(80,0,180,",
  "rgba(0,80,200,",
  "rgba(0,220,200,",
  "rgba(100,0,160,",
  "rgba(0,100,255,",
];

function randomBetween(a: number, b: number) {
  return a + Math.random() * (b - a);
}

export default function Starfield() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let W = (canvas.width = window.innerWidth);
    let H = (canvas.height = window.innerHeight);

    // Build stars
    const STAR_COUNT = 320;
    const stars: Star[] = Array.from({ length: STAR_COUNT }, () => ({
      x: randomBetween(0, W),
      y: randomBetween(0, H),
      z: randomBetween(0.2, 1),
      size: randomBetween(0.3, 1.8),
      brightness: randomBetween(0.4, 1),
      twinkleSpeed: randomBetween(0.4, 1.8),
      twinkleOffset: randomBetween(0, Math.PI * 2),
      color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
    }));

    // Build nebula orbs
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
    const SHOOT_INTERVAL = randomBetween(2200, 4800);

    let t = 0;

    const spawnShootingStar = () => {
      const angle = randomBetween(Math.PI * 0.1, Math.PI * 0.4);
      const speed = randomBetween(8, 18);
      const startX = randomBetween(W * 0.1, W * 0.8);
      const startY = randomBetween(0, H * 0.4);
      shootingStars.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: randomBetween(80, 180),
        alpha: 1,
        life: 0,
        maxLife: randomBetween(40, 80),
      });
    };

    const resize = () => {
      W = canvas.width = window.innerWidth;
      H = canvas.height = window.innerHeight;
      stars.forEach((s) => {
        s.x = randomBetween(0, W);
        s.y = randomBetween(0, H);
      });
    };
    window.addEventListener("resize", resize);

    const draw = (ts: number) => {
      animRef.current = requestAnimationFrame(draw);
      t = ts * 0.001;

      // Clear
      ctx.clearRect(0, 0, W, H);

      // Deep space gradient background
      const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.8);
      bg.addColorStop(0, "#04060f");
      bg.addColorStop(0.5, "#020408");
      bg.addColorStop(1, "#010206");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Nebula orbs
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

      // Stars
      stars.forEach((s) => {
        const twinkle = 0.5 + 0.5 * Math.sin(t * s.twinkleSpeed + s.twinkleOffset);
        const alpha = s.brightness * (0.5 + 0.5 * twinkle);
        const r = s.size * (0.8 + 0.2 * twinkle);

        ctx.save();
        ctx.globalAlpha = alpha;

        // Glow for brighter stars
        if (s.brightness > 0.75) {
          const glow = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 4);
          glow.addColorStop(0, s.color);
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(s.x, s.y, r * 4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Shooting stars
      if (ts - lastShoot > SHOOT_INTERVAL) {
        spawnShootingStar();
        lastShoot = ts;
      }

      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const ss = shootingStars[i];
        ss.life++;
        ss.x += ss.vx;
        ss.y += ss.vy;
        ss.alpha = 1 - ss.life / ss.maxLife;

        if (ss.alpha <= 0) {
          shootingStars.splice(i, 1);
          continue;
        }

        const tailX = ss.x - ss.vx * (ss.len / 16);
        const tailY = ss.y - ss.vy * (ss.len / 16);

        const grad = ctx.createLinearGradient(tailX, tailY, ss.x, ss.y);
        grad.addColorStop(0, `rgba(255,255,255,0)`);
        grad.addColorStop(0.6, `rgba(180,230,255,${ss.alpha * 0.5})`);
        grad.addColorStop(1, `rgba(255,255,255,${ss.alpha})`);

        ctx.save();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(ss.x, ss.y);
        ctx.stroke();

        // Tip sparkle
        ctx.globalAlpha = ss.alpha;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(ss.x, ss.y, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    animRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animRef.current);
      window.removeEventListener("resize", resize);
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

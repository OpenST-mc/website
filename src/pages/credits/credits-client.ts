interface Star {
  x: number;
  y: number;
  z: number;
  s: number;
}

const portal = document.getElementById('portal')!;
portal.addEventListener(
  'click',
  () => {
    portal.style.opacity = '0';
    window.setTimeout(() => portal.remove(), 1000);
  },
  { once: true },
);

function startStarfield(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let stars: Star[] = [];
  let width: number;
  let height: number;

  const initStars = () => {
    const dpr = window.devicePixelRatio || 1;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    stars = Array.from({ length: width < 768 ? 800 : 1800 }, (): Star => ({
      x: (Math.random() - 0.5) * width * 2.5,
      y: (Math.random() - 0.5) * height * 2.5,
      z: Math.random() * width,
      s: Math.random() * 1.2 + 0.3,
    }));
  };

  const animate = () => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);

    for (const star of stars) {
      star.z -= 0.3;
      if (star.z <= 0) star.z = width;
      const k = 400 / star.z;
      const px = star.x * k + width / 2;
      const py = star.y * k + height / 2;

      if (px >= 0 && px <= width && py >= 0 && py <= height) {
        const depth = 1 - star.z / width;
        ctx.fillStyle = `rgba(255,255,255,${depth * 0.7})`;
        ctx.beginPath();
        ctx.arc(px, py, depth * star.s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    window.requestAnimationFrame(animate);
  };

  initStars();
  animate();
  window.addEventListener('resize', initStars);
}

startStarfield(document.querySelector<HTMLCanvasElement>('#starfield')!);

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import creditsMd from '../../content/credits.md?raw';
import './credits.css';

// 订阅恒为空：仅靠客户端快照区分 SSR 与水合，不订阅任何外部变化。
const noopSubscribe = (): (() => void) => () => {};
interface Star {
  x: number;
  y: number;
  z: number;
  s: number;
}

// Credits（/profile/april/december）：星空 canvas + Markdown 致谢 + 入场遮罩。
export default function Page() {
  const [portalMounted, setPortalMounted] = useState(true);
  const [portalFade, setPortalFade] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Markdown 仅在客户端解析净化（SSR 期不依赖 DOM）：SSR/水合首帧快照为 false，渲染空串与预渲染一致。
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const html = useMemo(() => {
    if (!hydrated) return '';
    try {
      const safe = DOMPurify.sanitize(marked.parse(creditsMd, { async: false }));
      return safe + '<a href="https://openstmc.com" class="back-home">BACK TO ARCHIVE</a>';
    } catch {
      return "<h2>OpenST Credits</h2><a href='https://openstmc.com' class='back-home'>RETURN</a>";
    }
  }, [hydrated]);

  // 星空动画：初始化与卸载清理都在本 effect 内。
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let stars: Star[] = [];
    let raf = 0;

    const initStars = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      const starCount = window.innerWidth < 768 ? 800 : 1800;
      stars = Array.from({ length: starCount }, (): Star => ({
        x: (Math.random() - 0.5) * window.innerWidth * 2.5,
        y: (Math.random() - 0.5) * window.innerHeight * 2.5,
        z: Math.random() * window.innerWidth,
        s: Math.random() * 1.2 + 0.3,
      }));
    };

    const animate = () => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

      stars.forEach((s) => {
        s.z -= 0.3;
        if (s.z <= 0) s.z = window.innerWidth;
        const k = 400 / s.z;
        const px = s.x * k + window.innerWidth / 2;
        const py = s.y * k + window.innerHeight / 2;

        if (px >= 0 && px <= window.innerWidth && py >= 0 && py <= window.innerHeight) {
          const size = (1 - s.z / window.innerWidth) * s.s;
          ctx.fillStyle = `rgba(255,255,255,${(1 - s.z / window.innerWidth) * 0.7})`;
          ctx.beginPath();
          ctx.arc(px, py, size, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      raf = window.requestAnimationFrame(animate);
    };

    initStars();
    animate();
    window.addEventListener('resize', initStars);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', initStars);
    };
  }, []);

  return (
    <div className="credits-page">
      {portalMounted ? (
        <div
          id="portal"
          style={portalFade ? { opacity: 0 } : undefined}
          onClick={() => {
            setPortalFade(true);
            window.setTimeout(() => setPortalMounted(false), 1000);
          }}
        >
          <div className="portal-btn">INIT OPENST</div>
        </div>
      ) : null}

      <canvas id="starfield" ref={canvasRef} />
      <div className="fade-overlay" />
      <div id="credits-wrap" className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

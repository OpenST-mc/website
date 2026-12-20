import * as glMatrix from 'gl-matrix';
import type { vec3 } from 'gl-matrix';
import type { Draw, Geometry, Gpu, SharedUniforms, Surface, Texture } from 'vgpu';
import { draw, frame, geometry, init, sampler, surface, texture, uniforms } from 'vgpu';
import type { LayerData } from './decode-layer';
import gridShader from './grid.wgsl';
import viewerShader from './viewer.wgsl';

interface TouchState {
  mode: 'none' | 'joystick' | 'rotate' | 'pan';
  lastPos: [number, number] | null;
  joystickStart: [number, number] | null;
  lastPinchDist: number;
}

interface LayerUniforms extends Record<string, unknown> {
  scale: Float32Array;
  translation: Float32Array;
  normalScale: Float32Array;
}

interface ViewerUniforms extends Record<string, unknown> {
  viewProjection: Float32Array;
}

interface RenderPrimitive {
  geometry: Geometry;
  draws: Draw[];
  transparent: boolean;
}

interface RenderLayer {
  primitives: RenderPrimitive[];
  texture: Texture;
  transform: SharedUniforms<LayerUniforms>;
  visible: boolean;
}

// WebGPU lacks 3-component 8- or 16-bit formats, so pad to four.
function packPositions(positions: Int16Array): Int16Array<ArrayBuffer> {
  const count = positions.length / 3;
  const packed = new Int16Array(count * 4);
  for (let i = 0; i < count; i++) {
    const src = i * 3;
    const dst = i * 4;
    packed[dst] = positions[src]!;
    packed[dst + 1] = positions[src + 1]!;
    packed[dst + 2] = positions[src + 2]!;
  }
  return packed;
}

function packNormals(normals: Int8Array): Int8Array<ArrayBuffer> {
  const count = normals.length / 3;
  const packed = new Int8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const src = i * 3;
    const dst = i * 4;
    packed[dst] = normals[src]!;
    packed[dst + 1] = normals[src + 1]!;
    packed[dst + 2] = normals[src + 2]!;
  }
  return packed;
}

/**
 * Own preview geometry, rendering and interactive layer selection.
 */
export class LitematicEngine {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly gpu: Gpu;
  private readonly surface: Surface;
  private readonly sharedCamera: SharedUniforms<ViewerUniforms>;
  private readonly atlasSampler: GPUSampler;
  private readonly layers = new Map<number, RenderLayer>();
  private readonly events = new AbortController();
  private readonly projection: Float32Array;
  private readonly view: Float32Array;
  private readonly viewProjection: Float32Array;
  private readonly forward: vec3;
  private readonly up: vec3;
  private readonly eye: vec3;
  private readonly target: vec3;
  private gridDraw?: Draw;
  private gridGeometry?: Geometry;
  private speedScale = 1.0;
  private isPaused = false;
  private disposed = false;
  private observer?: IntersectionObserver;
  private tick = 0;
  private readonly joystickVector: vec3;
  private readonly pressedKeys = new Set<string>();
  private isRequested = false;
  private touchState: TouchState = {
    mode: 'none',
    lastPos: null,
    joystickStart: null,
    lastPinchDist: 0,
  };

  mirrorMode = false;

  readonly camera: { pitch: number; yaw: number; pos: vec3 };

  static async create(containerId: string): Promise<LitematicEngine> {
    const container = document.getElementById(containerId);
    const canvas = container?.querySelector('canvas');
    if (!container || !canvas) throw new Error('找不到预览画布');
    const gpu = await init();
    return new LitematicEngine(container, canvas, gpu);
  }

  private constructor(container: HTMLElement, canvas: HTMLCanvasElement, gpu: Gpu) {
    this.container = container;
    this.canvas = canvas;
    this.gpu = gpu;
    this.surface = surface(gpu, canvas, {
      depth: true,
      msaa: true,
      alphaMode: 'premultiplied',
      clearColor: [0, 0, 0, 0],
    });
    this.sharedCamera = uniforms(gpu, { viewProjection: new Float32Array(16) });
    this.atlasSampler = sampler(gpu, {
      magFilter: 'nearest',
      minFilter: 'nearest',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    this.projection = new Float32Array(16);
    this.view = new Float32Array(16);
    this.viewProjection = new Float32Array(16);
    this.forward = glMatrix.vec3.create();
    this.up = glMatrix.vec3.create();
    this.eye = glMatrix.vec3.create();
    this.target = glMatrix.vec3.create();
    this.joystickVector = glMatrix.vec3.create();
    this.camera = {
      pitch: 0.5,
      yaw: 0.5,
      pos: glMatrix.vec3.fromValues(0, -5, -30),
    };
    this.init();
  }

  private init(): void {
    this.resize();
    window.addEventListener('resize', () => this.resize(), { signal: this.events.signal });

    this.setupInputs();
    this.setupVerticalButtons();
    this.startMovementTick();
    this.setupIntersectionObserver();
  }

  private setupInputs(): void {
    document.addEventListener(
      'keydown',
      (e) => {
        const tag = e.target && (e.target as HTMLElement).tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        const handled = [
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'Space',
          'ShiftLeft',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
        ];
        if (handled.includes(e.code)) {
          e.preventDefault();
        }
        this.pressedKeys.add(e.code);
      },
      { signal: this.events.signal },
    );

    document.addEventListener(
      'keyup',
      (e) => {
        this.pressedKeys.delete(e.code);
      },
      { signal: this.events.signal },
    );

    window.addEventListener(
      'blur',
      () => {
        this.pressedKeys.clear();
      },
      { signal: this.events.signal },
    );

    window.addEventListener(
      'contextmenu',
      () => {
        this.pressedKeys.clear();
      },
      { signal: this.events.signal },
    );

    this.setupMouseInteractions();
    this.setupTouchInteractions();
  }

  private setupMouseInteractions(): void {
    let isDragging = false;
    let lastPos: [number, number] = [0, 0];

    this.canvas.addEventListener(
      'mousedown',
      (e) => {
        isDragging = true;
        lastPos = [e.clientX, e.clientY];
      },
      { signal: this.events.signal },
    );

    window.addEventListener(
      'mousemove',
      (e) => {
        if (!isDragging) return;
        const dx = e.clientX - lastPos[0];
        const dy = e.clientY - lastPos[1];

        if (e.buttons === 1 && !e.shiftKey) {
          this.camera.yaw += dx / 200;
          this.camera.pitch += dy / 200;
        } else if (e.buttons === 4 || (e.buttons === 1 && e.shiftKey)) {
          this.pan([dx, dy]);
        }

        lastPos = [e.clientX, e.clientY];
        this.requestRender();
      },
      { signal: this.events.signal },
    );

    window.addEventListener('mouseup', () => (isDragging = false), { signal: this.events.signal });
  }

  private setupTouchInteractions(): void {
    const isJoystickZone = (x: number) =>
      this.mirrorMode ? x >= window.innerWidth * 0.6 : x < window.innerWidth * 0.4;

    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        if (this.layers.size === 0) return;
        if (e.cancelable) e.preventDefault();

        if (e.touches.length === 1) {
          const touch = e.touches[0]!;
          if (isJoystickZone(touch.clientX)) {
            this.touchState.mode = 'joystick';
            this.touchState.joystickStart = [touch.clientX, touch.clientY];
          } else {
            this.touchState.mode = 'rotate';
            this.touchState.lastPos = [touch.clientX, touch.clientY];
          }
        } else if (e.touches.length >= 2) {
          this.touchState.mode = 'pan';
          const first = e.touches[0]!;
          const second = e.touches[1]!;
          const cx = (first.clientX + second.clientX) / 2;
          const cy = (first.clientY + second.clientY) / 2;
          this.touchState.lastPos = [cx, cy];
          this.touchState.lastPinchDist = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
        }
      },
      { passive: false, signal: this.events.signal },
    );

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        if (this.layers.size === 0) return;
        if (e.cancelable) e.preventDefault();

        if (this.touchState.mode === 'joystick' && e.touches.length >= 1) {
          for (let i = e.touches.length - 1; i >= 0; i--) {
            const touch = e.touches[i]!;
            if (isJoystickZone(touch.clientX)) {
              const start = this.touchState.joystickStart ?? [touch.clientX, touch.clientY];
              const dx = touch.clientX - start[0];
              const dy = touch.clientY - start[1];
              const dist = Math.min(Math.hypot(dx, dy), 60);
              const angle = Math.atan2(dy, dx);
              const power = dist / 60;
              this.joystickVector[0] = Math.cos(angle) * power;
              this.joystickVector[2] = -Math.sin(angle) * power;
              break;
            }
          }
        } else if (this.touchState.mode === 'rotate' && e.touches.length === 1) {
          const touch = e.touches[0]!;
          const lastPos = this.touchState.lastPos ?? [touch.clientX, touch.clientY];
          const dx = touch.clientX - lastPos[0];
          const dy = touch.clientY - lastPos[1];
          this.camera.yaw += dx * 0.008;
          this.camera.pitch += dy * 0.008;
          this.touchState.lastPos = [touch.clientX, touch.clientY];
          this.requestRender();
        } else if (this.touchState.mode === 'pan' && e.touches.length >= 2) {
          const first = e.touches[0]!;
          const second = e.touches[1]!;
          const cx = (first.clientX + second.clientX) / 2;
          const cy = (first.clientY + second.clientY) / 2;
          const lastPos = this.touchState.lastPos ?? [cx, cy];
          const pdx = cx - lastPos[0];
          const pdy = cy - lastPos[1];
          this.pan([-pdx, -pdy]);

          const dist = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
          const zoomDelta = (dist - this.touchState.lastPinchDist) * this.speedScale * 0.02;
          const forward = glMatrix.vec3.fromValues(0, 0, zoomDelta);
          glMatrix.vec3.rotateX(forward, forward, [0, 0, 0], -this.camera.pitch);
          glMatrix.vec3.rotateY(forward, forward, [0, 0, 0], -this.camera.yaw);
          glMatrix.vec3.add(this.camera.pos, this.camera.pos, forward);

          this.touchState.lastPos = [cx, cy];
          this.touchState.lastPinchDist = dist;
          this.requestRender();
        }
      },
      { passive: false, signal: this.events.signal },
    );

    this.canvas.addEventListener(
      'touchend',
      () => {
        if (this.touchState.mode === 'joystick') {
          glMatrix.vec3.set(this.joystickVector, 0, 0, 0);
        }
        this.touchState.mode = 'none';
      },
      { signal: this.events.signal },
    );
  }

  private setupVerticalButtons(): void {
    const btnUp = document.getElementById('btn-up');
    const btnDown = document.getElementById('btn-down');
    if (!btnUp || !btnDown) return;
    btnUp.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        this.pressedKeys.add('Space');
      },
      { signal: this.events.signal },
    );
    btnUp.addEventListener(
      'touchend',
      () => {
        this.pressedKeys.delete('Space');
      },
      { signal: this.events.signal },
    );
    btnDown.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        this.pressedKeys.add('ShiftLeft');
      },
      { signal: this.events.signal },
    );
    btnDown.addEventListener(
      'touchend',
      () => {
        this.pressedKeys.delete('ShiftLeft');
      },
      { signal: this.events.signal },
    );
  }

  private pan(offset: [number, number]): void {
    const move = glMatrix.vec3.fromValues(offset[0] / 500, -offset[1] / 500, 0);
    glMatrix.vec3.rotateX(move, move, [0, 0, 0], -this.camera.pitch);
    glMatrix.vec3.rotateY(move, move, [0, 0, 0], -this.camera.yaw);
    glMatrix.vec3.add(this.camera.pos, this.camera.pos, move);
  }

  private setupIntersectionObserver(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this.resume();
          } else {
            this.pause();
          }
        }
      },
      { threshold: 0 },
    );
    this.observer.observe(this.container);
  }

  pause(): void {
    if (this.isPaused) return;
    this.isPaused = true;
    this.pressedKeys.clear();
  }

  resume(): void {
    this.isPaused = false;
    this.requestRender();
  }

  resize(): void {
    this.requestRender();
  }

  async addLayer(y: number, data: LayerData): Promise<void> {
    if (this.disposed) return;
    const bitmap = await createImageBitmap(new Blob([data.atlas], { type: 'image/png' }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    if (this.disposed) {
      bitmap.close();
      return;
    }
    const atlas = texture(this.gpu, {
      kind: '2d',
      size: [bitmap.width, bitmap.height],
      format: 'rgba8unorm-srgb',
      usage: ['copy_dst', 'render_attachment', 'texture_binding'],
    });
    try {
      this.gpu.gpu.queue.copyExternalImageToTexture(
        { source: bitmap },
        { texture: atlas.gpu, mipLevel: 0, origin: [0, 0, 0] },
        [bitmap.width, bitmap.height],
      );
    } finally {
      bitmap.close();
    }

    const scale = data.scale;
    const translation = data.translation;
    const transform = uniforms(this.gpu, {
      scale: new Float32Array([scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1, 0]),
      translation: new Float32Array([translation[0] ?? 0, translation[1] ?? 0, translation[2] ?? 0, 0]),
      normalScale: new Float32Array([
        scale[0] ? 1 / scale[0] : 0,
        scale[1] ? 1 / scale[1] : 0,
        scale[2] ? 1 / scale[2] : 0,
        0,
      ]),
    });

    const primitives: RenderPrimitive[] = [];
    try {
      for (const primitive of data.primitives) {
        const meshGeometry = geometry(this.gpu, {
          buffers: [
            { attributes: { position: 'sint16x4' }, data: packPositions(primitive.position) },
            { attributes: { normal: 'snorm8x4' }, data: packNormals(primitive.normal) },
            { attributes: { uv: 'float32x2' }, data: primitive.uv },
            { attributes: { color: 'unorm8x4' }, data: primitive.color },
          ],
          indices: primitive.indices,
          topology: 'triangle-list',
        });
        const transparent = primitive.material.alphaMode === 'BLEND';
        const culls =
          transparent && primitive.material.doubleSided
            ? (['front', 'back'] as const)
            : ([primitive.material.doubleSided ? 'none' : 'back'] as const);
        const draws: Draw[] = [];
        try {
          for (const cull of culls) {
            const primitiveDraw = draw(this.gpu, {
              shader: viewerShader,
              geometry: meshGeometry,
              entry: {
                vertex: 'vs_main',
                fragment: primitive.material.alphaMode === 'MASK' ? 'fs_cutout' : 'fs_main',
              },
              cull,
              ...(primitive.material.alphaMode === 'MASK'
                ? { constants: { alphaCutoff: primitive.material.alphaCutoff ?? 0.5 } }
                : {}),
              ...(transparent
                ? { blend: 'alpha' as const, depth: { write: false, compare: 'less-equal' as const } }
                : {}),
              set: { camera: this.sharedCamera, layer: transform, atlas, atlasSampler: this.atlasSampler },
            });
            await primitiveDraw.compile(this.surface);
            if (this.disposed) throw new Error('viewer disposed');
            draws.push(primitiveDraw);
          }
        } catch (error) {
          for (const item of draws) item.dispose();
          meshGeometry.destroy();
          throw error;
        }
        primitives.push({ geometry: meshGeometry, draws, transparent });
      }
    } catch (error) {
      for (const primitive of primitives) {
        for (const item of primitive.draws) item.dispose();
        primitive.geometry.destroy();
      }
      atlas.destroy();
      throw error;
    }

    const previous = this.layers.get(y);
    if (previous) this.disposeLayer(previous);
    this.layers.set(y, { primitives, texture: atlas, transform, visible: true });
  }

  setRange(min: number, max: number): void {
    for (const [y, layer] of this.layers) layer.visible = y >= min && y < max;
    this.requestRender();
  }

  frame(min: number[], max: number[]): void {
    const center = glMatrix.vec3.fromValues((min[0]! + max[0]!) / 2, (min[1]! + max[1]!) / 2, (min[2]! + max[2]!) / 2);
    const size = glMatrix.vec3.fromValues(max[0]! - min[0]! + 1, max[1]! - min[1]! + 1, max[2]! - min[2]! + 1);
    const extent = Math.max(size[0], size[1], size[2]);
    this.speedScale = Math.min(Math.max(Math.sqrt(extent) / 5, 0.2), 5);
    const back = glMatrix.vec3.fromValues(0, 0, extent / Math.min(this.aspect(), 1));
    glMatrix.vec3.rotateX(back, back, [0, 0, 0], -this.camera.pitch);
    glMatrix.vec3.rotateY(back, back, [0, 0, 0], -this.camera.yaw);
    glMatrix.vec3.add(center, center, back);
    glMatrix.vec3.set(this.camera.pos, -center[0], -center[1], -center[2]);
    this.createGrid(min, max, extent);
    this.requestRender();

    // Show mobile hints and vertical controls until the first touch.
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;

    const vControls = document.getElementById('vertical-controls');
    const hints = document.getElementById('touch-hints');
    if (vControls) vControls.classList.remove('hidden');
    if (!hints) return;

    hints.classList.remove('hidden');
    document.addEventListener(
      'touchstart',
      () => {
        hints.style.opacity = '0';
        setTimeout(() => {
          hints.classList.add('hidden');
          hints.style.opacity = '';
        }, 500);
        if (vControls) vControls.classList.add('fade-guide');
      },
      { once: true, passive: true, signal: this.events.signal },
    );
  }

  private aspect(): number {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    return width / Math.max(height, 1);
  }

  private createGrid(min: number[], max: number[], extent: number): void {
    this.disposeGrid();
    const size = Math.ceil(extent);
    const divisions = Math.ceil(extent);
    if (divisions <= 0) return;
    const half = size / 2;
    const step = size / divisions;
    const centerX = (min[0]! + max[0]!) / 2;
    const centerZ = (min[2]! + max[2]!) / 2;
    const groundY = min[1]! - 0.51;
    const colorCenter = 0x55 / 255;
    const colorGrid = 0x33 / 255;
    const vertexCount = 4 * (divisions + 1);
    const data: Float32Array<ArrayBuffer> = new Float32Array(vertexCount * 6);
    let cursor = 0;
    const pushVertex = (x: number, y: number, z: number, color: number) => {
      data[cursor++] = x;
      data[cursor++] = y;
      data[cursor++] = z;
      data[cursor++] = color;
      data[cursor++] = color;
      data[cursor++] = color;
    };
    for (let i = 0; i <= divisions; i++) {
      const offset = -half + step * i;
      const color = Math.abs(offset) < 1e-6 ? colorCenter : colorGrid;
      const x = centerX + offset;
      pushVertex(x, groundY, centerZ - half, color);
      pushVertex(x, groundY, centerZ + half, color);
      const z = centerZ + offset;
      pushVertex(centerX - half, groundY, z, color);
      pushVertex(centerX + half, groundY, z, color);
    }
    this.gridGeometry = geometry(this.gpu, {
      buffers: [
        {
          attributes: {
            position: 'float32x3',
            color: 'float32x3',
          },
          data,
        },
      ],
      topology: 'line-list',
    });
    this.gridDraw = draw(this.gpu, {
      shader: gridShader,
      geometry: this.gridGeometry,
      set: { camera: this.sharedCamera },
    });
  }

  private disposeGrid(): void {
    this.gridDraw?.dispose();
    this.gridGeometry?.destroy();
    this.gridDraw = undefined;
    this.gridGeometry = undefined;
  }

  private disposeLayer(layer: RenderLayer): void {
    for (const primitive of layer.primitives) {
      for (const item of primitive.draws) item.dispose();
      primitive.geometry.destroy();
    }
    layer.texture.destroy();
  }

  private updateViewProjection(): void {
    glMatrix.mat4.perspectiveZO(this.projection, (70 * Math.PI) / 180, this.aspect(), 0.1, 10000);
    const { pos, pitch, yaw } = this.camera;
    glMatrix.vec3.set(this.eye, -pos[0], -pos[1], -pos[2]);
    glMatrix.vec3.set(this.forward, 0, 0, -1);
    glMatrix.vec3.rotateX(this.forward, this.forward, [0, 0, 0], -pitch);
    glMatrix.vec3.rotateY(this.forward, this.forward, [0, 0, 0], -yaw);
    glMatrix.vec3.set(this.up, 0, 1, 0);
    glMatrix.vec3.rotateX(this.up, this.up, [0, 0, 0], -pitch);
    glMatrix.vec3.rotateY(this.up, this.up, [0, 0, 0], -yaw);
    glMatrix.vec3.add(this.target, this.eye, this.forward);
    glMatrix.mat4.lookAt(this.view, this.eye, this.target, this.up);
    glMatrix.mat4.multiply(this.viewProjection, this.projection, this.view);
  }

  private render = (): void => {
    if (this.isPaused || this.disposed || this.layers.size === 0) return;
    this.camera.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.camera.pitch));
    this.updateViewProjection();
    this.sharedCamera.set({ viewProjection: this.viewProjection });
    frame(this.gpu, (currentFrame) => {
      currentFrame.pass({ target: this.surface, clear: [0, 0, 0, 0], clearDepth: 1 }, (pass) => {
        for (const layer of this.layers.values()) {
          if (!layer.visible) continue;
          for (const primitive of layer.primitives) {
            if (primitive.transparent) continue;
            for (const item of primitive.draws) pass.draw(item);
          }
        }
        if (this.gridDraw) pass.draw(this.gridDraw);
        for (const layer of this.layers.values()) {
          if (!layer.visible) continue;
          for (const primitive of layer.primitives) {
            if (!primitive.transparent) continue;
            for (const item of primitive.draws) pass.draw(item);
          }
        }
      });
    });
  };

  requestRender(): void {
    if (this.isRequested || this.disposed) return;

    this.isRequested = true;
    requestAnimationFrame(() => {
      this.isRequested = false;
      this.render();
    });
  }

  move3d(direction: vec3, relativeVertical = false): void {
    const offset = glMatrix.vec3.fromValues(-direction[0], direction[1], direction[2]);

    if (relativeVertical) {
      glMatrix.vec3.rotateX(offset, offset, [0, 0, 0], -this.camera.pitch);
    }
    glMatrix.vec3.rotateY(offset, offset, [0, 0, 0], -this.camera.yaw);

    glMatrix.vec3.add(this.camera.pos, this.camera.pos, offset);

    this.requestRender();
  }

  private startMovementTick(): void {
    this.tick = window.setInterval(() => {
      const jv = this.joystickVector;
      if (this.isPaused || (!this.pressedKeys.size && jv[0] === 0 && jv[2] === 0)) return;
      const direction = glMatrix.vec3.create();
      const s = this.speedScale;

      const keyMap: Record<string, [number, number, number]> = {
        KeyW: [0, 0, 0.2 * s],
        KeyS: [0, 0, -0.2 * s],
        KeyA: [-0.2 * s, 0, 0],
        KeyD: [0.2 * s, 0, 0],
        Space: [0, -0.2 * s, 0],
        ShiftLeft: [0, 0.2 * s, 0],
      };

      this.pressedKeys.forEach((k) => {
        const move = keyMap[k];
        if (move) glMatrix.vec3.add(direction, direction, move);
      });

      if (jv[0] !== 0 || jv[2] !== 0) {
        const js = 0.3 * s;
        glMatrix.vec3.add(direction, direction, [jv[0] * js, 0, jv[2] * js]);
      }

      if (glMatrix.vec3.length(direction) > 0) {
        this.move3d(direction, false);
      }
    }, 1000 / 60);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.events.abort();
    clearInterval(this.tick);
    this.observer?.disconnect();
    this.isPaused = true;
    this.disposeGrid();
    for (const layer of this.layers.values()) this.disposeLayer(layer);
    this.layers.clear();
    this.gpu.dispose();
  }
}

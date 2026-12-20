import { vec3 } from "gl-matrix";
import * as THREE from "three";

import type { LayerData } from "./decode-layer";

interface TouchState {
  mode: "none" | "joystick" | "rotate" | "pan";
  lastPos: [number, number] | null;
  joystickStart: [number, number] | null;
  lastPinchDist: number;
}

/**
 * Own preview geometry, rendering and interactive layer selection.
 */
export class LitematicEngine {
  private readonly container: HTMLElement | null;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly lens = new THREE.PerspectiveCamera(70, 1, 0.1, 10000);
  private readonly layers = new Map<number, THREE.Group>();
  private readonly loader = new THREE.TextureLoader();
  private readonly events = new AbortController();
  private grid?: THREE.GridHelper;
  private speedScale = 1.0;
  private isPaused = false;
  private observer?: IntersectionObserver;
  private tick = 0;
  private readonly joystickVector: vec3;
  private readonly pressedKeys = new Set<string>();
  private isRequested = false;
  private touchState: TouchState = {
    mode: "none",
    lastPos: null,
    joystickStart: null,
    lastPinchDist: 0,
  };

  mirrorMode = false;

  readonly camera: { pitch: number; yaw: number; pos: vec3 };

  constructor(containerId: string) {
    this.container = document.getElementById(containerId);
    this.canvas = this.container!.querySelector("canvas")!;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true });
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xbcbcbc, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(-4, 10, 7);
    this.scene.add(sun);
    this.joystickVector = vec3.create();
    this.camera = {
      pitch: 0.5,
      yaw: 0.5,
      pos: vec3.fromValues(0, -5, -30),
    };
    this.init();
  }

  private init(): void {
    if (!this.container) return;

    this.resize();
    window.addEventListener("resize", () => this.resize(), { signal: this.events.signal });

    this.setupInputs();
    this.setupVerticalButtons();
    this.startMovementTick();
    this.setupIntersectionObserver();
  }

  private setupInputs(): void {
    document.addEventListener(
      "keydown",
      (e) => {
        const tag = e.target && (e.target as HTMLElement).tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const handled = [
          "KeyW",
          "KeyS",
          "KeyA",
          "KeyD",
          "Space",
          "ShiftLeft",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ];
        if (handled.includes(e.code)) {
          e.preventDefault();
        }
        this.pressedKeys.add(e.code);
      },
      { signal: this.events.signal },
    );

    document.addEventListener(
      "keyup",
      (e) => {
        this.pressedKeys.delete(e.code);
      },
      { signal: this.events.signal },
    );

    window.addEventListener(
      "blur",
      () => {
        this.pressedKeys.clear();
        console.log("窗口失去焦点");
      },
      { signal: this.events.signal },
    );

    window.addEventListener(
      "contextmenu",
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
      "mousedown",
      (e) => {
        isDragging = true;
        lastPos = [e.clientX, e.clientY];
      },
      { signal: this.events.signal },
    );

    window.addEventListener(
      "mousemove",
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

    window.addEventListener("mouseup", () => (isDragging = false), { signal: this.events.signal });
  }

  private setupTouchInteractions(): void {
    const isJoystickZone = (x: number) =>
      this.mirrorMode ? x >= window.innerWidth * 0.6 : x < window.innerWidth * 0.4;

    this.canvas.addEventListener(
      "touchstart",
      (e) => {
        if (this.layers.size === 0) return;
        if (e.cancelable) e.preventDefault();

        if (e.touches.length === 1) {
          const touch = e.touches[0]!;
          if (isJoystickZone(touch.clientX)) {
            this.touchState.mode = "joystick";
            this.touchState.joystickStart = [touch.clientX, touch.clientY];
          } else {
            this.touchState.mode = "rotate";
            this.touchState.lastPos = [touch.clientX, touch.clientY];
          }
        } else if (e.touches.length >= 2) {
          this.touchState.mode = "pan";
          const first = e.touches[0]!;
          const second = e.touches[1]!;
          const cx = (first.clientX + second.clientX) / 2;
          const cy = (first.clientY + second.clientY) / 2;
          this.touchState.lastPos = [cx, cy];
          this.touchState.lastPinchDist = Math.hypot(
            first.clientX - second.clientX,
            first.clientY - second.clientY,
          );
        }
      },
      { passive: false, signal: this.events.signal },
    );

    this.canvas.addEventListener(
      "touchmove",
      (e) => {
        if (this.layers.size === 0) return;
        if (e.cancelable) e.preventDefault();

        if (this.touchState.mode === "joystick" && e.touches.length >= 1) {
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
        } else if (this.touchState.mode === "rotate" && e.touches.length === 1) {
          const touch = e.touches[0]!;
          const lastPos = this.touchState.lastPos ?? [touch.clientX, touch.clientY];
          const dx = touch.clientX - lastPos[0];
          const dy = touch.clientY - lastPos[1];
          this.camera.yaw += dx * 0.008;
          this.camera.pitch += dy * 0.008;
          this.touchState.lastPos = [touch.clientX, touch.clientY];
          this.requestRender();
        } else if (this.touchState.mode === "pan" && e.touches.length >= 2) {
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
          const forward = vec3.fromValues(0, 0, zoomDelta);
          vec3.rotateX(forward, forward, [0, 0, 0], -this.camera.pitch);
          vec3.rotateY(forward, forward, [0, 0, 0], -this.camera.yaw);
          vec3.add(this.camera.pos, this.camera.pos, forward);

          this.touchState.lastPos = [cx, cy];
          this.touchState.lastPinchDist = dist;
          this.requestRender();
        }
      },
      { passive: false, signal: this.events.signal },
    );

    this.canvas.addEventListener(
      "touchend",
      () => {
        if (this.touchState.mode === "joystick") {
          vec3.set(this.joystickVector, 0, 0, 0);
        }
        this.touchState.mode = "none";
      },
      { signal: this.events.signal },
    );
  }

  private setupVerticalButtons(): void {
    const btnUp = document.getElementById("btn-up");
    const btnDown = document.getElementById("btn-down");
    if (!btnUp || !btnDown) return;
    btnUp.addEventListener(
      "touchstart",
      (e) => {
        e.preventDefault();
        this.pressedKeys.add("Space");
      },
      { signal: this.events.signal },
    );
    btnUp.addEventListener(
      "touchend",
      () => {
        this.pressedKeys.delete("Space");
      },
      { signal: this.events.signal },
    );
    btnDown.addEventListener(
      "touchstart",
      (e) => {
        e.preventDefault();
        this.pressedKeys.add("ShiftLeft");
      },
      { signal: this.events.signal },
    );
    btnDown.addEventListener(
      "touchend",
      () => {
        this.pressedKeys.delete("ShiftLeft");
      },
      { signal: this.events.signal },
    );
  }

  private pan(offset: [number, number]): void {
    const move = vec3.fromValues(offset[0] / 500, -offset[1] / 500, 0);
    vec3.rotateX(move, move, [0, 0, 0], -this.camera.pitch);
    vec3.rotateY(move, move, [0, 0, 0], -this.camera.yaw);
    vec3.add(this.camera.pos, this.camera.pos, move);
  }

  private setupIntersectionObserver(): void {
    if (typeof IntersectionObserver === "undefined") return;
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
    if (this.container) this.observer.observe(this.container);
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
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.lens.aspect = window.innerWidth / window.innerHeight;
    this.lens.updateProjectionMatrix();
    this.requestRender();
  }

  async addLayer(y: number, data: LayerData): Promise<void> {
    const url = URL.createObjectURL(new Blob([data.atlas], { type: "image/png" }));
    const map = await this.loader.loadAsync(url).finally(() => URL.revokeObjectURL(url));
    if (this.events.signal.aborted) {
      map.dispose();
      return;
    }
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;

    const layer = new THREE.Group();
    layer.position.fromArray(data.translation);
    layer.scale.fromArray(data.scale);
    for (const { position, normal, uv, color, indices, material, min, max } of data.primitives) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3, true));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.setAttribute("color", new THREE.BufferAttribute(color, 4, true));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      const bounds = new THREE.Box3(
        new THREE.Vector3().fromArray(min),
        new THREE.Vector3().fromArray(max),
      );
      geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());

      const transparent = material.alphaMode === "BLEND";
      const options = {
        map,
        vertexColors: true,
        transparent,
        depthWrite: !transparent,
        alphaTest: material.alphaMode === "MASK" ? (material.alphaCutoff ?? 0.5) : 0,
      };
      // Equal depth sorts by mesh id. Keep the two passes adjacent
      // without invalidating the material twice on every frame.
      const sides =
        transparent && material.doubleSided
          ? [THREE.BackSide, THREE.FrontSide]
          : [material.doubleSided ? THREE.DoubleSide : THREE.FrontSide];
      for (const side of sides) {
        layer.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...options, side })));
      }
    }
    this.layers.set(y, layer);
    this.scene.add(layer);
  }

  setRange(min: number, max: number): void {
    for (const [y, layer] of this.layers) layer.visible = y >= min && y < max;
    this.requestRender();
  }

  frame(min: number[], max: number[]): void {
    const center = new THREE.Vector3().fromArray(min).lerp(new THREE.Vector3().fromArray(max), 0.5);
    const size = new THREE.Vector3()
      .fromArray(max)
      .sub(new THREE.Vector3().fromArray(min))
      .addScalar(1);
    const extent = Math.max(size.x, size.y, size.z);
    this.speedScale = Math.min(Math.max(Math.sqrt(extent) / 5, 0.2), 5);
    const back = new THREE.Vector3(0, 0, extent / Math.min(this.lens.aspect, 1)).applyEuler(
      new THREE.Euler(-this.camera.pitch, -this.camera.yaw, 0, "YXZ"),
    );
    center.add(back);
    vec3.set(this.camera.pos, -center.x, -center.y, -center.z);
    this.grid = new THREE.GridHelper(Math.ceil(extent), Math.ceil(extent), 0x555555, 0x333333);
    this.grid.position.set((min[0]! + max[0]!) / 2, min[1]! - 0.51, (min[2]! + max[2]!) / 2);
    this.scene.add(this.grid);
    this.requestRender();

    // Show mobile hints and vertical controls until the first touch.
    const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;

    const vControls = document.getElementById("vertical-controls");
    const hints = document.getElementById("touch-hints");
    if (vControls) vControls.classList.remove("hidden");
    if (!hints) return;

    hints.classList.remove("hidden");
    document.addEventListener(
      "touchstart",
      () => {
        hints.style.opacity = "0";
        setTimeout(() => {
          hints.classList.add("hidden");
          hints.style.opacity = "";
        }, 500);
        if (vControls) vControls.classList.add("fade-guide");
      },
      { once: true, passive: true, signal: this.events.signal },
    );
  }

  private render = (): void => {
    if (this.isPaused || this.layers.size === 0) return;
    this.camera.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.camera.pitch));
    this.lens.rotation.set(-this.camera.pitch, -this.camera.yaw, 0, "YXZ");
    this.lens.position.fromArray(this.camera.pos).negate();
    this.renderer.render(this.scene, this.lens);
  };

  requestRender(): void {
    if (this.isRequested) return;

    this.isRequested = true;
    requestAnimationFrame(() => {
      this.render();
      this.isRequested = false;
    });
  }

  move3d(direction: vec3, relativeVertical = false): void {
    const offset = vec3.fromValues(-direction[0], direction[1], direction[2]);

    if (relativeVertical) {
      vec3.rotateX(offset, offset, [0, 0, 0], -this.camera.pitch);
    }
    vec3.rotateY(offset, offset, [0, 0, 0], -this.camera.yaw);

    vec3.add(this.camera.pos, this.camera.pos, offset);

    this.requestRender();
  }

  private startMovementTick(): void {
    this.tick = window.setInterval(() => {
      const jv = this.joystickVector;
      if (this.isPaused || (!this.pressedKeys.size && jv[0] === 0 && jv[2] === 0)) return;
      const direction = vec3.create();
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
        if (move) vec3.add(direction, direction, move);
      });

      if (jv[0] !== 0 || jv[2] !== 0) {
        const js = 0.3 * s;
        vec3.add(direction, direction, [jv[0] * js, 0, jv[2] * js]);
      }

      if (vec3.length(direction) > 0) {
        this.move3d(direction, false);
      }
    }, 1000 / 60);
  }
  dispose(): void {
    this.events.abort();
    clearInterval(this.tick);
    this.observer?.disconnect();
    this.isPaused = true;
    const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return;
      resources.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if ("map" in material && material.map instanceof THREE.Texture) resources.add(material.map);
        resources.add(material);
      }
    });
    for (const resource of resources) resource.dispose();
    this.renderer.dispose();
  }
}

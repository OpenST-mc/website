import type { LitematicEngine } from './engine/viewer';
import type { ViewerMessage } from './engine/mesh-worker';
import { hideLoading } from './ui/loading';
import { notify } from '../../lib/feedback/notify';

declare const VIEWER_ENGINE_VERSION: string;

let engine: LitematicEngine | null = null;
let worker: Worker | null = null;
let generation = 0;
/** Read the active preview engine without creating a renderer. */
export function getEngine() {
  return engine;
}

/** Cancel pending work and dispose the active preview renderer. */
export function clearPreview(): void {
  generation++;
  worker?.terminate();
  worker = null;
  engine?.dispose();
  engine = null;
}

/** Replace the preview and ignore results from superseded loads. */
export async function loadAndProcessFile(file: Blob | Promise<Blob>): Promise<void> {
  clearPreview();
  const current = generation;
  const panel = document.getElementById('main-content');
  try {
    if (file instanceof File && !file.name.toLowerCase().endsWith('.litematic'))
      throw new Error('请选择 .litematic 文件，压缩包请先解压');
    const viewerReady = import('./engine/viewer').then(async ({ LitematicEngine }) => {
      if (generation !== current) return null;
      const view = await LitematicEngine.create('viewer');
      if (generation !== current) {
        view.dispose();
        return null;
      }
      engine = view;
      view.mirrorMode = document.querySelector<HTMLInputElement>('#mirror-toggle')?.checked ?? false;
      return view;
    });
    worker = new Worker(`/Extra-Function/litematic-preview/resource/${VIEWER_ENGINE_VERSION}/mesh-worker.js`, {
      type: 'module',
    });
    const task = worker;
    await new Promise<void>((resolve, reject) => {
      viewerReady.catch(reject);
      let pending = Promise.resolve();
      task.onerror = (event) => reject(new Error(event.message));
      task.onmessage = ({ data }: MessageEvent<ViewerMessage>) => {
        pending = pending
          .then(async () => {
            const view = await viewerReady;
            if (!view || generation !== current) return;
            switch (data.kind) {
              case 'bounds':
                view.frame(data.min, data.max);
                createRangeSliders(data.max[1]! - data.min[1]! + 1, data.min[1]!);
                createMaterialsList(data.counts);
                break;
              case 'layer':
                await view.addLayer(data.y, data.layer);
                break;
              case 'done':
                resolve();
                break;
              case 'error':
                throw new Error(data.message);
            }
          })
          .catch(reject);
      };
      void Promise.resolve(file)
        .then((blob) => {
          if (generation === current) task.postMessage(blob);
        })
        .catch(reject);
    });
    if (generation !== current) return;
    task.terminate();
    worker = null;
    (await viewerReady)?.requestRender();
    if (panel) panel.style.display = 'none';
    document.getElementById('cancel-preview-btn')?.classList.remove('hidden');
  } catch (error) {
    if (generation !== current) return;
    clearPreview();
    if (panel) panel.style.display = 'flex';
    panel?.classList.remove('opacity-0', 'pointer-events-none', 'scale-95');
    notify('error', error instanceof Error ? `无法预览：${error.message}` : '文件解析失败');
  } finally {
    if (generation === current || !engine) hideLoading();
  }
}

/** Render uploaded material names as text with their block counts. */
export function createMaterialsList(blockCounts: Record<string, number>): void {
  const materialList = document.getElementById('settings-material-list');
  if (!materialList) return;

  const totalBlocks = Object.values(blockCounts).reduce(function (a, b) {
    return a + b;
  }, 0);

  const header = document.createElement('div');
  header.className = 'text-xs font-mono text-white/70 uppercase tracking-wider mb-2';
  header.innerText = 'Material List (' + totalBlocks + ' blocks)';

  materialList.innerHTML = '';
  materialList.appendChild(header);

  Object.entries(blockCounts)
    .sort(function (a, b) {
      return b[1] - a[1];
    })
    .forEach(function (entry) {
      const key = entry[0];
      const val = entry[1];
      const item = document.createElement('div');
      item.className = 'count-item flex justify-between items-center group';
      // Material names come from uploads; use textContent to prevent
      // HTML injection.
      const nameSpan = document.createElement('span');
      nameSpan.className = 'opacity-70 group-hover:opacity-100 transition-opacity';
      nameSpan.textContent = key.replace('minecraft:', '');
      const countSpan = document.createElement('span');
      countSpan.className = 'font-mono text-[#40B5AD]';
      countSpan.textContent = String(val);
      item.append(nameSpan, countSpan);
      materialList.appendChild(item);
    });

  const downloadBtn = document.createElement('button');
  downloadBtn.textContent = '下载 CSV';
  downloadBtn.className =
    'w-full mt-2 py-1.5 border border-[#40B5AD]/30 hover:bg-[#40B5AD]/10 ' +
    'text-[#40B5AD] transition-all rounded text-xs font-mono uppercase';
  downloadBtn.onclick = function () {
    const csv = Object.entries(blockCounts)
      .sort(function (a, b) {
        return b[1] - a[1];
      })
      .map(function (e) {
        return e[0] + ',' + e[1];
      })
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'material_list.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  materialList.appendChild(downloadBtn);
}

/** Bind the visible layer range to the active preview engine. */
export function createRangeSliders(maxHeight: number, base: number): void {
  const slidersDiv = document.getElementById('settings-sliders');
  if (!slidersDiv) return;

  slidersDiv.innerHTML = '';

  const createStyling = (el: HTMLInputElement) => {
    el.className = 'w-full accent-[#40B5AD] bg-white/10 h-1 rounded-lg appearance-none cursor-pointer';
  };

  const minLabel = document.createElement('label');
  minLabel.className = 'text-[10px] font-mono text-white/60 uppercase';
  minLabel.textContent = 'Height Min';
  minLabel.htmlFor = 'preview-height-min';

  const minSlider = document.createElement('input');
  minSlider.type = 'range';
  minSlider.id = minLabel.htmlFor;
  minSlider.min = '0';
  minSlider.max = String(maxHeight);
  minSlider.value = '0';
  createStyling(minSlider);

  const maxLabel = document.createElement('label');
  maxLabel.className = 'text-[10px] font-mono text-white/60 uppercase mt-2';
  maxLabel.textContent = 'Height Max';
  maxLabel.htmlFor = 'preview-height-max';

  const maxSlider = document.createElement('input');
  maxSlider.type = 'range';
  maxSlider.id = maxLabel.htmlFor;
  maxSlider.min = '0';
  maxSlider.max = String(maxHeight);
  maxSlider.value = String(maxHeight);
  createStyling(maxSlider);

  let yMin = 0;
  let yMax = maxHeight;
  let updateScheduled = false;

  const updateView = () => {
    if (updateScheduled) return;
    updateScheduled = true;
    requestAnimationFrame(function () {
      updateScheduled = false;
      const engine = getEngine();
      if (engine) {
        const actualMin = Math.min(yMin, yMax);
        const actualMax = Math.max(yMin, yMax);
        engine.setRange(base + actualMin, base + actualMax);
      }
    });
  };

  // Update on input so the preview reacts before the control loses
  // focus.
  minSlider.oninput = (e) => {
    yMin = parseInt((e.target as HTMLInputElement).value, 10);
    updateView();
  };

  maxSlider.oninput = (e) => {
    yMax = parseInt((e.target as HTMLInputElement).value, 10);
    updateView();
  };

  slidersDiv.appendChild(minLabel);
  slidersDiv.appendChild(minSlider);
  slidersDiv.appendChild(maxLabel);
  slidersDiv.appendChild(maxSlider);
}

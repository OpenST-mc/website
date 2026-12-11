import fs from 'node:fs';
import path from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import binaryen from 'binaryen';
import ts from 'typescript';

// The upstream renderer build omits meshing. Keep its dependencies
// from the full build, including Diplomat's handle finalizers.
const viewerExports = new Set([
  'memory',
  'diplomat_init',
  'diplomat_alloc',
  'diplomat_free',
  'diplomat_buffer_write_create',
  'diplomat_buffer_write_destroy',
  'diplomat_buffer_write_get_bytes',
  'diplomat_buffer_write_len',
  'MeshBytes_copy_into',
  'MeshBytes_destroy',
  'MeshBytes_len',
  'MeshConfig_create',
  'MeshConfig_destroy',
  'MeshResult_create_or_empty',
  'MeshResult_destroy',
  'MeshResult_to_glb_bytes',
  'MeshResult_vertex_count',
  'ResourcePack_destroy',
  'ResourcePack_from_bytes',
  'Schematic_clear_contents',
  'Schematic_copy_region',
  'Schematic_count_blocks_json',
  'Schematic_create',
  'Schematic_destroy',
  'Schematic_from_litematic',
  'Schematic_render_regions_json',
]);

function checkViewerCalls() {
  const program = ts.createProgram(['src/pages/litematic-preview/mesh-worker.ts'], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  });
  const checker = program.getTypeChecker();
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const method = checker.getResolvedSignature(node)?.declaration;
      if (method && ts.isMethodDeclaration(method) && method.getSourceFile().fileName.includes('/nucleation/')) {
        // Diplomat's JS methods are camelCase; its ABI is snake_case.
        const owner = method.parent.name.getText();
        const name = method.name.getText().replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
        if (!viewerExports.has(`${owner}_${name}`)) throw new Error(`Pruned viewer ABI: ${owner}.${method.name.text}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  for (const source of program.getSourceFiles()) {
    if (!source.isDeclarationFile) visit(source);
  }
}

export function buildViewerWasm(viewerDir) {
  checkViewerCalls();
  const source = fs.readFileSync('node_modules/nucleation/nucleation.wasm');
  // Preserve the full ABI at the original unversioned public URL.
  const legacy = path.join(viewerDir, 'nucleation.wasm');
  fs.writeFileSync(legacy, source);
  fs.writeFileSync(`${legacy}.br`, brotliCompressSync(source));
  const module = binaryen.readBinary(source);
  try {
    for (const name of viewerExports) {
      if (!module.getExport(name)) throw new Error(`Missing Nucleation viewer ABI: ${name}`);
    }
    for (const { name } of globalThis.WebAssembly.Module.exports(new globalThis.WebAssembly.Module(source))) {
      if (!viewerExports.has(name)) module.removeExport(name);
    }
    module.setFeatures(binaryen.Features.All);
    module.runPasses(['remove-unused-module-elements']);
    const bytes = module.emitBinary();
    const target = path.join(viewerDir, 'viewer.wasm');
    fs.writeFileSync(target, bytes);
    fs.writeFileSync(`${target}.br`, brotliCompressSync(bytes));
  } finally {
    module.dispose();
  }
}

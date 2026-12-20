import { MarkdownPreview } from '../../../components/markdown/MarkdownPreview';
import { LabeledInput, LabeledTextarea } from '../../../components/forms/FormFields';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { defaultDescription, buildInfoJson, flattenTagConfig, sanitizeZipName } from '../../../lib/files/packer';
import { notify } from '../../../lib/feedback/notify';
import { downloadFile } from '../../../lib/files/download';
import { previewAccept, validatePreviewFile, validateUploadFile } from '../../../lib/files/upload';
import { MaterialIcon } from '../../../components/icons/MaterialIcon';
import '../../../../css/ArchiveInput.css';
import './admin_tools.css';

const packerArchiveExtensions = ['.litematic'];

// Preserve the administrator packer's ZIP and info.json output
// format.
/**
 * Build administrator submission archives from editable form data.
 */
export default function Page() {
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [litematicFile, setLitematicFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [author, setAuthor] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [desc, setDesc] = useState(defaultDescription);
  const [isProcessing, setIsProcessing] = useState(false);
  const previewInputRef = useRef<HTMLInputElement>(null);
  const litematicInputRef = useRef<HTMLInputElement>(null);

  const flatConfig = useMemo(() => flattenTagConfig(), []);
  const selectedTags = useMemo(() => new Set(tags), [tags]);
  const isReady = Boolean(name && previewFile && litematicFile);

  const toggleTag = (tag: string) =>
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  const handlePreviewFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      const invalid = validatePreviewFile(file);
      if (invalid) {
        notify('error', invalid);
        e.target.value = '';
        setPreviewFile(null);
        return;
      }
    }
    setPreviewFile(file);
  };

  const handleArchiveFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      const invalid = validateUploadFile(file, { extensions: packerArchiveExtensions, label: '存档文件' });
      if (invalid) {
        notify('error', invalid);
        e.target.value = '';
        setLitematicFile(null);
        return;
      }
    }
    setLitematicFile(file);
  };

  const resetEverything = () => {
    setName('');
    setAuthor('');
    setTags([]);
    setDesc(defaultDescription);
    setPreviewFile(null);
    setLitematicFile(null);
    if (previewInputRef.current) previewInputRef.current.value = '';
    if (litematicInputRef.current) litematicInputRef.current.value = '';
  };

  const generateZip = async () => {
    if (isProcessing || !previewFile || !litematicFile || !name) return;
    setIsProcessing(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const now = new Date();
      const infoJson = buildInfoJson(
        { name, author, tags, desc, previewFileName: previewFile.name, litematicFileName: litematicFile.name },
        now,
      );
      const folder = zip.folder(name);
      if (!folder) throw new Error('zip folder failed');
      folder.file('info.json', JSON.stringify(infoJson, null, 4));
      folder.file(infoJson.preview, previewFile);
      folder.file(litematicFile.name, litematicFile);

      const blob = await zip.generateAsync({ type: 'blob' });
      await downloadFile(blob, `${sanitizeZipName(name)}.zip`, 500);
      resetEverything();
    } catch (e) {
      notify('error', '打包失败: ' + (e as Error).message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="bg-[#0f172a] text-slate-200 p-4 md:p-8 admin-tools-page">
      <div
        id="app"
        className={`max-w-6xl mx-auto transition-all ${isProcessing ? 'opacity-50 pointer-events-none' : ''}`}
      >
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#40B5AD] tracking-tighter italic">ADMIN PACKER PRO</h1>
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Responsive Factory Mode</p>
          </div>
          {isProcessing ? (
            <div
              className={
                'flex items-center gap-2 text-[#40B5AD] bg-[#40B5AD]/10 px-4 py-2 ' +
                'rounded-full border border-[#40B5AD]/20'
              }
            >
              <MaterialIcon name="settings" className="animate-spin" />
              <span className="text-xs font-bold uppercase">Packing &amp; Downloading...</span>
            </div>
          ) : null}
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-12">
          <div className="space-y-6 order-1">
            <div className="grid grid-cols-2 gap-4">
              <label
                className={
                  'border-2 border-dashed border-slate-700 p-4 rounded-2xl text-center ' +
                  'cursor-pointer hover:border-[#40B5AD]/50 hover:bg-[#40B5AD]/5 ' +
                  'transition-all peer-focus-visible:outline peer-focus-visible:outline-2 ' +
                  'peer-focus-visible:outline-[#40B5AD]'
                }
              >
                <MaterialIcon name="image" />
                <p
                  className={
                    'text-[10px] font-bold uppercase truncate px-2 ' +
                    (previewFile ? 'text-[#40B5AD]' : 'text-slate-500')
                  }
                >
                  {previewFile ? previewFile.name : 'Image'}
                </p>
                <input
                  type="file"
                  ref={previewInputRef}
                  onChange={handlePreviewFile}
                  className="sr-only peer"
                  accept={previewAccept}
                />
              </label>
              <label
                className={
                  'border-2 border-dashed border-slate-700 p-4 rounded-2xl text-center ' +
                  'cursor-pointer hover:border-[#40B5AD]/50 hover:bg-[#40B5AD]/5 ' +
                  'transition-all peer-focus-visible:outline peer-focus-visible:outline-2 ' +
                  'peer-focus-visible:outline-[#40B5AD]'
                }
              >
                <MaterialIcon name="inventory" />
                <p
                  className={
                    'text-[10px] font-bold uppercase truncate px-2 ' +
                    (litematicFile ? 'text-[#40B5AD]' : 'text-slate-500')
                  }
                >
                  {litematicFile ? litematicFile.name : 'Schem'}
                </p>
                <input
                  type="file"
                  ref={litematicInputRef}
                  onChange={handleArchiveFile}
                  className="sr-only peer"
                  accept=".litematic"
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <LabeledInput
                id="packer-name"
                label="作品名称"
                fieldClassName="flex-1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="作品名称"
                className={
                  'w-full bg-black/40 border border-white/10 p-3 rounded-xl text-white ' +
                  'focus:border-[#40B5AD] outline-none text-sm'
                }
              />
              <LabeledInput
                id="packer-author"
                label="作者"
                fieldClassName="sm:w-1/3"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="作者"
                className={
                  'w-full bg-black/40 border border-white/10 p-3 rounded-xl text-white ' +
                  'focus:border-[#40B5AD] outline-none text-sm'
                }
              />
            </div>

            <div className="space-y-2">
              <LabeledTextarea
                id="packer-description"
                label="简介"
                fieldClassName=""
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Markdown 简介..."
                className={
                  'w-full bg-black/40 border border-white/10 p-4 rounded-xl text-white h-48 ' +
                  'lg:h-64 resize-none outline-none focus:border-[#40B5AD] font-mono text-sm'
                }
              />
            </div>

            <div className="space-y-4 bg-black/20 p-4 rounded-2xl border border-white/5">
              {Object.entries(flatConfig).map(([cat, catTags]) => (
                <div key={cat} className="space-y-2">
                  <p className="text-[9px] text-[#40B5AD]/50 font-bold uppercase tracking-widest">{cat}</p>
                  <div className="flex flex-wrap gap-2">
                    {catTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={
                          'px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ' +
                          'uppercase tracking-tight ' +
                          (selectedTags.has(tag)
                            ? 'bg-[#40B5AD] text-slate-900 border-[#40B5AD]'
                            : 'bg-white/5 text-slate-500 border-white/10')
                        }
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={generateZip}
              disabled={!isReady || isProcessing}
              className={
                'w-full bg-[#40B5AD] hover:brightness-110 disabled:opacity-10 ' +
                'text-slate-900 font-black py-5 rounded-2xl transition-all shadow-xl ' +
                'shadow-[#40B5AD]/10 active:scale-95 text-sm uppercase tracking-widest'
              }
            >
              {isProcessing ? 'Working...' : 'Pack & Download'}
            </button>
          </div>

          <div className="flex flex-col order-2 lg:border-l lg:border-white/5 lg:pl-12">
            <p className="text-[10px] text-[#40B5AD] font-bold uppercase tracking-widest mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#40B5AD]" />
              Live Preview
            </p>
            <div
              className={
                'bg-white/[0.02] border border-white/5 p-6 rounded-3xl overflow-y-auto ' +
                'markdown-body min-h-[200px] max-h-[400px] lg:max-h-full lg:flex-grow'
              }
            >
              {desc ? (
                <MarkdownPreview markdown={desc} />
              ) : (
                <div className="text-slate-600 text-xs italic">No description to preview...</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

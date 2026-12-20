import { previewAccept } from '../../../lib/files/upload';
import { LabeledInput, LabeledTextarea } from '../../../components/forms/FormFields';
import { MarkdownPreview } from '../../../components/markdown/MarkdownPreview';
import { MaterialIcon } from '../../../components/icons/MaterialIcon';
import { StatusPanel } from '../../../components/feedback/StatusPanel';
import { signIn, signOut } from '../../../lib/auth/auth';
import type { SubmissionModel } from '../hooks/useSubmission';
interface SubmissionProps {
  submission: SubmissionModel;
}
const previewClassName =
  'w-full bg-white/[0.02] border border-white/5 p-4 rounded-xl text-gray-400 ' +
  'h-64 overflow-y-auto markdown-body text-sm';
function SubmissionHeader({ submission }: SubmissionProps) {
  const { loggedIn } = submission;
  return (
    <div className="p-8 border-b border-white/5 flex justify-between items-center bg-white/[0.02]">
      <div>
        <h2 className="text-2xl font-bold text-white tracking-tight">机器存档投递</h2>
        <p className="text-[#40B5AD] text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Submission Portal</p>
      </div>
      <div className="flex items-center gap-4">
        {loggedIn ? (
          <button
            type="button"
            onClick={() => void signOut('/upload')}
            className="text-xs text-red-500/60 hover:text-red-500 underline uppercase tracking-widest"
          >
            注销登录
          </button>
        ) : null}
        <a
          href="/archive"
          className={
            'text-gray-500 hover:text-white transition text-sm border ' + 'border-white/10 px-4 py-2 rounded-full'
          }
        >
          返回首页
        </a>
      </div>
    </div>
  );
}
function SubmissionLogin() {
  return (
    <div className="py-20 text-center space-y-8">
      <div
        className={
          'w-20 h-20 bg-[#40B5AD]/10 rounded-3xl flex items-center justify-center ' +
          'mx-auto mb-4 border border-[#40B5AD]/20 rotate-3'
        }
      >
        <MaterialIcon name="key" />
      </div>
      <div className="max-w-xs mx-auto space-y-3">
        <h3 className="text-2xl font-bold text-white">身份验证</h3>
        <p className="text-gray-500 text-sm leading-relaxed">
          为了维护社区秩序，我们需要关联您的 GitHub 账号以确认作者身份。
        </p>
      </div>
      <button
        type="button"
        onClick={() => void signIn('github', '/upload')}
        className={
          'inline-flex items-center gap-3 bg-white text-black px-10 py-4 rounded-2xl ' +
          'font-bold hover:scale-105 active:scale-95 transition shadow-xl ' +
          'shadow-white/5'
        }
      >
        使用 GitHub 账号登录
      </button>
      <p className="text-[10px] text-gray-600 uppercase tracking-widest font-bold">
        Secure Authorization via GitHub OAuth
      </p>
    </div>
  );
}
function SubmissionTags({ submission }: SubmissionProps) {
  const { processedConfig, selectedTags, toggleTag, handleUpload, isReady } = submission;
  return (
    <div className="space-y-6 pt-4 border-t border-white/5">
      <p className="text-[13px] text-gray-500 font-bold uppercase tracking-[0.2em]">分类标签</p>

      <div className="space-y-3">
        <div className="bg-white/[0.03] p-6 rounded-[2rem]">
          {processedConfig.map((item) => (
            <div key={item.mainCat} className="border-l-2 border-[#40B5AD]/20 pl-4 pt-5 mb-8 last:mb-0">
              <h3 className="text-sm font-medium text-[#40B5AD] mb-6 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#40B5AD]" />
                {item.mainCat}
              </h3>

              {item.flattened.length > 0 ? (
                <div className="flex flex-wrap gap-2 mb-6">
                  {item.flattened.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] transition border ${
                        selectedTags.has(tag)
                          ? 'bg-[#40B5AD] text-black border-[#40B5AD]'
                          : 'bg-white/5 text-white/40 border-white/10 hover:border-white/30'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              ) : null}

              {item.nested.map((sub) => (
                <div key={sub.subCat} className="mb-8 last:mb-0">
                  <div className="flex mb-4">
                    <button
                      type="button"
                      onClick={() => toggleTag(sub.subCat)}
                      className={`px-0 py-0.5 border-b-2 text-[12px] transition tracking-wider ${
                        selectedTags.has(sub.subCat)
                          ? 'text-[#40B5AD] border-[#40B5AD]'
                          : 'text-white/40 border-white/10 hover:text-white/60'
                      }`}
                    >
                      {sub.subCat}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {sub.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag, sub.subCat)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] transition border ${
                          selectedTags.has(tag)
                            ? 'bg-[#40B5AD] text-black border-[#40B5AD]'
                            : 'bg-white/5 text-white/40 border-white/10 hover:border-white/30'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <p className="text-sm text-gray-400">上传文件临时保留 7 天，审核 Issue 中的下载链接到期后失效。</p>
      <button
        type="button"
        onClick={() => void handleUpload()}
        disabled={!isReady}
        className={
          'w-full bg-[#40B5AD] text-black py-5 rounded-2xl font-bold text-lg ' +
          'shadow-xl shadow-[#40B5AD]/20 hover:brightness-110 active:scale-[0.98] ' +
          'transition disabled:opacity-20 disabled:grayscale'
        }
      >
        确认并提交投稿
      </button>
    </div>
  );
}
function SubmissionForm({ submission }: SubmissionProps) {
  const {
    name,
    setName,
    author,
    setAuthor,
    contact,
    setContact,
    desc,
    setDesc,
    previewFile,
    litematicFile,
    handlePreviewFile,
    handleArchiveFile,
  } = submission;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <label
          className={
            'group border-2 border-dashed border-white/10 p-8 rounded-3xl flex flex-col ' +
            'items-center cursor-pointer hover:border-[#40B5AD]/40 hover:bg-[#40B5AD]/5 ' +
            'transition text-center peer-focus-visible:outline ' +
            'peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD]'
          }
        >
          <MaterialIcon name="image" className="transition-transform group-hover:scale-110" />
          <div className="mt-3">
            <p
              className={
                'text-sm font-bold truncate max-w-[200px] ' + (previewFile ? 'text-[#40B5AD]' : 'text-gray-400')
              }
            >
              {previewFile ? previewFile.name : '选择预览图'}
            </p>
          </div>
          <input type="file" onChange={handlePreviewFile} className="sr-only peer" accept={previewAccept} />
        </label>
        <label
          className={
            'group border-2 border-dashed border-white/10 p-8 rounded-3xl flex flex-col ' +
            'items-center cursor-pointer hover:border-[#40B5AD]/40 hover:bg-[#40B5AD]/5 ' +
            'transition text-center peer-focus-visible:outline ' +
            'peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD]'
          }
        >
          <MaterialIcon name="inventory" className="transition-transform group-hover:scale-110" />
          <div className="mt-3">
            <p
              className={
                'text-sm font-bold truncate max-w-[200px] ' + (litematicFile ? 'text-[#40B5AD]' : 'text-gray-400')
              }
            >
              {litematicFile ? litematicFile.name : '选择存档文件'}
            </p>
          </div>
          <input type="file" onChange={handleArchiveFile} className="sr-only peer" accept=".litematic,.zip" />
        </label>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <LabeledInput
            id="submission-name"
            label="作品名称"
            fieldClassName=""
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="作品名称"
            className={
              'bg-black/40 border border-white/10 p-4 rounded-xl text-white ' +
              'focus:border-[#40B5AD] outline-none transition'
            }
          />
          <LabeledInput
            id="submission-author"
            label="作者"
            fieldClassName=""
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="你的名称"
            className={
              'bg-black/40 border border-white/10 p-4 rounded-xl text-white ' +
              'focus:border-[#40B5AD] outline-none transition'
            }
          />
        </div>
        <LabeledInput
          id="submission-contact"
          label="联系方式"
          fieldClassName=""
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="联系方式"
          className={
            'w-full bg-black/40 border border-white/10 p-4 rounded-xl text-white ' +
            'focus:border-[#40B5AD] outline-none transition'
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col space-y-2">
            <LabeledTextarea
              id="submission-description"
              label="编辑简介 (Markdown)"
              fieldClassName=""
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className={
                'w-full bg-black/40 border border-white/10 p-4 rounded-xl text-white h-64 ' +
                'focus:border-[#40B5AD] outline-none resize-none font-mono text-sm'
              }
            />
          </div>
          <div className="flex flex-col space-y-2">
            <span className="text-[10px] text-[#40B5AD] font-bold uppercase px-1">实时渲染预览</span>
            <div className={previewClassName}>
              <MarkdownPreview markdown={desc} />
            </div>
          </div>
        </div>
      </div>

      <SubmissionTags submission={submission} />
    </div>
  );
}
function SubmissionProgress() {
  return (
    <div className="py-24 text-center space-y-6">
      <div className="text-5xl animate-bounce">
        <MaterialIcon name="rocketLaunch" />
      </div>
      <h3 className="text-2xl font-bold text-white tracking-widest">上传中</h3>
      <p className="text-gray-500">正在上传至服务器</p>
    </div>
  );
}
function SubmissionSuccess({ submission }: SubmissionProps) {
  const { githubIssueUrl, setStep } = submission;
  return (
    <div className="py-12 text-center space-y-8">
      <div className="text-6xl">
        <MaterialIcon name="celebration" />
      </div>
      <h3 className="text-2xl font-bold text-white">投递成功！</h3>
      <div className="max-w-sm mx-auto p-6 bg-white/5 rounded-2xl border border-white/10">
        <p className="text-sm text-gray-400 leading-relaxed">
          作品已登记。上传文件临时保留 7 天，请及时关注审核 Issue 中的处理进度。
        </p>
      </div>
      {githubIssueUrl ? (
        <a
          href={githubIssueUrl}
          target="_blank"
          rel="noreferrer"
          className={
            'inline-block bg-[#40B5AD] text-black px-8 py-4 rounded-2xl font-bold ' +
            'shadow-lg hover:scale-105 transition'
          }
        >
          查看审核 Issue
        </a>
      ) : null}
      <br />
      <button
        type="button"
        onClick={() => setStep(1)}
        className="text-gray-500 text-xs hover:text-white transition underline"
      >
        投递下一个项目
      </button>
    </div>
  );
}
/** Render the authenticated form and its upload states. */
export function SubmissionView({ submission }: SubmissionProps) {
  const { status, loggedIn, step } = submission;
  return (
    <div className="bg-[#121212] text-white antialiased font-sans">
      <div className="min-h-screen bg-[#121212] py-12 px-4 flex justify-center items-start font-sans text-gray-200">
        <div
          className={
            'bg-[#1a1a1a] w-full max-w-4xl rounded-[2rem] border border-white/10 ' +
            'shadow-2xl flex flex-col overflow-hidden'
          }
        >
          <SubmissionHeader submission={submission} />
          <div className="p-8">
            {status === 'loading' ? <StatusPanel variant="loading" title="正在连接存档系统..." /> : null}
            {!loggedIn && status !== 'loading' && step === 1 ? <SubmissionLogin /> : null}
            {loggedIn && step === 1 ? <SubmissionForm submission={submission} /> : null}
            {step === 2 ? <SubmissionProgress /> : null}
            {step === 3 ? <SubmissionSuccess submission={submission} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

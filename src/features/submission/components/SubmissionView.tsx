import { StatusPanel } from "../../../components/feedback/StatusPanel";
import { LabeledInput, LabeledTextarea } from "../../../components/forms/FormFields";
import { MaterialIcon } from "../../../components/icons/MaterialIcon";
import { MarkdownPreview } from "../../../components/markdown/MarkdownPreview";
import { signIn, signOut } from "../../../lib/auth/auth";
import { previewAccept } from "../../../lib/files/upload";
import type { SubmissionModel } from "../hooks/useSubmission";
interface SubmissionProps {
  submission: SubmissionModel;
}
const previewClassName =
  "w-full bg-white/[0.02] border border-white/5 p-4 rounded-xl text-gray-400 " +
  "h-64 overflow-y-auto markdown-body text-sm";
function SubmissionHeader({ submission }: SubmissionProps) {
  const { loggedIn } = submission;
  return (
    <div className="flex items-center justify-between border-b border-white/5 bg-white/[0.02] p-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">机器存档投递</h2>
        <p className="mt-1 text-[10px] font-bold tracking-[0.2em] text-[#40B5AD] uppercase">
          Submission Portal
        </p>
      </div>
      <div className="flex items-center gap-4">
        {loggedIn ? (
          <button
            type="button"
            onClick={() => void signOut("/upload")}
            className="text-xs tracking-widest text-red-500/60 uppercase underline hover:text-red-500"
          >
            注销登录
          </button>
        ) : null}
        <a
          href="/archive"
          className={
            "border text-sm text-gray-500 transition hover:text-white " +
            "rounded-full border-white/10 px-4 py-2"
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
    <div className="space-y-8 py-20 text-center">
      <div
        className={
          "flex h-20 w-20 items-center justify-center rounded-3xl bg-[#40B5AD]/10 " +
          "mx-auto mb-4 rotate-3 border border-[#40B5AD]/20"
        }
      >
        <MaterialIcon name="key" />
      </div>
      <div className="mx-auto max-w-xs space-y-3">
        <h3 className="text-2xl font-bold text-white">身份验证</h3>
        <p className="text-sm leading-relaxed text-gray-500">
          为了维护社区秩序，我们需要关联您的 GitHub 账号以确认作者身份。
        </p>
      </div>
      <button
        type="button"
        onClick={() => void signIn("github", "/upload")}
        className={
          "inline-flex items-center gap-3 rounded-2xl bg-white px-10 py-4 text-black " +
          "font-bold shadow-xl transition hover:scale-105 active:scale-95 " +
          "shadow-white/5"
        }
      >
        使用 GitHub 账号登录
      </button>
      <p className="text-[10px] font-bold tracking-widest text-gray-600 uppercase">
        Secure Authorization via GitHub OAuth
      </p>
    </div>
  );
}
function SubmissionTags({ submission }: SubmissionProps) {
  const { processedConfig, selectedTags, toggleTag, handleUpload, isReady } = submission;
  return (
    <div className="space-y-6 border-t border-white/5 pt-4">
      <p className="text-[13px] font-bold tracking-[0.2em] text-gray-500 uppercase">分类标签</p>

      <div className="space-y-3">
        <div className="rounded-[2rem] bg-white/[0.03] p-6">
          {processedConfig.map((item) => (
            <div
              key={item.mainCat}
              className="mb-8 border-l-2 border-[#40B5AD]/20 pt-5 pl-4 last:mb-0"
            >
              <h3 className="mb-6 flex items-center gap-2 text-sm font-medium text-[#40B5AD]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#40B5AD]" />
                {item.mainCat}
              </h3>

              {item.flattened.length > 0 ? (
                <div className="mb-6 flex flex-wrap gap-2">
                  {item.flattened.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`rounded-lg border px-3 py-1.5 text-[11px] transition ${
                        selectedTags.has(tag)
                          ? "border-[#40B5AD] bg-[#40B5AD] text-black"
                          : "border-white/10 bg-white/5 text-white/40 hover:border-white/30"
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              ) : null}

              {item.nested.map((sub) => (
                <div key={sub.subCat} className="mb-8 last:mb-0">
                  <div className="mb-4 flex">
                    <button
                      type="button"
                      onClick={() => toggleTag(sub.subCat)}
                      className={`border-b-2 px-0 py-0.5 text-[12px] tracking-wider transition ${
                        selectedTags.has(sub.subCat)
                          ? "border-[#40B5AD] text-[#40B5AD]"
                          : "border-white/10 text-white/40 hover:text-white/60"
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
                        className={`rounded-lg border px-3 py-1.5 text-[11px] transition ${
                          selectedTags.has(tag)
                            ? "border-[#40B5AD] bg-[#40B5AD] text-black"
                            : "border-white/10 bg-white/5 text-white/40 hover:border-white/30"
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

      <button
        type="button"
        onClick={() => void handleUpload()}
        disabled={!isReady}
        className={
          "w-full rounded-2xl bg-[#40B5AD] py-5 text-lg font-bold text-black " +
          "shadow-xl shadow-[#40B5AD]/20 hover:brightness-110 active:scale-[0.98] " +
          "transition disabled:opacity-20 disabled:grayscale"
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
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <label
          className={
            "group flex flex-col rounded-3xl border-2 border-dashed border-white/10 p-8 " +
            "cursor-pointer items-center hover:border-[#40B5AD]/40 hover:bg-[#40B5AD]/5 " +
            "text-center transition peer-focus-visible:outline " +
            "peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD]"
          }
        >
          <MaterialIcon name="image" className="transition-transform group-hover:scale-110" />
          <div className="mt-3">
            <p
              className={
                "max-w-[200px] truncate text-sm font-bold " +
                (previewFile ? "text-[#40B5AD]" : "text-gray-400")
              }
            >
              {previewFile ? previewFile.name : "选择预览图"}
            </p>
          </div>
          <input
            type="file"
            onChange={handlePreviewFile}
            className="peer sr-only"
            accept={previewAccept}
          />
        </label>
        <label
          className={
            "group flex flex-col rounded-3xl border-2 border-dashed border-white/10 p-8 " +
            "cursor-pointer items-center hover:border-[#40B5AD]/40 hover:bg-[#40B5AD]/5 " +
            "text-center transition peer-focus-visible:outline " +
            "peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD]"
          }
        >
          <MaterialIcon name="inventory" className="transition-transform group-hover:scale-110" />
          <div className="mt-3">
            <p
              className={
                "max-w-[200px] truncate text-sm font-bold " +
                (litematicFile ? "text-[#40B5AD]" : "text-gray-400")
              }
            >
              {litematicFile ? litematicFile.name : "选择存档文件"}
            </p>
          </div>
          <input
            type="file"
            onChange={handleArchiveFile}
            className="peer sr-only"
            accept=".litematic,.zip"
          />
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
              "rounded-xl border border-white/10 bg-black/40 p-4 text-white " +
              "transition outline-none focus:border-[#40B5AD]"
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
              "rounded-xl border border-white/10 bg-black/40 p-4 text-white " +
              "transition outline-none focus:border-[#40B5AD]"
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
            "w-full rounded-xl border border-white/10 bg-black/40 p-4 text-white " +
            "transition outline-none focus:border-[#40B5AD]"
          }
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col space-y-2">
            <LabeledTextarea
              id="submission-description"
              label="编辑简介 (Markdown)"
              fieldClassName=""
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className={
                "h-64 w-full rounded-xl border border-white/10 bg-black/40 p-4 text-white " +
                "resize-none font-mono text-sm outline-none focus:border-[#40B5AD]"
              }
            />
          </div>
          <div className="flex flex-col space-y-2">
            <span className="px-1 text-[10px] font-bold text-[#40B5AD] uppercase">
              实时渲染预览
            </span>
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
    <div className="space-y-6 py-24 text-center">
      <div className="animate-bounce text-5xl">
        <MaterialIcon name="rocketLaunch" />
      </div>
      <h3 className="text-2xl font-bold tracking-widest text-white">上传中</h3>
      <p className="text-gray-500">正在上传至服务器</p>
    </div>
  );
}
function SubmissionSuccess({ submission }: SubmissionProps) {
  const { githubIssueUrl, setStep } = submission;
  return (
    <div className="space-y-8 py-12 text-center">
      <div className="text-6xl">
        <MaterialIcon name="celebration" />
      </div>
      <h3 className="text-2xl font-bold text-white">投递成功！</h3>
      <div className="mx-auto max-w-sm rounded-2xl border border-white/10 bg-white/5 p-6">
        <p className="text-sm leading-relaxed text-gray-400">
          作品已登记。我们将在1-2周内尽量完成审核！如果超过我们深感抱歉！。
        </p>
      </div>
      {githubIssueUrl ? (
        <a
          href={githubIssueUrl}
          target="_blank"
          rel="noreferrer"
          className={
            "inline-block rounded-2xl bg-[#40B5AD] px-8 py-4 font-bold text-black " +
            "shadow-lg transition hover:scale-105"
          }
        >
          查看审核 Issue
        </a>
      ) : null}
      <br />
      <button
        type="button"
        onClick={() => setStep(1)}
        className="text-xs text-gray-500 underline transition hover:text-white"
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
    <div className="bg-[#121212] font-sans text-white antialiased">
      <div className="flex min-h-screen items-start justify-center bg-[#121212] px-4 py-12 font-sans text-gray-200">
        <div
          className={
            "w-full max-w-4xl rounded-[2rem] border border-white/10 bg-[#1a1a1a] " +
            "flex flex-col overflow-hidden shadow-2xl"
          }
        >
          <SubmissionHeader submission={submission} />
          <div className="p-8">
            {status === "loading" ? (
              <StatusPanel variant="loading" title="正在连接存档系统..." />
            ) : null}
            {!loggedIn && status !== "loading" && step === 1 ? <SubmissionLogin /> : null}
            {loggedIn && step === 1 ? <SubmissionForm submission={submission} /> : null}
            {step === 2 ? <SubmissionProgress /> : null}
            {step === 3 ? <SubmissionSuccess submission={submission} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

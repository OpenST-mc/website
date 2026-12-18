import { useEffect, useMemo, useState, type ChangeEvent } from "react";

import { MaterialIcon } from "../../components/MaterialIcon";
import { StatusPanel } from "../../components/StatusPanel";
import { useSession } from "../../hooks/useSession";
import { submitIssue } from "../../lib/api";
import { signIn, signOut } from "../../lib/auth";
import { TAG_CONFIG } from "../../lib/config";
import { httpFetch, readJsonSafe } from "../../lib/http";
import { notify } from "../../lib/notify";
import { previewFileName } from "../../lib/packer";
import { parseWorkerUpload, parseUploadToken, sanitizeGithubUrl } from "../../lib/schema";
import {
  IMAGE_EXTENSIONS,
  SUBMISSION_ARCHIVE_EXTENSIONS,
  validateUploadFile,
  validateUploadSize,
} from "../../lib/upload";

import "../../../css/ArchiveInput.css";
import "./upload.css";

const WORKER_URL = "https://api.openstmc.com";
const previewClassName =
  "w-full bg-white/[0.02] border border-white/5 p-4 rounded-xl text-gray-400 h-64 overflow-y-auto markdown-body text-sm";

// 输入框默认文案：emoji 规则的唯一例外。
const DEFAULT_DESC = `### 🚀 机器概览（示例）\n- **核心功能**: \n- **适用版本**: Java 1.20.x\n\n### 📖 使用说明\n1. 在非原版特性端使用时，请先测试机器能否正常工作后再进行实装\n2. 说明2\n\n> 提示：本机器支持横向堆叠。`;

interface ProcessedCategory {
  mainCat: string;
  nested: Array<{ subCat: string; tags: string[] }>;
  flattened: string[];
}

export default function Page() {
  const { user, status } = useSession();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const [contact, setContact] = useState("");
  const [desc, setDesc] = useState(DEFAULT_DESC);
  const [tags, setTags] = useState<string[]>([]);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [litematicFile, setLitematicFile] = useState<File | null>(null);
  const [githubIssueUrl, setGithubIssueUrl] = useState("");
  const [renderMarkdown, setRenderMarkdown] = useState<((text: string) => string) | null>(null);
  const loggedIn = status === "authenticated" && Boolean(user);

  useEffect(() => {
    if (!loggedIn) return;
    let active = true;
    Promise.all([import("marked"), import("dompurify")])
      .then(([{ marked }, { default: DOMPurify }]) => {
        if (active)
          setRenderMarkdown(() => (text: string) => DOMPurify.sanitize(String(marked.parse(text))));
      })
      .catch(() => {
        if (active) notify("error", "无法加载 Markdown 预览，请刷新页面后重试");
      });
    return () => {
      active = false;
    };
  }, [loggedIn]);

  const previewHtml = useMemo(() => {
    if (!renderMarkdown || !desc) return null;
    try {
      return renderMarkdown(desc);
    } catch {
      return null;
    }
  }, [desc, renderMarkdown]);

  const processedConfig = useMemo<ProcessedCategory[]>(() => {
    return Object.entries(TAG_CONFIG).map(([mainCat, subConfig]) => {
      if (Array.isArray(subConfig)) return { mainCat, nested: [], flattened: subConfig };
      const nested: ProcessedCategory["nested"] = [];
      const flattened: string[] = [];
      Object.entries(subConfig).forEach(([subCat, catTags]) => {
        if (catTags && catTags.length > 0) nested.push({ subCat, tags: catTags });
        else flattened.push(subCat);
      });
      return { mainCat, nested, flattened };
    });
  }, []);

  const isReady = Boolean(name && previewFile && litematicFile);

  const handlePreviewFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      const invalid = validateUploadFile(file, { extensions: IMAGE_EXTENSIONS, label: "预览图" });
      if (invalid) {
        notify("error", invalid);
        e.target.value = "";
        setPreviewFile(null);
        return;
      }
    }
    setPreviewFile(file);
  };

  const handleArchiveFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      const invalid = validateUploadFile(file, {
        extensions: SUBMISSION_ARCHIVE_EXTENSIONS,
        label: "存档文件",
      });
      if (invalid) {
        notify("error", invalid);
        e.target.value = "";
        setLitematicFile(null);
        return;
      }
    }
    setLitematicFile(file);
  };

  const toggleTag = (tag: string, parentKey: string | null = null) => {
    setTags((prev) => {
      if (prev.includes(tag)) {
        const next = prev.filter((t) => t !== tag);
        for (const mainConfig of Object.values(TAG_CONFIG)) {
          if (mainConfig && !Array.isArray(mainConfig) && Array.isArray(mainConfig[tag])) {
            return next.filter((t) => !mainConfig[tag]?.includes(t));
          }
        }
        return next;
      }
      const next = [...prev, tag];
      if (parentKey && !next.includes(parentKey)) next.push(parentKey);
      return next;
    });
  };

  const handleUpload = async () => {
    if (!user || step === 2 || !previewFile || !litematicFile) return;
    setStep(2);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const safeFolderName = name.replace(/[#\\/:*?"<>|]/g, "_");
      const folder = zip.folder(safeFolderName);
      if (!folder) throw new Error("zip folder failed");
      const previewName = previewFileName(previewFile.name);
      const now = new Date();
      const originalFileName = litematicFile.name;
      const infoJson = {
        name,
        author: author || "匿名",
        tags,
        description: desc,
        folder: safeFolderName,
        preview: previewName,
        filename: originalFileName,
        submitDate: now.toISOString(),
      };

      folder.file("info.json", JSON.stringify(infoJson, null, 4));
      folder.file(previewName, previewFile);
      folder.file(originalFileName, litematicFile);

      const zipBlob = await zip.generateAsync({ type: "blob" });

      const fd = new FormData();
      fd.append("name", name);
      fd.append("zip", zipBlob, `submission_${safeFolderName}.zip`);
      fd.append("preview", previewFile);

      // 只序列化一次，按实际发送的 multipart 字节数校验，包括边界和表单字段。
      const multipart = new Response(fd);
      const body = await multipart.blob();
      const sizeError = validateUploadSize(body.size, "投稿总大小");
      if (sizeError) {
        notify("error", sizeError);
        setStep(1);
        return;
      }

      // 先经同源 /api/upload-token 校验登录态并获取短时上传令牌（Worker 强制校验）
      const tokenRes = await httpFetch("/api/upload-token", {
        method: "POST",
        credentials: "include",
        timeoutMs: 20_000,
      });
      if (tokenRes.status === 401) throw new Error("登录已失效，请重新登录后再提交");
      if (!tokenRes.ok) throw new Error(`上传授权失败（HTTP ${tokenRes.status}）`);
      const uploadToken = parseUploadToken(await readJsonSafe(tokenRes));
      if (!uploadToken) throw new Error("上传授权响应异常，请刷新后重试");

      const headers = multipart.headers;
      headers.set("x-openst-upload-token", uploadToken.token);
      headers.set("x-openst-upload-user", uploadToken.login);
      const workerRes = await httpFetch(`${WORKER_URL}/api/archive-upload`, {
        method: "POST",
        body,
        headers,
        timeoutMs: 120_000,
      });
      if (!workerRes.ok) throw new Error(`Worker 文件中继失败（HTTP ${workerRes.status}）`);
      const relay = parseWorkerUpload(await readJsonSafe(workerRes));
      if (!relay) throw new Error("文件中继响应异常");
      const domesticDownloadUrl =
        relay.downloadUrl ?? (relay.filePath ? `${WORKER_URL}/dl/${relay.filePath}` : "");
      if (!domesticDownloadUrl && !relay.success) throw new Error("文件中继响应异常");
      const reviewInstructions = domesticDownloadUrl
        ? `**存档审核直连下载 (国内加速)**: [点击下载投稿全量包](${domesticDownloadUrl})`
        : "**存档审核**: 请在 Telegram 审核群下载投稿全量包。";

      const issueBody = `## 机器投递: ${name}

> [!IMPORTANT]
> ${reviewInstructions}

### 自动生成配置 (info.json)
\`\`\`json
${JSON.stringify(infoJson, null, 4)}
\`\`\`

---
**投稿详情**
- **作者**: ${author}
- **联系方式**: ${contact || "未提供"}
- **简介**: 
${desc}

_Generated by OpenST Portal 4.0_`;

      const issueRes = await submitIssue({
        title: `[档案馆] ${name} @${author}`,
        labels: ["档案馆"],
        body: issueBody,
      });
      if (!issueRes.ok) throw new Error(`GitHub 提交失败（HTTP ${issueRes.status}）`);
      const ghData = (issueRes.json ?? {}) as { html_url?: unknown };
      setGithubIssueUrl(sanitizeGithubUrl(ghData.html_url));
      setStep(3);
    } catch (e) {
      console.error(e);
      notify("error", "投递失败: " + (e as Error).message);
      setStep(1);
    }
  };

  return (
    <div className="bg-[#121212] font-sans text-white antialiased">
      <div className="flex min-h-screen items-start justify-center bg-[#121212] px-4 py-12 font-sans text-gray-200">
        <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-[#1a1a1a] shadow-2xl">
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
                className="rounded-full border border-white/10 px-4 py-2 text-sm text-gray-500 transition-all hover:text-white"
              >
                返回首页
              </a>
            </div>
          </div>

          <div className="p-8">
            {status === "loading" ? (
              <StatusPanel variant="loading" title="正在连接存档系统..." />
            ) : null}

            {!loggedIn && status !== "loading" && step === 1 ? (
              <div className="space-y-8 py-20 text-center">
                <div className="mx-auto mb-4 flex h-20 w-20 rotate-3 items-center justify-center rounded-3xl border border-[#40B5AD]/20 bg-[#40B5AD]/10">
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
                  className="inline-flex items-center gap-3 rounded-2xl bg-white px-10 py-4 font-bold text-black shadow-xl shadow-white/5 transition-all hover:scale-105 active:scale-95"
                >
                  使用 GitHub 账号登录
                </button>
                <p className="text-[10px] font-bold tracking-widest text-gray-600 uppercase">
                  Secure Authorization via GitHub OAuth
                </p>
              </div>
            ) : null}

            {loggedIn && step === 1 ? (
              <div className="space-y-8">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <label className="group flex cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed border-white/10 p-8 text-center transition-all peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD] hover:border-[#40B5AD]/40 hover:bg-[#40B5AD]/5">
                    <MaterialIcon
                      name="image"
                      className="transition-transform group-hover:scale-110"
                    />
                    <div className="mt-3">
                      <p
                        className={`max-w-[200px] truncate text-sm font-bold ${previewFile ? "text-[#40B5AD]" : "text-gray-400"}`}
                      >
                        {previewFile ? previewFile.name : "选择预览图"}
                      </p>
                    </div>
                    <input
                      type="file"
                      onChange={handlePreviewFile}
                      className="peer sr-only"
                      accept="image/*"
                    />
                  </label>
                  <label className="group flex cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed border-white/10 p-8 text-center transition-all peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD] hover:border-[#40B5AD]/40 hover:bg-[#40B5AD]/5">
                    <MaterialIcon
                      name="inventory"
                      className="transition-transform group-hover:scale-110"
                    />
                    <div className="mt-3">
                      <p
                        className={`max-w-[200px] truncate text-sm font-bold ${litematicFile ? "text-[#40B5AD]" : "text-gray-400"}`}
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
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="作品名称"
                      className="rounded-xl border border-white/10 bg-black/40 p-4 text-white transition-all outline-none focus:border-[#40B5AD]"
                    />
                    <input
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="你的名称"
                      className="rounded-xl border border-white/10 bg-black/40 p-4 text-white transition-all outline-none focus:border-[#40B5AD]"
                    />
                  </div>
                  <input
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="联系方式"
                    className="w-full rounded-xl border border-white/10 bg-black/40 p-4 text-white transition-all outline-none focus:border-[#40B5AD]"
                  />

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="flex flex-col space-y-2">
                      <span className="px-1 text-[10px] font-bold text-gray-500 uppercase">
                        编辑简介 (Markdown)
                      </span>
                      <textarea
                        value={desc}
                        onChange={(e) => setDesc(e.target.value)}
                        className="h-64 w-full resize-none rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-sm text-white outline-none focus:border-[#40B5AD]"
                      />
                    </div>
                    <div className="flex flex-col space-y-2">
                      <span className="px-1 text-[10px] font-bold text-[#40B5AD] uppercase">
                        实时渲染预览
                      </span>
                      {previewHtml === null ? (
                        <div className={previewClassName}>
                          {desc || <span className="text-gray-600 italic">在此输入简介...</span>}
                        </div>
                      ) : (
                        <div
                          className={previewClassName}
                          dangerouslySetInnerHTML={{ __html: previewHtml }}
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-6 border-t border-white/5 pt-4">
                  <p className="text-[13px] font-bold tracking-[0.2em] text-gray-500 uppercase">
                    分类标签
                  </p>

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
                                  className={`rounded-lg border px-3 py-1.5 text-[11px] transition-all ${
                                    tags.includes(tag)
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
                                  className={`border-b-2 px-0 py-0.5 text-[12px] tracking-wider transition-all ${
                                    tags.includes(sub.subCat)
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
                                    className={`rounded-lg border px-3 py-1.5 text-[11px] transition-all ${
                                      tags.includes(tag)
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
                    className="w-full rounded-2xl bg-[#40B5AD] py-5 text-lg font-bold text-black shadow-xl shadow-[#40B5AD]/20 transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-20 disabled:grayscale"
                  >
                    确认并提交投稿
                  </button>
                </div>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-6 py-24 text-center">
                <div className="animate-bounce text-5xl">
                  <MaterialIcon name="rocketLaunch" />
                </div>
                <h3 className="text-2xl font-bold tracking-widest text-white">上传中</h3>
                <p className="text-gray-500">正在上传至服务器</p>
              </div>
            ) : null}

            {step === 3 ? (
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
                    className="inline-block rounded-2xl bg-[#40B5AD] px-8 py-4 font-bold text-black shadow-lg transition-all hover:scale-105"
                  >
                    查看审核 Issue
                  </a>
                ) : null}
                <br />
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs text-gray-500 underline transition-all hover:text-white"
                >
                  投递下一个项目
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

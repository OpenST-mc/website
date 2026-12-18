import DOMPurify from "dompurify";
import { marked } from "marked";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

import { AuthButton } from "../../../components/AuthButton";
import { MaterialIcon } from "../../../components/MaterialIcon";
import { StatusPanel } from "../../../components/StatusPanel";
import { useSession } from "../../../hooks/useSession";
import { deleteArchive, editState, updateInfo, uploadAdminFile } from "../../../lib/api";
import {
  MAX_PREVIEW_BYTES,
  PREVIEW_EXTENSIONS,
  archivePreviewUrl,
  toInfoPatch,
} from "../../../lib/archive-info";
import { TAG_CONFIG } from "../../../lib/config";
import { notify } from "../../../lib/notify";
import { sanitizeQueryParam } from "../../../lib/schema";
import { ARCHIVE_EXTENSIONS, validateUploadFile } from "../../../lib/upload";

import "../../../../css/AdminInput.css";
import "./admin_edit.css";

interface EditForm {
  id: string;
  sub_id: string;
  name: string;
  author: string;
  tags: string[];
  description: string;
  preview: string;
  filename: string;
}

const EMPTY_FORM: EditForm = {
  id: "",
  sub_id: "",
  name: "",
  author: "",
  tags: [],
  description: "",
  preview: "",
  filename: "",
};

export default function Page() {
  const { isAdmin, status } = useSession();
  const [form, setForm] = useState<EditForm>(EMPTY_FORM);
  const initial = useRef<EditForm>(EMPTY_FORM);
  const revision = useRef("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPreview, setIsUploadingPreview] = useState(false);
  const [isUploadingLitematic, setIsUploadingLitematic] = useState(false);
  const [previewOverride, setPreviewOverride] = useState("");
  const previewInputRef = useRef<HTMLInputElement>(null);
  const previewObjectUrlRef = useRef("");

  useEffect(() => {
    if (!isAdmin) return;
    const query = new URLSearchParams(window.location.search);
    const folder = sanitizeQueryParam(query.get("id")) || sanitizeQueryParam(query.get("folder"));
    if (!folder) {
      notify("error", "缺少或非法的 folder 参数");
      return;
    }
    const controller = new AbortController();
    editState(folder, controller.signal)
      .then((state) => {
        if (controller.signal.aborted) return;
        if (state.status === 409) {
          notify("error", "文件夹名称不唯一，请从稿件详情重新打开编辑器。");
          return;
        }
        if (!state.ok) throw new Error(`HTTP ${state.status}`);
        const {
          id,
          folder,
          revision: liveRevision,
          ...fields
        } = state.json as Omit<EditForm, "sub_id"> & {
          folder: string;
          revision: string;
        };
        initial.current = { ...fields, id: folder, sub_id: id };
        revision.current = liveRevision;
        setForm(initial.current);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("[admin_edit] database load failed", error);
        notify("error", "稿件数据加载失败，请刷新重试");
      });
    return () => controller.abort();
  }, [isAdmin]);

  const previewHtml = useMemo(() => {
    try {
      return DOMPurify.sanitize(
        marked.parse(form.description || "_等待输入内容..._", {
          async: false,
          breaks: true,
          gfm: true,
        }),
      );
    } catch {
      return "";
    }
  }, [form.description]);

  const currentPreviewUrl = useMemo(
    () => previewOverride || archivePreviewUrl(form.preview),
    [form.preview, previewOverride],
  );

  useEffect(
    () => () => {
      if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current);
    },
    [],
  );

  const toggleTag = (tag: string) =>
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag) ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag],
    }));

  const handlePreviewChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const input = e.currentTarget;
      const file = input.files?.[0];
      if (!file || !form.sub_id) return;
      const invalid = validateUploadFile(file, {
        extensions: PREVIEW_EXTENSIONS,
        label: "预览图",
        maxBytes: MAX_PREVIEW_BYTES,
      });
      if (invalid) {
        notify("error", invalid);
        input.value = "";
        return;
      }
      const folder = form.sub_id;
      setIsUploadingPreview(true);
      try {
        const res = await uploadAdminFile("update-preview", file, folder, revision.current);
        if (res.status === 409) {
          notify("error", "稿件已变更，请刷新页面后重新编辑。");
          return;
        }
        if (res.ok) {
          revision.current = (res.json as { revision: string }).revision;
          // archive CI 会重新生成 preview.webp；本地先展示刚选中的源图，避免等待 CDN。
          if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current);
          previewObjectUrlRef.current = URL.createObjectURL(file);
          setPreviewOverride(previewObjectUrlRef.current);
          notify("success", "预览图上传成功，索引将由 archive CI 自动重建");
        } else if (res.status === 401) {
          notify("error", "认证失效，请重新登录");
        } else {
          notify("error", `预览图上传失败（HTTP ${res.status}）`);
        }
      } catch (err) {
        console.error(err);
        notify("error", "网络错误，预览图未更新");
      } finally {
        setIsUploadingPreview(false);
        input.value = "";
      }
    },
    [form.sub_id],
  );

  const handleFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const input = e.currentTarget;
      const file = input.files?.[0];
      if (!file || !form.sub_id) return;
      const invalid = validateUploadFile(file, {
        extensions: ARCHIVE_EXTENSIONS,
        label: "资源文件",
      });
      if (invalid) {
        notify("error", invalid);
        input.value = "";
        return;
      }
      if (!confirm(`确定要替换资源文件为: ${file.name}?`)) {
        input.value = "";
        return;
      }

      setIsUploadingLitematic(true);
      try {
        const res = await uploadAdminFile("replace-litematic", file, form.sub_id, revision.current);
        if (res.status === 409) {
          notify("error", "稿件已变更，请刷新页面后重新编辑。");
          return;
        }
        if (res.ok) {
          revision.current = (res.json as { revision: string }).revision;
          setForm((prev) => ({ ...prev, filename: file.name }));
          notify("success", "资源文件已成功替换");
        } else {
          notify("error", `替换失败（HTTP ${res.status}）: ${res.text}`);
        }
      } catch (err) {
        console.error(err);
        notify("error", "网络错误，资源文件未替换");
      } finally {
        setIsUploadingLitematic(false);
        input.value = "";
      }
    },
    [form.sub_id],
  );

  const handleDeleteArchive = useCallback(async () => {
    if (!form.sub_id) return;
    const confirmID = prompt(
      `危险操作：此操作将永久删除该存档！\n请输入该存档 ID [ ${form.id} ] 以确认：`,
    );
    if (confirmID !== form.id) {
      if (confirmID !== null) notify("error", "ID 输入错误");
      return;
    }
    try {
      const res = await deleteArchive(form.sub_id, revision.current);
      if (res.status === 409) {
        notify("error", "稿件已变更，请刷新页面后重新编辑。");
        return;
      }
      if (res.ok) {
        notify("success", "稿件已彻底删除");
        window.location.href = "/archive/";
      } else {
        notify("error", `删除失败（HTTP ${res.status}）`);
      }
    } catch {
      notify("error", "请求错误，删除未执行");
    }
  }, [form.id, form.sub_id]);

  const submitSave = useCallback(async () => {
    if (isSaving) return;
    if (!form.id) {
      notify("error", "稿件尚未加载完成");
      return;
    }
    const patch = toInfoPatch(form, initial.current);
    if (!Object.keys(patch).length) {
      notify("info", "没有修改");
      return;
    }
    if (!form.name.trim()) {
      notify("error", "作品名称不能为空");
      return;
    }
    setIsSaving(true);
    try {
      const res = await updateInfo(form.sub_id, patch, revision.current);
      if (res.status === 409) {
        notify("error", "稿件已变更，请刷新页面后重新编辑。");
        return;
      }
      if (res.status === 401) {
        notify("error", "认证失效，请先登录");
        window.location.href = "/archive/";
      } else if (res.ok) {
        notify("success", "信息已提交，archive CI 重建索引后自动生效");
        window.setTimeout(() => {
          window.location.href = "/archive/";
        }, 1200);
      } else {
        notify("error", `提交失败（HTTP ${res.status}）`);
      }
    } catch {
      notify("error", "网络错误，修改未提交");
    } finally {
      setIsSaving(false);
    }
  }, [isSaving, form]);

  useEffect(() => {
    console.log(
      "%c如果你并非网页开发人员，请勿在控制台内输入任何人传给你的脚本！\n%c在控制台输入脚本可能会让攻击者盗取你的 GitHub 访问令牌（Token），从而控制你的仓库或篡改数据。",
      "color: #333; font-size: 16px; font-weight: bold;",
      "color: red; font-size: 14px;",
    );
    return () => undefined;
  }, []);

  if (status === "loading") {
    return (
      <div className="admin-edit-body p-6 md:p-12">
        <div className="mx-auto max-w-[1400px]">
          <StatusPanel variant="loading" title="检查登录状态..." />
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="admin-edit-body p-6 md:p-12">
        <div className="mx-auto max-w-[1400px] space-y-4 text-center">
          <h1 className="text-2xl font-bold text-white">需要管理员权限</h1>
          <p className="text-sm text-white/40">请使用具备仓库权限的 GitHub 账号登录。</p>
          <AuthButton className="rounded-xl bg-[#40B5AD] px-8 py-2.5 font-extrabold text-black" />
        </div>
      </div>
    );
  }

  return (
    <div className="admin-edit-body p-6 md:p-12">
      <div id="app" className="mx-auto max-w-[1400px]">
        <header className="mb-10 flex items-end justify-between border-b border-white/5 pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-[#40B5AD]">OpenST Editor</h1>
            <p className="mt-2 font-mono text-sm text-white/30">Archive: {form.id}</p>
          </div>
          <div className="flex gap-4">
            <a
              href="/archive"
              className="rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm transition-all hover:bg-white/10"
            >
              放弃返回
            </a>
            <button
              type="button"
              onClick={submitSave}
              disabled={isSaving}
              className="rounded-xl bg-[#40B5AD] px-8 py-2.5 font-extrabold text-black shadow-lg shadow-[#40B5AD]/20 transition-all hover:scale-105 active:scale-95 disabled:opacity-50"
            >
              {isSaving ? "同步中..." : "提交修改"}
            </button>
          </div>
        </header>

        <main className="grid grid-cols-1 items-start gap-10 lg:grid-cols-2">
          <div className="space-y-8">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <label className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase">
                  作品名称
                </label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-lg transition-all outline-none focus:border-[#40B5AD]"
                />
              </div>
              <div className="space-y-2">
                <label className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase">
                  作者
                </label>
                <input
                  value={form.author}
                  onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
                  className="w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-lg transition-all outline-none focus:border-[#40B5AD]"
                />
              </div>
            </div>

            <div className="space-y-3">
              <label className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase">
                标签分类 (二级/三级均可点选)
              </label>
              <div className="space-y-8 rounded-3xl border border-white/10 bg-white/5 p-6">
                {Object.entries(TAG_CONFIG).map(([mainCat, subConfig]) => (
                  <div key={mainCat} className="border-l-2 border-white/10 pl-4">
                    <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-[#40B5AD]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#40B5AD]" />
                      {mainCat}
                    </h3>

                    {Array.isArray(subConfig) ? (
                      <div className="flex flex-wrap gap-2">
                        {subConfig.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] transition-all ${
                              form.tags.includes(tag)
                                ? "border-[#40B5AD] bg-[#40B5AD] text-black"
                                : "border-white/10 bg-white/5 text-white/40 hover:border-white/30"
                            }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-5">
                        {Object.entries(subConfig).map(([subCat, tags]) => (
                          <div key={subCat}>
                            <div className="mb-2 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleTag(subCat)}
                                className={`rounded border px-2 py-0.5 font-mono text-[10px] tracking-tighter uppercase transition-all ${
                                  form.tags.includes(subCat)
                                    ? "border-[#40B5AD] bg-[#40B5AD]/10 text-[#40B5AD]"
                                    : "border-transparent text-white/30 hover:text-white/60"
                                }`}
                              >
                                {subCat}
                              </button>
                              {tags.length === 0 ? (
                                <span className="font-mono text-[9px] text-white/10 italic">
                                  EMPTY SLOT
                                </span>
                              ) : null}
                            </div>
                            <div className="ml-2 flex flex-wrap gap-2">
                              {tags.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => toggleTag(tag)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] transition-all ${
                                    form.tags.includes(tag)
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
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <label className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase">
                Markdown 内容
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                className="min-h-[500px] w-full resize-none rounded-3xl border border-white/10 bg-white/5 p-6 font-mono text-base transition-all outline-none focus:border-[#40B5AD]"
                placeholder="输入内容..."
              />
            </div>

            <div className="mt-8 space-y-4">
              <label className="ml-1 flex items-center gap-2 text-xs font-bold tracking-widest text-red-500/60 uppercase">
                高级管理 / 危险操作
              </label>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="group relative flex items-center justify-between overflow-hidden rounded-3xl border border-white/10 bg-white/5 p-5">
                  <div className="flex items-center gap-3 truncate">
                    <div className="rounded-xl bg-[#40B5AD]/10 p-2.5 text-[#40B5AD]">
                      <MaterialIcon name="description" />
                    </div>
                    <div className="flex flex-col truncate">
                      <span className="truncate text-xs font-bold text-white">{form.filename}</span>
                      <span className="font-mono text-[9px] text-white/30 uppercase">
                        Litematic File
                      </span>
                    </div>
                  </div>
                  <input
                    type="file"
                    id="file-replace"
                    className="hidden"
                    accept=".litematic,.zip,.rar"
                    onChange={handleFileChange}
                  />
                  <label
                    htmlFor="file-replace"
                    className={`shrink-0 rounded-xl border border-[#40B5AD]/20 bg-[#40B5AD]/10 px-4 py-2 text-[11px] font-bold text-[#40B5AD] transition-all ${
                      isUploadingLitematic
                        ? "opacity-0"
                        : "cursor-pointer hover:bg-[#40B5AD] hover:text-black"
                    }`}
                  >
                    替换文件
                  </label>
                  {isUploadingLitematic ? (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                      <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-[#40B5AD] border-t-transparent" />
                      <span className="text-[10px] font-bold text-[#40B5AD]">同步中...</span>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleDeleteArchive}
                  className="group flex items-center justify-between rounded-3xl border border-red-500/20 bg-red-500/5 p-5 text-red-500 transition-all hover:bg-red-500 hover:text-white"
                >
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-red-500/10 p-2.5 group-hover:bg-white/20">
                      <MaterialIcon name="delete" />
                    </div>
                    <span className="text-xs font-black tracking-widest uppercase">
                      彻底删除此稿件
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>

          <div className="sticky top-6">
            <div className="group overflow-hidden rounded-3xl border border-white/10 bg-white/5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/5 bg-white/5 px-6 py-4">
                <span className="text-xs font-bold tracking-[0.2em] text-white/20 uppercase">
                  Live Preview / 点击图片更换
                </span>
                <div className="flex gap-2">
                  <div className="h-3 w-3 rounded-full bg-red-500/20" />
                  <div className="h-3 w-3 rounded-full bg-yellow-500/20" />
                  <div className="h-3 w-3 rounded-full bg-green-500/20" />
                </div>
              </div>

              <div
                className="relative aspect-[16/9] cursor-pointer overflow-hidden bg-black/40"
                onClick={() => previewInputRef.current?.click()}
              >
                {currentPreviewUrl ? (
                  <img
                    src={currentPreviewUrl}
                    className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${
                      isUploadingPreview ? "opacity-30" : ""
                    }`}
                    alt={form.name ? `${form.name} 预览图` : "预览图"}
                  />
                ) : null}

                {isUploadingPreview ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#40B5AD] border-t-transparent" />
                  </div>
                ) : null}

                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 opacity-0 transition-opacity group-hover:opacity-100">
                  <span className="text-xs font-bold text-white">更换预览图</span>
                </div>
                <input
                  type="file"
                  ref={previewInputRef}
                  className="hidden"
                  accept="image/*"
                  onChange={handlePreviewChange}
                />
              </div>

              <div className="markdown-body min-h-[400px] p-8 md:p-10">
                <h1>{form.name || "Untitled"}</h1>
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

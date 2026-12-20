import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

import { useObjectUrl } from "../../../hooks/useObjectUrl";
import { maxPreviewBytes, archivePreviewUrl, toInfoPatch } from "../../../lib/archive/archive-info";
import { sanitizeQueryParam } from "../../../lib/contracts/schema";
import { notify } from "../../../lib/feedback/notify";
import {
  archiveExtensions,
  validatePreviewFile,
  validateUploadFile,
} from "../../../lib/files/upload";
import { deleteArchive, editState, updateInfo, uploadAdminFile } from "../../../lib/http/api";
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

const emptyForm: EditForm = {
  id: "",
  sub_id: "",
  name: "",
  author: "",
  tags: [],
  description: "",
  preview: "",
  filename: "",
};

/** Coordinate administrator writes against live revisions. */
export function useArchiveEditor(isAdmin: boolean) {
  const [form, setForm] = useState<EditForm>(emptyForm);
  const selectedTags = useMemo(() => new Set(form.tags), [form.tags]);
  const initial = useRef<EditForm>(emptyForm);
  const revision = useRef("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPreview, setIsUploadingPreview] = useState(false);
  const [isUploadingLitematic, setIsUploadingLitematic] = useState(false);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const previewOverride = useObjectUrl(previewFile);
  const previewInputRef = useRef<HTMLInputElement>(null);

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

  const currentPreviewUrl = useMemo(
    () => previewOverride || archivePreviewUrl(form.preview),
    [form.preview, previewOverride],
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
      const invalid = validatePreviewFile(file, maxPreviewBytes);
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
          // Show the selected source immediately while archive CI
          // rebuilds previews.
          setPreviewFile(file);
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
        extensions: archiveExtensions,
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

  return {
    form,
    setForm,
    selectedTags,
    isSaving,
    isUploadingPreview,
    isUploadingLitematic,
    previewInputRef,
    currentPreviewUrl,
    toggleTag,
    handlePreviewChange,
    handleFileChange,
    handleDeleteArchive,
    submitSave,
  };
}

/** State and actions shared by the editor's focused views. */
export type EditorModel = ReturnType<typeof useArchiveEditor>;

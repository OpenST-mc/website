import { useMemo, useState, type ChangeEvent } from 'react';
import { tagConfig } from '../../../lib/archive/config';
import { previewFileName } from '../../../lib/files/packer';
import { submitIssue } from '../../../lib/http/api';
import { httpFetch, readJsonSafe } from '../../../lib/http/http';
import { parseWorkerUpload, parseUploadToken, parseSubmissionIssueUrl } from '../../../lib/contracts/schema';
import { notify } from '../../../lib/feedback/notify';
import {
  validatePreviewFile,
  submissionArchiveExtensions,
  validateUploadFile,
  validateUploadSize,
} from '../../../lib/files/upload';
import type { SessionUser } from '../../../lib/contracts/types';
import type { SessionStatus } from '../../auth/hooks/useSession';
const workerUrl = 'https://api.openstmc.com';

// Input default descriptions are the sole emoji exception.
const DEFAULT_DESC =
  '### 🚀 机器概览（示例）\n- **核心功能**: \n- **适用版本**: Java 1.20.x\n\n### 📖 使用说明\n1. ' +
  '在非原版特性端使用时，请先测试机器能否正常工作后再进行实装\n2. 说明2\n\n> 提示：本机器支持横向堆叠。';

interface ProcessedCategory {
  mainCat: string;
  nested: Array<{ subCat: string; tags: string[] }>;
  flattened: string[];
}

/** Package files and coordinate authenticated submission. */
export function useSubmission(user: SessionUser | null | undefined, status: SessionStatus) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [author, setAuthor] = useState('');
  const [contact, setContact] = useState('');
  const [desc, setDesc] = useState(DEFAULT_DESC);
  const [tags, setTags] = useState<string[]>([]);
  const selectedTags = useMemo(() => new Set(tags), [tags]);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [litematicFile, setLitematicFile] = useState<File | null>(null);
  const [githubIssueUrl, setGithubIssueUrl] = useState('');
  const loggedIn = status === 'authenticated' && Boolean(user);

  const processedConfig = useMemo<ProcessedCategory[]>(() => {
    return Object.entries(tagConfig).map(([mainCat, subConfig]) => {
      if (Array.isArray(subConfig)) return { mainCat, nested: [], flattened: subConfig };
      const nested: ProcessedCategory['nested'] = [];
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
      const invalid = validateUploadFile(file, { extensions: submissionArchiveExtensions, label: '存档文件' });
      if (invalid) {
        notify('error', invalid);
        e.target.value = '';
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
        for (const mainConfig of Object.values(tagConfig)) {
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
    let creatingIssue = false;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const safeFolderName = name.replace(/[#\\/:*?"<>|]/g, '_');
      const folder = zip.folder(safeFolderName);
      if (!folder) throw new Error('zip folder failed');
      const previewName = previewFileName(previewFile.name);
      const now = new Date();
      const originalFileName = litematicFile.name;
      const infoJson = {
        name,
        author: author || '匿名',
        tags,
        description: desc,
        folder: safeFolderName,
        preview: previewName,
        filename: originalFileName,
        submitDate: now.toISOString(),
      };

      folder.file('info.json', JSON.stringify(infoJson, null, 4));
      folder.file(previewName, previewFile);
      folder.file(originalFileName, litematicFile);

      const zipBlob = await zip.generateAsync({ type: 'blob' });

      const fd = new FormData();
      fd.append('name', name);
      fd.append('zip', zipBlob, `submission_${safeFolderName}.zip`);
      fd.append('preview', previewFile);

      // Serialize multipart data once; validate its actual size
      // including boundaries and fields.
      const multipart = new Response(fd);
      const body = await multipart.blob();
      const sizeError = validateUploadSize(body.size, '投稿总大小');
      if (sizeError) {
        notify('error', sizeError);
        setStep(1);
        return;
      }

      // Authenticate through the same-origin token endpoint before
      // uploading to the Worker.
      const tokenRes = await httpFetch('/api/upload-token', {
        method: 'POST',
        credentials: 'include',
        timeoutMs: 20_000,
      });
      if (tokenRes.status === 401) throw new Error('登录已失效，请重新登录后再提交');
      if (!tokenRes.ok) throw new Error(`上传授权失败（HTTP ${tokenRes.status}）`);
      const uploadToken = parseUploadToken(await readJsonSafe(tokenRes));
      if (!uploadToken) throw new Error('上传授权响应异常，请刷新后重试');

      const headers = multipart.headers;
      headers.set('x-openst-upload-token', uploadToken.token);
      headers.set('x-openst-upload-user', uploadToken.login);
      const workerRes = await httpFetch(`${workerUrl}/api/archive-upload`, {
        method: 'POST',
        body,
        headers,
        timeoutMs: 120_000,
      });
      if (!workerRes.ok)
        throw new Error(`临时文件上传失败（HTTP ${workerRes.status}），服务繁忙或暂时不可用，请稍后重试`);
      const relay = parseWorkerUpload(await readJsonSafe(workerRes));
      if (!relay) throw new Error('临时文件上传响应异常，请重试上传');
      const reviewInstructions =
        `**存档审核**: [下载投稿全量包](${relay.downloadUrl})\n` +
        `> [查看预览图](${relay.previewUrl})\n` +
        `> 临时文件保留 7 天，到期时间：${relay.expiresAt}`;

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
- **联系方式**: ${contact || '未提供'}
- **简介**:\x20
${desc}

_Generated by OpenST Portal 4.0_`;

      creatingIssue = true;
      const issueRes = await submitIssue({ title: `[档案馆] ${name} @${author}`, labels: ['档案馆'], body: issueBody });
      if (!issueRes.ok) throw new Error(`GitHub 提交失败（HTTP ${issueRes.status}）`);
      const ghData = issueRes.json;
      const issueUrl = parseSubmissionIssueUrl(
        ghData && typeof ghData === 'object' && 'html_url' in ghData ? ghData.html_url : undefined,
      );
      if (!issueUrl) throw new Error('审核 Issue 响应异常');
      setGithubIssueUrl(issueUrl);
      setStep(3);
    } catch (e) {
      const message = e instanceof Error ? e.message : '未知错误';
      const recovery = creatingIssue ? '；请先检查审核 Issue 是否已创建，再决定是否重新提交' : '';
      notify('error', '投递失败: ' + message + recovery);
      setStep(1);
    }
  };

  return {
    step,
    setStep,
    name,
    setName,
    author,
    setAuthor,
    contact,
    setContact,
    desc,
    setDesc,
    tags,
    selectedTags,
    previewFile,
    litematicFile,
    githubIssueUrl,
    loggedIn,
    processedConfig,
    isReady,
    handlePreviewFile,
    handleArchiveFile,
    toggleTag,
    handleUpload,
    status,
  };
}

/** Submission draft, processing state and user actions. */
export type SubmissionModel = ReturnType<typeof useSubmission>;

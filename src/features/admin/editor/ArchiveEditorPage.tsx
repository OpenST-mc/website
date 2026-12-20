import { StatusPanel } from "../../../components/feedback/StatusPanel";
import { AuthButton } from "../../auth/components/AuthButton";
import { useSession } from "../../auth/hooks/useSession";
import { EditorHeader, EditorFields, EditorPreview } from "./EditorView";
import { useArchiveEditor } from "./useArchiveEditor";

import "../../../../css/AdminInput.css";
import "./admin_edit.css";

/** Edit archive metadata against the reviewed live revision. */
export default function Page() {
  const { isAdmin, status } = useSession();
  const editor = useArchiveEditor(isAdmin);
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
        <EditorHeader editor={editor} />
        <main className="grid grid-cols-1 items-start gap-10 lg:grid-cols-2">
          <EditorFields editor={editor} />
          <EditorPreview editor={editor} />
        </main>
      </div>
    </div>
  );
}

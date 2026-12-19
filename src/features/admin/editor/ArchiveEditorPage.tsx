import { useSession } from '../../auth/hooks/useSession';
import { AuthButton } from '../../auth/components/AuthButton';
import { StatusPanel } from '../../../components/feedback/StatusPanel';
import { useArchiveEditor } from './useArchiveEditor';
import { EditorHeader, EditorFields, EditorPreview } from './EditorView';
import '../../../../css/AdminInput.css';
import './admin_edit.css';

/** Edit archive metadata against the reviewed live revision. */
export default function Page() {
  const { isAdmin, status } = useSession();
  const editor = useArchiveEditor(isAdmin);
  if (status === 'loading') {
    return (
      <div className="admin-edit-body p-6 md:p-12">
        <div className="max-w-[1400px] mx-auto">
          <StatusPanel variant="loading" title="检查登录状态..." />
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="admin-edit-body p-6 md:p-12">
        <div className="max-w-[1400px] mx-auto space-y-4 text-center">
          <h1 className="text-2xl font-bold text-white">需要管理员权限</h1>
          <p className="text-white/40 text-sm">请使用具备仓库权限的 GitHub 账号登录。</p>
          <AuthButton className="px-8 py-2.5 rounded-xl bg-[#40B5AD] text-black font-extrabold" />
        </div>
      </div>
    );
  }

  return (
    <div className="admin-edit-body p-6 md:p-12">
      <div id="app" className="max-w-[1400px] mx-auto">
        <EditorHeader editor={editor} />
        <main className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
          <EditorFields editor={editor} />
          <EditorPreview editor={editor} />
        </main>
      </div>
    </div>
  );
}

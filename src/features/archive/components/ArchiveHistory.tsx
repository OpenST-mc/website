import { useId, useState } from 'react';
import type { ArchiveHistoryEntry } from '../../../lib/contracts/archive-history';
import { useArchiveHistory } from '../hooks/useArchiveHistory';

const repository = 'https://github.com/OpenST-mc/archive';
const kindLabels: Record<ArchiveHistoryEntry['kind'], string> = {
  created: '首次收录',
  updated: '修改',
  deleted: '删除',
  restored: '恢复',
  merge: '合并结果',
};
const changeLabels: Record<ArchiveHistoryEntry['changes'][number], string> = {
  created: '首次添加主存档文件',
  deleted: '删除主存档文件',
  file: '主存档文件内容',
};
const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand';
const linkClass = 'text-brand underline underline-offset-4 hover:brightness-110 ' + focusClass;
const buttonClass =
  'self-start rounded-lg border border-white/10 px-3 py-2 text-sm text-gray-200 hover:border-brand/50 ' + focusClass;
const toggleClass =
  'flex w-full items-center justify-between gap-3 rounded-lg py-2 ' +
  'text-left text-sm font-bold text-gray-200 ' +
  focusClass;

function HistoryRow({ entry, subId, useProxy }: { entry: ArchiveHistoryEntry; subId: string; useProxy: boolean }) {
  const merge = entry.kind === 'merge';
  const comparison = entry.baselineRevision
    ? `${repository}/compare/${entry.baselineRevision}...${entry.revision}`
    : `${repository}/commit/${entry.revision}`;
  const comparisonLabel = entry.baselineRevision ? (merge ? '查看合并结果差异' : '查看更改差异') : '查看首次收录提交';
  const downloadHref = `/api/download?id=${encodeURIComponent(subId)}&rev=${entry.revision}${useProxy ? '' : '&raw=1'}`;
  return (
    <li className="space-y-3 border-l border-white/10 pl-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-white/10 px-2 py-1 text-xs font-bold text-gray-200">{kindLabels[entry.kind]}</span>
        {entry.identityBasis === 'inferred' ? <span className="text-xs text-brand">身份推定</span> : null}
        <time dateTime={entry.committedAt} className="text-xs text-gray-400">
          提交时间：{entry.committedAt.replace('T', ' ').replace(/(?:\.000)?Z$/, ' UTC')}
        </time>
      </div>
      <p className="whitespace-pre-wrap break-words text-gray-100">{entry.subject || '（无提交说明）'}</p>
      <p className="break-words text-xs">Git 贡献者：{entry.contributor || '未署名'}</p>
      <a
        className={`${linkClass} inline-block break-all font-mono text-xs`}
        href={`${repository}/commit/${entry.revision}`}
        target="_blank"
        rel="noopener noreferrer"
        title={entry.revision}
      >
        提交 {entry.revision.slice(0, 8)}
      </a>
      {entry.changes.length > 0 ? (
        <p className="text-xs">更改：{entry.changes.map((change) => changeLabels[change]).join('、')}</p>
      ) : null}
      {entry.baselineRevision ? (
        <p className="break-all text-xs">
          {merge ? '比较基线（第一父提交）：' : '比较基线（父提交）：'}
          <span className="font-mono">{entry.baselineRevision}</span>
        </p>
      ) : null}
      {merge ? <p className="text-xs">相对第一父提交的最终差异；合并结果不代表发生过冲突或人工解决。</p> : null}
      <a className={`${linkClass} inline-block text-xs`} href={comparison} target="_blank" rel="noopener noreferrer">
        {comparisonLabel}
      </a>
      {entry.download ? (
        <a className={`${buttonClass} block w-fit max-w-full break-all`} href={downloadHref}>
          下载此版本：{entry.download.filename}
        </a>
      ) : (
        <p className="text-xs text-gray-400">
          {entry.kind === 'deleted' ? '此版本已删除主存档文件，无文件可下载' : '此版本无主存档文件'}
        </p>
      )}
    </li>
  );
}

/** Show history without changing the enclosing native dialog. */
export function ArchiveHistory({ subId, useProxy }: { subId: string; useProxy: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const history = useArchiveHistory(subId, expanded);
  const entries = history.document?.entries;
  return (
    <section className="border-t border-white/10 pt-5" aria-labelledby={headingId}>
      <h3 id={headingId}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((value) => !value)}
          className={toggleClass}
        >
          更改历史<span aria-hidden="true">{expanded ? '−' : '+'}</span>
        </button>
      </h3>
      <div id={panelId} hidden={!expanded} className="space-y-5 pt-4">
        {expanded ? (
          <>
            {history.status === 'loading' ? (
              <p role="status" className="text-sm">
                正在加载稿件历史…
              </p>
            ) : null}
            {history.status === 'error' ? (
              <div role="alert" className="space-y-3 text-sm">
                <p>
                  历史加载失败，或历史版本与当前页面不一致。请重试；若页面已过期，请刷新页面。当前详情与最新下载仍可使用。
                </p>
                <button type="button" onClick={history.retry} className={buttonClass}>
                  重试
                </button>
              </div>
            ) : null}
            {history.status === 'success' && entries?.length === 0 ? (
              <p role="status" className="text-sm">
                暂无主存档文件内容更改记录
              </p>
            ) : null}
            {entries && entries.length > 0 ? (
              <ol className="space-y-6">
                {entries.map((entry) => (
                  <HistoryRow key={entry.revision} entry={entry} subId={subId} useProxy={useProxy} />
                ))}
              </ol>
            ) : null}
            {history.status !== 'error' ? (
              <button type="button" onClick={history.retry} className={buttonClass}>
                重新加载历史
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

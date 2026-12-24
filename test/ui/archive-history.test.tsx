import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import generation from '../../data/archive-history-generation.json' with { type: 'json' };
import { DetailModal } from '../../src/features/archive/components/DetailModal';
import { parseArchiveHistory, parseArchiveHistoryGeneration } from '../../src/lib/contracts/archive-history';
import type { ArchiveHistoryDocument, ArchiveHistoryEntry } from '../../src/lib/contracts/archive-history';
import type { ArchiveItem } from '../../src/lib/contracts/types';

const descriptor = parseArchiveHistoryGeneration(generation);
const revision = 'a'.repeat(40);
const parent = 'b'.repeat(40);
const otherParent = 'c'.repeat(40);
const item: ArchiveItem = {
  id: 'one',
  sub_id: 'sub-1',
  name: '稿件一',
  author: '稿件作者',
  tags: [],
  description: '当前简介',
  category: '测试',
  preview: '',
  filename: '最新.zip',
};
const secondItem: ArchiveItem = { ...item, id: 'two', sub_id: 'sub-2', name: '稿件二' };
const props = {
  isAdmin: false,
  useProxy: true,
  onToggleProxy: () => {},
  onClose: () => {},
  onEdit: () => {},
  on3DPreview: () => {},
  onImageZoom: () => {},
};

function row(overrides: Partial<ArchiveHistoryEntry> = {}): ArchiveHistoryEntry {
  return {
    revision,
    parents: [parent],
    baselineRevision: parent,
    committedAt: '2025-01-02T03:04:05.000Z',
    contributor: '提交贡献者',
    subject: '修改说明',
    kind: 'updated',
    identityBasis: 'explicit',
    changes: ['file'],
    download: { filename: '历史 文件.zip', sha256: 'd'.repeat(64), size: 12 },
    ...overrides,
  };
}

function documentFor(subId = item.sub_id, entries = [row()]): ArchiveHistoryDocument {
  return { ...descriptor, subId, entries };
}

interface PendingRequest {
  url: string;
  signal: AbortSignal | null | undefined;
  resolve: (response: Response) => void;
}
let requests: PendingRequest[];

beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/stats')) return Promise.resolve(new Response('{"count":0}'));
      return new Promise<Response>((resolve) => {
        requests.push({ url, signal: init?.signal, resolve });
      });
    }),
  );
});

afterEach(async () => {
  await act(async () => {
    cleanup();
    for (const request of requests) request.resolve(new Response('{}'));
  });
  vi.unstubAllGlobals();
});

async function respond(index: number, body: unknown, status = 200): Promise<void> {
  await act(async () => requests[index]!.resolve(new Response(JSON.stringify(body), { status })));
}

function expand(): void {
  fireEvent.click(screen.getByRole('button', { name: '更改历史' }));
}

describe('public history validation', () => {
  it.each([
    ['subId', 'sub-2'],
    ['revision', 'e'.repeat(40)],
    ['generation', 'f'.repeat(64)],
  ])('rejects a stale %s envelope', (field, value) => {
    expect(() =>
      parseArchiveHistory({ ...documentFor(), [field]: value }, { ...descriptor, subId: item.sub_id }),
    ).toThrow();
  });

  it.each([
    { revision: '../main' },
    { parents: ['not-a-commit'] },
    { baselineRevision: otherParent },
    { committedAt: '2025-02-30T00:00:00Z' },
    { committedAt: 'yesterday' },
    { subject: null },
    { changes: ['unknown'] },
    { changes: ['location'] },
    { changes: ['description'] },
    { changes: ['preview'] },
    { kind: 'unknown' },
    { identityBasis: 'proven' },
    { download: { filename: '../file.zip', sha256: 'd'.repeat(64), size: 1 } },
    { download: { filename: 'file.zip', sha256: 'invalid', size: 1 } },
    { download: { filename: 'file.zip', sha256: 'd'.repeat(64), size: -1 } },
    { download: { filename: 'file.zip', sha256: 'd'.repeat(64), size: Number.MAX_SAFE_INTEGER + 1 } },
  ])('rejects malformed rows rather than displaying partial history: %j', (invalid) => {
    const data = documentFor();
    expect(() =>
      parseArchiveHistory({ ...data, entries: [{ ...row(), ...invalid }] }, { ...descriptor, subId: item.sub_id }),
    ).toThrow();
  });
});

describe('DetailModal history', () => {
  it('keeps latest downloads independent and requests only the expanded manuscript', async () => {
    const view = render(<DetailModal {...props} item={item} />);
    expect(screen.getByRole('link', { name: '下载文件' }).getAttribute('href')).toBe('/api/download?id=sub-1');
    expect(requests).toHaveLength(0);
    expand();
    expect(screen.getByRole('status').textContent).toContain('正在加载');
    expect(requests[0]!.url).toBe(`/archive/data/history/${descriptor.generation}/sub-1.json`);
    expect(screen.queryByText(/仅记录主存档文件原始内容的变化/)).toBeNull();
    view.unmount();
    expect(requests[0]!.signal?.aborted).toBe(true);
  });

  it('renders inferred identity, exact baselines, safe text and historical downloads', async () => {
    const view = render(<DetailModal {...props} item={item} />);
    expand();
    await respond(
      0,
      documentFor(item.sub_id, [
        row({
          kind: 'merge',
          parents: [parent, otherParent],
          identityBasis: 'inferred',
          subject: '<img src=x onerror=alert(1)>',
        }),
        row({ revision: parent, parents: [otherParent], baselineRevision: otherParent, download: null }),
        row({ revision: otherParent, parents: [], baselineRevision: null, kind: 'created', download: null }),
      ]),
    );
    expect(screen.getByText('合并结果')).toBeTruthy();
    expect(screen.queryByText(/早期身份按连续性推定/)).toBeNull();
    expect(screen.getByText('身份推定')).toBeTruthy();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(view.container.querySelector('img')).toBeNull();
    expect(screen.getAllByText('Git 贡献者：提交贡献者')).toHaveLength(3);
    expect(screen.getByText(/比较基线（第一父提交）/)).toBeTruthy();
    expect(screen.getByRole('link', { name: '查看合并结果差异' }).getAttribute('href')).toBe(
      `https://github.com/OpenST-mc/archive/compare/${parent}...${revision}`,
    );
    expect(screen.getByRole('link', { name: '查看更改差异' }).getAttribute('href')).toBe(
      `https://github.com/OpenST-mc/archive/compare/${otherParent}...${parent}`,
    );
    expect(screen.getByRole('link', { name: '查看首次收录提交' }).getAttribute('href')).toBe(
      `https://github.com/OpenST-mc/archive/commit/${otherParent}`,
    );
    expect(screen.getAllByText('此版本无主存档文件')).toHaveLength(2);
    const commit = screen.getByRole('link', { name: `提交 ${revision.slice(0, 8)}` });
    expect(commit.getAttribute('title')).toBe(revision);
    const download = screen.getByRole('link', { name: '下载此版本：历史 文件.zip' });
    expect(download.getAttribute('href')).toBe(`/api/download?id=sub-1&rev=${revision}`);
    view.rerender(<DetailModal {...props} item={item} useProxy={false} />);
    expect(download.getAttribute('href')).toBe(`/api/download?id=sub-1&rev=${revision}&raw=1`);
    expect(screen.getByRole('link', { name: '下载文件' }).getAttribute('href')).toBe('/api/download?id=sub-1&raw=1');
  });

  it('does not offer downloads for deleted manuscript versions', async () => {
    render(<DetailModal {...props} item={item} />);
    expand();
    await respond(0, documentFor(item.sub_id, [row({ kind: 'deleted', changes: ['deleted'], download: null })]));
    expect(screen.getByText('此版本已删除主存档文件，无文件可下载')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /下载此版本/ })).toBeNull();
    expect(screen.getByRole('link', { name: '下载文件' })).toBeTruthy();
  });

  it('distinguishes a valid empty history from a missing file', async () => {
    render(<DetailModal {...props} item={item} />);
    expand();
    await respond(0, documentFor(item.sub_id, []));
    expect(screen.getByRole('status').textContent).toContain('暂无主存档文件内容更改记录');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each(['404', 'invalid-json', 'wrong-id', 'wrong-revision', 'wrong-generation'])(
    'shows refresh guidance and supports retry after %s',
    async (failure) => {
      render(<DetailModal {...props} item={item} />);
      expand();
      if (failure === 'invalid-json') {
        await act(async () => requests[0]!.resolve(new Response('{bad json')));
      } else {
        const data = documentFor();
        if (failure === 'wrong-id') data.subId = secondItem.sub_id;
        if (failure === 'wrong-revision') data.revision = 'e'.repeat(40);
        if (failure === 'wrong-generation') data.generation = 'f'.repeat(64);
        await respond(0, data, failure === '404' ? 404 : 200);
      }
      expect(screen.getByRole('alert').textContent).toContain('刷新页面');
      expect(screen.queryByText('暂无主存档文件内容更改记录')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '重试' }));
      await respond(1, documentFor(item.sub_id, [row({ subject: '重试成功' })]));
      expect(screen.getByText('重试成功')).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it('isolates two manuscripts and ignores a late aborted response', async () => {
    const view = render(<DetailModal {...props} item={item} />);
    expand();
    view.rerender(<DetailModal {...props} item={secondItem} />);
    expect(requests[0]!.signal?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: '更改历史' }).getAttribute('aria-expanded')).toBe('false');
    expand();
    await respond(1, documentFor(secondItem.sub_id, [row({ subject: '稿件二历史' })]));
    await respond(0, documentFor(item.sub_id, [row({ subject: '稿件一晚响应' })]));
    expect(screen.getByText('稿件二历史')).toBeTruthy();
    expect(screen.queryByText('稿件一晚响应')).toBeNull();
  });

  it('does not allow a closed request to populate the next opening', async () => {
    const view = render(<DetailModal {...props} item={item} />);
    expand();
    view.unmount();
    render(<DetailModal {...props} item={item} />);
    expand();
    await respond(1, documentFor(item.sub_id, [row({ subject: '重新打开' })]));
    await respond(0, documentFor(item.sub_id, [row({ subject: '关闭后的旧数据' })]));
    expect(screen.getByText('重新打开')).toBeTruthy();
    expect(screen.queryByText('关闭后的旧数据')).toBeNull();
  });

  it('cancels collapsed loads and lets only the newest repeated request win', async () => {
    render(<DetailModal {...props} item={item} />);
    expand();
    expand();
    expect(requests[0]!.signal?.aborted).toBe(true);
    expand();
    fireEvent.click(screen.getByRole('button', { name: '重新加载历史' }));
    expect(requests[1]!.signal?.aborted).toBe(true);
    await respond(2, documentFor(item.sub_id, [row({ subject: '最新响应' })]));
    await respond(1, documentFor(item.sub_id, [row({ subject: '过期重试' })]));
    await respond(0, documentFor(item.sub_id, [row({ subject: '折叠前响应' })]));
    expect(screen.getByText('最新响应')).toBeTruthy();
    expect(screen.queryByText('过期重试')).toBeNull();
    expect(screen.queryByText('折叠前响应')).toBeNull();
  });

  it('cancels a request while its JSON body is still being read', async () => {
    render(<DetailModal {...props} item={item} />);
    expand();
    let resolveBody!: (value: unknown) => void;
    const body = new Promise<unknown>((resolve) => {
      resolveBody = resolve;
    });
    const response = new Response('{}');
    const readBody = vi.spyOn(response, 'json').mockReturnValue(body);
    await act(async () => requests[0]!.resolve(response));
    expect(readBody).toHaveBeenCalledOnce();
    expand();
    expect(requests[0]!.signal?.aborted).toBe(true);
    expand();
    await respond(1, documentFor(item.sub_id, [row({ subject: '新请求的完整历史' })]));
    await act(async () => resolveBody(documentFor(item.sub_id, [row({ subject: '旧请求的慢速正文' })])));
    expect(screen.getByText('新请求的完整历史')).toBeTruthy();
    expect(screen.queryByText('旧请求的慢速正文')).toBeNull();
  });

  it('preserves dialog focus trapping, Escape, scroll and return focus', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    function Host() {
      const [open, setOpen] = useState(true);
      return open ? <DetailModal {...props} item={item} onClose={() => setOpen(false)} /> : null;
    }
    const view = render(<Host />);
    const dialog = screen.getByRole('dialog');
    const history = screen.getByRole('button', { name: '更改历史' });
    const pane = history.closest('section')!.parentElement!;
    pane.scrollTop = 90;
    history.focus();
    expand();
    await respond(0, documentFor());
    expect(document.activeElement).toBe(history);
    expect(pane.scrollTop).toBe(90);
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('a[href],button,input')).filter(
      (control) => control.tabIndex >= 0,
    );
    controls.at(-1)!.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(controls[0]);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(controls.at(-1));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
    view.unmount();
    trigger.remove();
  });
});

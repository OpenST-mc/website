const GH_REPO = process.env.GH_REPO ?? 'OpenST-mc/website';

// 服务端判定：该 GitHub 用户对仓库是否具备 push 权限。
export async function hasRepoPush(ghToken: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.github.com/repos/${GH_REPO}`, {
      headers: {
        Authorization: `token ${ghToken}`,
        'User-Agent': 'OpenST-Portal',
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { permissions?: { push?: boolean } };
    return data.permissions?.push === true;
  } catch {
    return false;
  }
}

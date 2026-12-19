const ghRepo = process.env.GH_REPO ?? 'OpenST-mc/website';

// Check repository push permission on the server.
/** Verify that a GitHub token grants repository push permission. */
export async function hasRepoPush(ghToken: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.github.com/repos/${ghRepo}`, {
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

import { fetchJson } from '../../lib/http/http';
import { isSubId, parseDatabase } from '../../lib/contracts/schema';

function initErrorPage(): void {
  const segment = window.location.pathname.split('/').pop() ?? '';
  if (segment) {
    document.getElementById('target-path')!.textContent = `COORD: ${segment}`;
    document.getElementById('error-id')!.textContent = segment;
  }

  if (isSubId(segment)) {
    fetchJson<unknown>('/archive/data/database.json', { timeoutMs: 15000, retries: 1 })
      .then(({ data, response }) => {
        if (response.ok && parseDatabase(data).some((item) => item.sub_id === segment))
          window.location.replace(`/archive?${segment}`);
      })
      .catch((e) => console.error('Database fetch failed', e));
  }

  window.setTimeout(() => {
    document.getElementById('searching')!.classList.add('hidden');
    document.getElementById('error-box')!.classList.remove('hidden');
  }, 1000);
}

if (typeof window !== 'undefined') initErrorPage();

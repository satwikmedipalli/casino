import { siteOrigin } from './native';

export async function shareTable(code: string, toast: (m: string) => void) {
  const url = `${siteOrigin()}/?code=${code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Casino', text: `Join my table. Code: ${code}`, url });
    else { await navigator.clipboard.writeText(url); toast('Link copied'); }
  } catch { /* cancelled */ }
}

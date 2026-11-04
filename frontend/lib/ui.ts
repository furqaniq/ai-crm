export async function responseError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    return data?.error?.message ?? 'Request failed';
  } catch {
    return 'Request failed';
  }
}

export function formatDate(value: string | Date): string {
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(value: string | Date): string {
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export const SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual',
  web: 'Web form',
  referral: 'Referral',
  outbound: 'Outbound',
  import: 'Import',
  api: 'API',
};

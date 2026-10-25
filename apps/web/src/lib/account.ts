/** The signed-in person's own account, through the same-origin gateway. */

async function call(method: string, path: string, body?: unknown) {
  let res: Response;
  try {
    res = await fetch(`/api/proxy/${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = json?.error?.message ?? json?.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || 'Something went wrong. Please try again.');
  }
  return json;
}

export const updateMyProfile = (data: { fullName?: string; phone?: string }) => call('PATCH', 'me/profile', data);
export const changeMyPassword = (currentPassword: string, newPassword: string) => call('POST', 'me/password', { currentPassword, newPassword });
export const exportMyData = () => call('GET', 'me/export');
export const getMyDeletionRequest = () => call('GET', 'me/deletion-request');
export const requestAccountClosure = (reason?: string) => call('POST', 'me/deletion-request', { reason });
export const withdrawAccountClosure = () => call('DELETE', 'me/deletion-request');

export const listAccountClosures = (status?: string) => call('GET', `admin/account-closures${status ? `?status=${status}` : ''}`);
export const decideAccountClosure = (id: string, action: 'complete' | 'reject', note?: string) => call('POST', `admin/account-closures/${id}/decision`, { action, note });

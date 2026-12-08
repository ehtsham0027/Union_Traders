export type UserProfile = { id: number; name: string; email: string };

export async function authRequest(path: string, body?: unknown, method = "POST", installationKey?: string) {
  const response = await fetch(`/api/auth/${path}`, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(installationKey ? { "X-Installation-Key": installationKey } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The request could not be completed. Please try again.");
  return result;
}

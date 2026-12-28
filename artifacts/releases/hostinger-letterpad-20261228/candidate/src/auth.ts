export type UserProfile = { id: number; name: string; email: string; role?: string };

export async function authRequest(path: string, body?: unknown, method = "POST", installationKey?: string) {
  const response = await fetch(`/api/v1/auth/${path}`, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(installationKey ? { "X-Installation-Key": installationKey } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((typeof result.error === "string" ? result.error : result.error?.message) || "The request could not be completed. Please try again.");
  return result;
}

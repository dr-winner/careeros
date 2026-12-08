function completionKey(userId: string): string {
  return `careeros:onboarding-completed:${userId}`;
}

/** Bridge the current tab while Clerk refreshes its metadata, never a server authority. */
export function hasCompletedOnboardingLocally(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(completionKey(userId)) === "true";
  } catch {
    return false;
  }
}

export function rememberConfirmedOnboarding(userId: string): void {
  try {
    window.sessionStorage.setItem(completionKey(userId), "true");
  } catch {
    // Private browsing/storage restrictions don't invalidate the server save.
  }
}

export async function saveOnboardingRequest(
  path: string,
  request: RequestInit,
  failureMessage: string,
  expected: "success" | "user" = "success",
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(path, request);
  } catch {
    throw new Error(`${failureMessage} Check your connection and try again.`);
  }

  const body = await response.json().catch(() => null);
  const confirmed = expected === "success" ? body?.success === true : typeof body?.user?.id === "string";
  if (!response.ok || response.redirected || !confirmed || body?.error) {
    const detail = !response.redirected && response.status >= 400 && response.status < 500 &&
      typeof body?.error === "string" ? body.error : null;
    throw new Error(detail || `${failureMessage} Please try again.`);
  }
}

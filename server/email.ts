type ResendEmailInput = {
  to: string;
  subject: string;
  html: string;
  idempotencyKey: string;
};

const MAX_ATTEMPTS = 4;
const MAX_RETRY_AFTER_MS = 30_000;

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function retryDelay(attempt: number, retryAfter: string | null) {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
    const dateDelay = Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(dateDelay) && dateDelay > 0) return Math.min(dateDelay, MAX_RETRY_AFTER_MS);
  }
  return Math.min(1000 * 2 ** (attempt - 1), 15_000) + Math.floor(Math.random() * 500);
}

export function isEmailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}

export async function sendResendEmail(input: ResendEmailInput): Promise<{ id: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) throw new Error("RESEND_NOT_CONFIGURED");

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": input.idempotencyKey,
        },
        body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      if (attempt === MAX_ATTEMPTS) throw new Error("RESEND_NETWORK_FAILURE");
      await sleep(retryDelay(attempt, null));
      continue;
    }

    if (response.ok) {
      const data = await response.json() as { id?: string };
      if (!data.id) throw new Error("RESEND_INVALID_RESPONSE");
      return { id: data.id };
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) {
      // Do not log response bodies: providers may include recipient or request details.
      throw new Error(`RESEND_HTTP_${response.status}`);
    }
    await sleep(retryDelay(attempt, response.headers.get("retry-after")));
  }

  throw new Error("RESEND_RETRIES_EXHAUSTED");
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export function getPublicSiteUrl() {
  const value = process.env.PUBLIC_SITE_URL;
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

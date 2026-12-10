// Transactional email. Provider is picked from env:
//   RESEND_API_KEY → Resend HTTP API
//   SMTP_URL (smtp[s]://user:pass@host:port) → SMTP via nodemailer
//   neither → console fallback (dev/test print the message; production logs a warning WITHOUT the body,
//             because bodies can contain secrets such as password-reset links).

export type EmailMessage = { to: string; subject: string; text: string; html?: string };
export type EmailResult = { provider: "resend" | "smtp" | "console"; id?: string };

export function emailProvider(env: NodeJS.ProcessEnv = process.env): EmailResult["provider"] {
  if (env.RESEND_API_KEY) return "resend";
  if (env.SMTP_URL) return "smtp";
  return "console";
}

const fromAddress = () => process.env.EMAIL_FROM ?? "Aayush Fitness Centre <no-reply@aayushfitness.in>";

export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  const provider = emailProvider();

  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddress(), to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Resend failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { provider, id: data.id };
  }

  if (provider === "smtp") {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport(process.env.SMTP_URL!);
    const info = await transport.sendMail({ from: fromAddress(), to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
    return { provider, id: info.messageId };
  }

  if (process.env.NODE_ENV === "production") {
    console.warn(`[email] No RESEND_API_KEY or SMTP_URL configured — email "${msg.subject}" to ${msg.to} was NOT sent.`);
  } else {
    console.info(`\n[email:console] To: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}\n`);
  }
  return { provider };
}

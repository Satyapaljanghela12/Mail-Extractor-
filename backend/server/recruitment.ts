import { simpleParser } from 'mailparser'

export const excluded = 'Excluded: non-recruitment'
export const visibleEmail = { NOT: { flags: { has: excluded } } }
export const visibleApplication = { emails: { some: visibleEmail } }

export function isApplication(subject: string, body: string, files: string[], sender: string) {
  const normalize = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  const title = normalize(subject).trim()
  const text = normalize(body.slice(0, 8000))
  if (/(?:^|[<\s])(?:no[._-]?reply|do[._-]?not[._-]?reply|mailer-daemon|postmaster)@/i.test(sender))
    return false
  if (
    /\b(?:newsletter|job alert|application (?:received|status|confirmation)|automatic reply|out of office|delivery failure|unsubscribe|payment receipt|verification code)\b/.test(
      title,
    )
  )
    return false
  const document = files.some((name) => /\.(pdf|docx?|rtf|odt)$/i.test(name))
  const namedResume = files.some((name) =>
    /(?:resume|curriculum[ _-]?vitae|(?:^|[^a-z])cv(?:[^a-z]|$))[^/]*\.(pdf|docx?|rtf|odt)$/.test(
      normalize(name),
    ),
  )
  const resume = /\b(?:resume|cv|curriculum vitae)\b/
  const role =
    /\b(?:qa|frontend|backend|internship|intern|developer|engineer|designer|analyst|manager|position|vacancy|role|job|trainee|architect|scientist|accountant|executive|tester)\b/
  const intent =
    /\b(?:i (?:am |would like to |wish to )?apply(?:ing)? for|i'm applying for|please consider (?:me|my application) for)\b/
  if (namedResume || (document && resume.test(title))) return true
  if (
    /\b(?:job application|internship application|application for|applying for|application\s*[-:])/.test(
      title,
    ) &&
    (document ||
      role.test(title) ||
      resume.test(text) ||
      intent.test(text) ||
      /\b(?:skills|experience)\s*:/.test(text))
  )
    return true
  if (intent.test(text) && (document || role.test(text) || role.test(title))) return true
  return (
    document &&
    (/\b(?:my|attached|enclosed|updated)\s+(?:resume|cv|curriculum vitae)\b/.test(text) ||
      /\b(?:resume|cv) (?:is )?attached\b/.test(text) ||
      (role.test(title) && /\b(?:skills|experience|candidate|application)\b/.test(text)))
  )
}

export async function recruitmentMail(raw: Buffer) {
  const mail = await simpleParser(raw, { skipImageLinks: true, skipTextToHtml: true })
  return isApplication(
    mail.subject ?? '',
    mail.text ?? '',
    mail.attachments.map((a) => a.filename ?? ''),
    mail.from?.value[0]?.address ?? '',
  )
}

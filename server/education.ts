import { categories, grouped, mentions, normalizeSkill, type Category } from '../shared/skills'
const clean = (v: string) => v.replace(/^[\s:*•\-–—]+|[.\s]+$/g, '')
const collegeContext =
  /\b(?:b\.?\s?(?:tech|e|sc|com|a|des)|m\.?\s?(?:tech|e|sc|com|a|des)|bca|mca|bba|mba|bachelor(?:'s)?|master(?:'s)?|ph\.?d|degree|college|university|institute of technology)\b/i
const school =
  /\b(?:10th|12th|higher secondary|high school|secondary school|class (?:x|xii)|HSC|SSC|intermediate)\b/i
export function graduation(text: string, flags: Set<string>) {
  const years = new Set<string>()
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].slice(0, 500)
    if (school.test(s) && !collegeContext.test(s)) continue
    const labeled =
      /\b(?:year of (?:passing|graduation|completion|pass[ -]?out)|graduat(?:ed|ing|ion)(?: year| date)?|pass(?:ed|ing)?[ -]?out(?: year)?|passing year|yop|class of|batch(?: of)?|expected completion)\b/i
    const explicit = s.match(labeled)
    const dates = s.match(/\b(?:19[5-9]\d|20\d{2})\b/g) || []
    if (!dates.length) continue
    const previous = lines[i - 1] || ''
    const college =
      collegeContext.test(s) || (collegeContext.test(previous) && /^(?:[A-Za-z]{3,9} )?\d{4}/.test(s))
    const range = s.match(
      /\b(?:19[5-9]\d|20\d{2})\s*(?:-|–|—|to)\s*(?:[a-z]{3,9} )?((?:19[5-9]\d|20\d{2}))\b/i,
    )
    if (range && (college || explicit)) years.add(range[1])
    else if (explicit) {
      const after = s.slice(explicit.index! + explicit[0].length)
      const direct = after.match(
        /^[\s:.,()–—-]*(?:(?:is|in|by|of|year|expected|from|on)\s+)*(?:[a-z]{3,9}[\s,/-]+)?((?:19[5-9]\d|20\d{2}))\b/i,
      )
      const before = s.slice(0, explicit.index).match(/\b((?:19[5-9]\d|20\d{2}))[\s-]*$/)
      const v = direct?.[1] || before?.[1]
      if (v) years.add(v)
      else if (college && dates.length === 1 && /\bgraduated\b.*\bin\s+\d{4}\b/i.test(s))
        years.add(dates[0])
    } else if (
      college &&
      dates.length === 1 &&
      !/\b(?:start(?:ed)?|joined|since|enrolled|present|ongoing|pursuing|current|admission|internship|work|experience)\b/i.test(
        s,
      ) &&
      (/\b(?:completed|completion|graduation|batch)\b/i.test(s) ||
        /^(?:education|degree|qualification)\s*[:\-]/i.test(s) ||
        /[|(,–—]\s*\d{4}\)?$/.test(s) ||
        /^\d{4}$/.test(s) ||
        /\b(?:b\.?\s?tech|bca|mca|bba|mba|m\.?\s?tech|b\.?sc|m\.?sc|university|college)\b.{0,35}\s\d{4}\s*$/i.test(
          s,
        ))
    )
      years.add(dates[0])
  }
  if (years.size > 1) flags.add('Conflicting pass-out year')
  return years.size === 1 ? [...years][0] : null
}
export function institution(s: string) {
  for (const raw of s.split(/\r?\n/)) {
    const line = raw.replace(/^.*?\b(?:from|at)\s+/i, '')
    const v = line.match(
      /(?:^|(?:\bfrom\b|\bat\b|[|,;])\s+)([\p{L}][\p{L}&.' -]{1,80}?\b(?:University|College(?: of [\p{L} &]+)?|Institute of Technology)(?: of [\p{L} &]+)?)(?=\s*(?:$|[|,;(.–—-]|\bin\s+\d{4}|\d{4}))/iu,
    )
    if (v && !/^(?:I |graduated |education|degree|internship|working )/i.test(v[1])) return clean(v[1])
  }
  return null
}
const markers =
  /^(?:[-*•]\s*)?(?:(?:technical|core|key|professional|programming|my|relevant)\s+)?(skills?|technologies|tech stack|languages|frameworks|tools|front[ -]?end|back[ -]?end|databases?|db|production|cloud|devops|deployment|other)(?: skills?| technologies)?\s*(?:[:–—-]\s*|$)(.*)$/i
const sections: Record<string, Category> = {
  frontend: 'Frontend',
  backend: 'Backend',
  database: 'Database',
  databases: 'Database',
  db: 'Database',
  production: 'Production',
  devops: 'Production',
  cloud: 'Production',
  deployment: 'Production',
  other: 'Other',
}
function readSkills(text: string) {
  const tokens: string[] = []
  let section: string | undefined
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.trim()
    if (!s) continue
    const m = s.match(markers)
    if (m && !m[2]) {
      section = m[1]
      continue
    }
    const value = m?.[2] ?? (section && !/^\w+\s*[:–—-]/.test(s) ? s : undefined)
    const category = sections[(m?.[1] || section || '').toLowerCase().replace(/[\s-]/g, '')]
    section = undefined
    if (value) {
      for (const part of value.split(/\s*(?:[,;|•]|\s+and\s+|\s+\/\s+)\s*/i)) {
        const t = clean(part)
        if (
          !t ||
          /^(?:none|n\/a|na|not (?:specified|mentioned|available)|nil)$/i.test(t) ||
          /^(?:no|without|not)\s/i.test(t)
        )
          continue
        const extracted = mentions(t)
        for (const token of extracted.length ? extracted : t.length <= 60 ? [normalizeSkill(t)] : []) {
          const needsLabel = category && !grouped(token)[category].length
          tokens.push(needsLabel ? category + ': ' + token : token)
        }
      }
    } else if (
      !/^(?:https?:|(?:name|role|position|subject|from|to|phone|email|college|university|education|degree|duration)\s*[:\-])/i.test(
        s,
      )
    ) {
      tokens.push(...mentions(s.replace(/https?:\/\/\S+|\S+@\S+/g, ''), true))
    }
  }
  return [...new Set(tokens)]
}
export function qualifications(body: string, docs: string[], flags: Set<string>, subject = '') {
  const fromMail = graduation(body + '\n' + subject, flags)
  const fromCV = graduation(docs.join('\n'), flags)
  if (fromMail && fromCV && fromMail !== fromCV) flags.add('Conflicting pass-out year')
  const mail = readSkills(body),
    resume = docs.flatMap(readSkills)
  const explicit = grouped(mail.join(', '))
  const skills = [
    ...new Set([
      ...mail,
      ...resume.filter((s) => categories.some((g) => grouped(s)[g].length && !explicit[g].length)),
    ]),
  ]
  let used = 0
  const limited = skills.filter((s) => {
    used += s.length + 2
    return used <= 1002
  })
  if (limited.length < skills.length) flags.add('Check skills length')
  return { passoutYear: fromMail ?? fromCV, skills: limited.join(', ') || null }
}

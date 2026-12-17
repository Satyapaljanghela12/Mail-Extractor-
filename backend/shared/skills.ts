// Older saved profiles include group prefixes. Keep the original spelling of each skill.
export function skillTokens(raw: string | null) {
  const result = new Map<string, string>()
  for (const part of (raw || '').split(/[,;\n|•]+/)) {
    const skill = part
      .trim()
      .replace(/^(?:frontend|backend|database|production|other)\s*:\s*/i, '')
      .trim()
    if (skill && !result.has(skill.toLowerCase())) result.set(skill.toLowerCase(), skill)
  }
  return [...result.values()]
}

export function mergeSkills(values: string[], flags: Set<string>) {
  const result: string[] = []
  let length = 0
  for (const skill of skillTokens(values.join(','))) {
    const next = length + (length ? 2 : 0) + skill.length
    if (next > 1000) {
      flags.add('Check skills length')
      break
    }
    result.push(skill)
    length = next
  }
  return result.join(', ') || null
}

export function matches(raw: string | null, criteria: string[]) {
  const list = new Set(skillTokens(raw).map((x) => x.toLowerCase()))
  return criteria.filter((x) => list.has(x.toLowerCase()))
}

/**
 * Comparação simples de versões. Suporta formatos como `1.2.3`, `v1.2.3`,
 * `2026.12.06.1` e `1.2.3-beta`. Devolve <0, 0 ou >0.
 */
export function compareVersions(a: string, b: string): number {
  const left = tokenize(a)
  const right = tokenize(b)
  const length = Math.max(left.length, right.length)

  for (let index = 0; index < length; index += 1) {
    const current = left[index] ?? 0
    const other = right[index] ?? 0

    if (typeof current === 'number' && typeof other === 'number') {
      if (current !== other) return current - other
      continue
    }

    const currentText = String(current)
    const otherText = String(other)
    if (currentText !== otherText) return currentText < otherText ? -1 : 1
  }

  return 0
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0
}

function tokenize(value: string): Array<string | number> {
  const matches = value.trim().replace(/^v/i, '').match(/\d+|[a-zA-Z]+/g)
  if (!matches) return []

  return matches.map((token) => (/^\d+$/.test(token) ? Number(token) : token.toLowerCase()))
}

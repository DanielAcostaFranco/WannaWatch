// Tiny auto-escaping template tag. Interpolated values are escaped unless wrapped in raw()
// or produced by another html`` call, so TMDB text can never inject markup.
class Raw {
  constructor(value) { this.value = value }
  toString() { return this.value }
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => entities[char])
export const raw = value => new Raw(String(value ?? ''))

function serialize(value) {
  if (value === null || value === undefined || value === false) return ''
  if (value instanceof Raw) return value.value
  if (Array.isArray(value)) return value.map(serialize).join('')
  return escape(value)
}

export function html(strings, ...values) {
  let out = strings[0]
  values.forEach((value, index) => { out += serialize(value) + strings[index + 1] })
  return new Raw(out)
}

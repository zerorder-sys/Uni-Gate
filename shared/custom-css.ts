// A deliberately small presentation language. Selectors are mapped to public
// components, and values cannot contain URLs, CSS functions, escapes or at-rules.
const selectors = ['.portal-title', '.tagline', '.welcome', '.reader-body', '.public-footer'];
const properties = /^(color|background-color|font-style|font-weight|text-align|text-decoration|letter-spacing|line-height|border-color)$/;
export function scopeCss(input: string): string {
  let remaining = input.trim();
  const output: string[] = [];
  while (remaining) {
    const match = /^(\.[\w-]+)\s*\{([^{}]{1,640})\}\s*/.exec(remaining);
    if (!match || !selectors.includes(match[1])) throw new Error('Unsupported public CSS selector.');
    const declarations = match[2].split(';').map(s => s.trim()).filter(Boolean);
    for (const d of declarations) {
      const [property, value, extra] = d.split(':').map(s => s.trim());
      if (extra !== undefined || !properties.test(property) || !/^(#[a-f\d]{3,8}|[a-z-]{1,24}|-?\d{1,3}(?:\.\d{1,3})?(?:em|px|%)?)$/i.test(value ?? '')) throw new Error('Unsupported public CSS declaration.');
    }
    output.push(`.public-presentation ${match[1]}{${declarations.join(';')}}`);
    remaining = remaining.slice(match[0].length);
  }
  return output.join('\n');
}

// A string as a RegExp source that matches it and nothing else: every RegExp special character, the backslash too, is
// escaped. For the repo checks and tests that build a pattern from a name or a value (an icon name, a colour).
export const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

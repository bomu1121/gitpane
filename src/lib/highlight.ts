export type TokenClass = 'plain' | 'com' | 'str' | 'num' | 'kw' | 'fn' | 'tag' | 'attr' | 'punc'

export interface Token {
  text: string
  cls: TokenClass
}

const JS_KEYWORDS = new Set(
  'as async await break case catch class const continue debugger default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of override private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while with yield'.split(
    ' ',
  ),
)

const RUST_KEYWORDS = new Set(
  'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self static struct super trait true type unsafe use where while'.split(
    ' ',
  ),
)

const PY_KEYWORDS = new Set(
  'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield'.split(
    ' ',
  ),
)

const GO_KEYWORDS = new Set(
  'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var'.split(
    ' ',
  ),
)

const JAVA_KEYWORDS = new Set(
  'abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static strictfp super switch synchronized this throw throws transient try volatile while true false null var record'.split(
    ' ',
  ),
)

const SHELL_KEYWORDS = new Set(
  'if then else elif fi for while do done case esac function in select until time coproc return exit export local readonly declare typeset unset shift source alias echo cd pwd'.split(
    ' ',
  ),
)

const CODE_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|(\b\d[\w.]*\b)|([A-Za-z_$][\w$]*)|([^\w\s]+)/g

const HASH_RE =
  /(#[^\n]*)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|(\b\d[\w.]*\b)|([A-Za-z_$][\w$]*)|([^\w\s]+)/g

const CSS_RE =
  /(\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(#[0-9a-fA-F]{3,8}\b|-?\b\d*\.?\d+(?:[a-z%]+)?\b)|(@[\w-]+)|([.#][\w-]+|::?[\w-]+)|(--[\w-]+|[\w-]+)(?=\s*:)|([{}();:,])/g

const MARKUP_RE =
  /(<!--[\s\S]*?-->)|(<\/?)([\w-]+)|(\/?>)|([\w:@.#-]+)(?=\s*=)|("(?:[^"]*)"|'(?:[^']*)')|(\{\{[\s\S]*?\}\})/g

const JSON_RE = /("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(true|false|null)|([{}\[\],:])/g

const MD_INLINE_RE = /(`[^`]*`)|(\*\*[^*]+\*\*|__[^_]+__)|(\[[^\]]*\]\([^)]*\))/g

const PLAIN: Token[] = []

function codeTokens(text: string, keywords: Set<string>, hashComments: boolean): Token[] {
  const re = hashComments ? HASH_RE : CODE_RE
  re.lastIndex = 0
  const out: Token[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), cls: 'plain' })
    let cls: TokenClass = 'plain'
    if (match[1]) cls = 'com'
    else if (match[2]) cls = 'str'
    else if (match[3]) cls = 'num'
    else if (match[4]) {
      const word = match[4]
      cls = keywords.has(word) ? 'kw' : /^\s*\(/.test(text.slice(re.lastIndex)) ? 'fn' : 'plain'
    } else if (match[5]) {
      cls = 'punc'
    }
    out.push({ text: match[0], cls })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), cls: 'plain' })
  return out
}

function cssTokens(text: string): Token[] {
  CSS_RE.lastIndex = 0
  const out: Token[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = CSS_RE.exec(text))) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), cls: 'plain' })
    let cls: TokenClass = 'plain'
    if (match[1]) cls = 'com'
    else if (match[2]) cls = 'str'
    else if (match[3]) cls = 'num'
    else if (match[4]) cls = 'kw'
    else if (match[5]) cls = 'tag'
    else if (match[6]) cls = 'attr'
    else if (match[7]) cls = 'punc'
    out.push({ text: match[0], cls })
    last = CSS_RE.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), cls: 'plain' })
  return out
}

function markupTokens(text: string): Token[] {
  MARKUP_RE.lastIndex = 0
  const out: Token[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = MARKUP_RE.exec(text))) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), cls: 'plain' })
    let cls: TokenClass = 'plain'
    if (match[1]) cls = 'com'
    else if (match[2]) cls = 'punc'
    else if (match[3]) cls = 'tag'
    else if (match[4]) cls = 'punc'
    else if (match[5]) cls = 'attr'
    else if (match[6]) cls = 'str'
    else if (match[7]) cls = 'kw'
    out.push({ text: match[0], cls })
    last = MARKUP_RE.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), cls: 'plain' })
  return out
}

function jsonTokens(text: string): Token[] {
  JSON_RE.lastIndex = 0
  const out: Token[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = JSON_RE.exec(text))) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), cls: 'plain' })
    let cls: TokenClass = 'plain'
    if (match[1]) cls = 'attr'
    else if (match[2]) cls = 'str'
    else if (match[3]) cls = 'num'
    else if (match[4]) cls = 'kw'
    else if (match[5]) cls = 'punc'
    out.push({ text: match[0], cls })
    last = JSON_RE.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), cls: 'plain' })
  return out
}

function mdTokens(text: string): Token[] {
  if (/^\s*(```|~~~)/.test(text)) return [{ text, cls: 'com' }]
  if (/^\s*#{1,6}\s/.test(text)) return [{ text, cls: 'kw' }]
  if (/^\s*>/.test(text)) return [{ text, cls: 'com' }]
  MD_INLINE_RE.lastIndex = 0
  const out: Token[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = MD_INLINE_RE.exec(text))) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), cls: 'plain' })
    const cls: TokenClass = match[1] ? 'str' : match[2] ? 'kw' : 'fn'
    out.push({ text: match[0], cls })
    last = MD_INLINE_RE.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), cls: 'plain' })
  return out
}

export function highlight(text: string, lang: string): Token[] {
  if (!text) return PLAIN
  switch (lang) {
    case 'css':
      return cssTokens(text)
    case 'html':
    case 'vue':
      return markupTokens(text)
    case 'json':
      return jsonTokens(text)
    case 'md':
      return mdTokens(text)
    case 'rust':
      return codeTokens(text, RUST_KEYWORDS, false)
    case 'python':
    case 'ruby':
    case 'yaml':
    case 'toml':
      return codeTokens(text, PY_KEYWORDS, true)
    case 'shell':
      return codeTokens(text, SHELL_KEYWORDS, true)
    case 'go':
      return codeTokens(text, GO_KEYWORDS, false)
    case 'java':
    case 'kotlin':
    case 'csharp':
      return codeTokens(text, JAVA_KEYWORDS, false)
    case 'js':
    case 'ts':
      return codeTokens(text, JS_KEYWORDS, false)
    default:
      return [{ text, cls: 'plain' }]
  }
}

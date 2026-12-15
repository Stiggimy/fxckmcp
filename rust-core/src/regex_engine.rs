//! Linear-time Thompson NFA regex engine and linear-time glob matcher.
//!
//! Guaranteed O(n * m) time complexity on all inputs — 100% immune to ReDoS
//! catastrophic backtracking (e.g. `(a+)+$` on 100-char strings finishes in microseconds).

#[derive(Debug, Clone)]
enum Inst {
    Char(char),
    Any, // any char except '\n'
    Class { negated: bool, ranges: Vec<(char, char)> },
    StartAnchor,
    EndAnchor,
    WordBoundary(bool), // true = \b, false = \B
    Split(usize, usize),
    Jump(usize),
    Match,
}

#[derive(Debug, Clone)]
pub struct Regex {
    prog: Vec<Inst>,
    case_insensitive: bool,
    /// Leading literal substring (if any) used as an O(n) SIMD-friendly pre-filter before NFA simulation.
    literal_prefix: Option<String>,
}

/// Reusable scratch buffers for zero-allocation regex matching across lines in a worker thread.
#[derive(Default)]
pub struct RegexScratch {
    chars: Vec<char>,
    curr: Vec<usize>,
    next: Vec<usize>,
    seen_curr: Vec<u32>,
    seen_next: Vec<u32>,
    stack: Vec<usize>,
    gen_id: u32,
}

#[derive(Debug, Clone)]
enum Ast {
    Empty,
    Char(char),
    Any,
    Class { negated: bool, ranges: Vec<(char, char)> },
    StartAnchor,
    EndAnchor,
    WordBoundary(bool),
    Concat(Vec<Ast>),
    Alt(Vec<Ast>),
    Repeat {
        node: Box<Ast>,
        min: usize,
        max: Option<usize>,
    },
}

fn extract_literal_prefix(ast: &Ast, case_insensitive: bool) -> Option<String> {
    let mut out = String::new();
    match ast {
        Ast::Char(c) => {
            if case_insensitive {
                if c.is_ascii() {
                    out.push(c.to_ascii_lowercase());
                } else {
                    return None;
                }
            } else {
                out.push(*c);
            }
        }
        Ast::Concat(items) => {
            for item in items {
                match item {
                    Ast::StartAnchor => {
                        if !out.is_empty() {
                            break;
                        }
                    }
                    Ast::Char(c) => {
                        if case_insensitive {
                            if c.is_ascii() {
                                out.push(c.to_ascii_lowercase());
                            } else {
                                break;
                            }
                        } else {
                            out.push(*c);
                        }
                    }
                    _ => break,
                }
            }
        }
        _ => {}
    }
    if out.len() >= 2 {
        Some(out)
    } else {
        None
    }
}

impl Regex {
    pub fn compile(pattern: &str, case_insensitive: bool) -> Result<Self, String> {
        if pattern.len() > 1024 {
            return Err("regex pattern too long (max 1024 bytes)".into());
        }
        let chars: Vec<char> = pattern.chars().collect();
        let mut parser = RegexParser { chars, pos: 0 };
        let ast = parser.parse_alt()?;
        if parser.pos < parser.chars.len() {
            return Err(format!("unexpected '{}' at position {}", parser.chars[parser.pos], parser.pos));
        }
        let literal_prefix = extract_literal_prefix(&ast, case_insensitive);
        let mut prog = Vec::with_capacity(64);
        compile_ast(&ast, &mut prog, case_insensitive)?;
        prog.push(Inst::Match);
        if prog.len() > 4096 {
            return Err("compiled regex too complex (max 4096 instructions)".into());
        }
        Ok(Self {
            prog,
            case_insensitive,
            literal_prefix,
        })
    }

    /// Returns true if the regex matches anywhere in `text` (single-line semantics).
    #[cfg(test)]
    pub fn is_match(&self, text: &str) -> bool {
        let mut scratch = RegexScratch::default();
        self.is_match_with_scratch(text, &mut scratch)
    }

    /// Zero-allocation match using caller-owned reusable scratch buffers.
    pub fn is_match_with_scratch(&self, text: &str, scratch: &mut RegexScratch) -> bool {
        if let Some(ref pfx) = self.literal_prefix {
            if !self.case_insensitive {
                if !text.contains(pfx.as_str()) {
                    return false;
                }
            } else if text.is_ascii() {
                let pfx_bytes = pfx.as_bytes();
                let tb = text.as_bytes();
                if tb.len() < pfx_bytes.len()
                    || !tb
                        .windows(pfx_bytes.len())
                        .any(|w| w.iter().zip(pfx_bytes).all(|(a, b)| a.to_ascii_lowercase() == *b))
                {
                    return false;
                }
            }
        }

        scratch.chars.clear();
        if self.case_insensitive {
            if text.is_ascii() {
                scratch.chars.extend(text.bytes().map(|b| b.to_ascii_lowercase() as char));
            } else {
                scratch.chars.extend(text.chars().flat_map(|c| c.to_lowercase()));
            }
        } else {
            scratch.chars.extend(text.chars());
        }

        let n = self.prog.len();
        if scratch.seen_curr.len() < n {
            scratch.seen_curr.resize(n, 0);
            scratch.seen_next.resize(n, 0);
        }
        scratch.curr.clear();
        scratch.next.clear();

        let len = scratch.chars.len();
        let mut gen_id = scratch.gen_id;

        for pos in 0..=len {
            gen_id = gen_id.wrapping_add(1);
            if gen_id == 0 {
                scratch.seen_curr[..n].fill(0);
                scratch.seen_next[..n].fill(0);
                gen_id = 1;
            }
            add_state(
                &self.prog,
                0,
                &scratch.chars,
                pos,
                &mut scratch.curr,
                &mut scratch.seen_curr,
                &mut scratch.stack,
                gen_id,
            );

            for &pc in &scratch.curr {
                if matches!(self.prog[pc], Inst::Match) {
                    scratch.gen_id = gen_id;
                    return true;
                }
            }
            if pos == len {
                break;
            }
            let ch = scratch.chars[pos];
            scratch.next.clear();
            let mut next_gen = gen_id.wrapping_add(1);
            if next_gen == 0 {
                scratch.seen_next[..n].fill(0);
                next_gen = 1;
            }
            for i in 0..scratch.curr.len() {
                let pc = scratch.curr[i];
                let matched = match &self.prog[pc] {
                    Inst::Char(c) => ch == *c,
                    Inst::Any => ch != '\n',
                    Inst::Class { negated, ranges } => {
                        let in_set = ranges.iter().any(|&(lo, hi)| ch >= lo && ch <= hi);
                        if *negated { !in_set } else { in_set }
                    }
                    _ => false,
                };
                if matched {
                    add_state(
                        &self.prog,
                        pc + 1,
                        &scratch.chars,
                        pos + 1,
                        &mut scratch.next,
                        &mut scratch.seen_next,
                        &mut scratch.stack,
                        next_gen,
                    );
                }
            }
            std::mem::swap(&mut scratch.curr, &mut scratch.next);
            std::mem::swap(&mut scratch.seen_curr, &mut scratch.seen_next);
            gen_id = next_gen;
        }
        scratch.gen_id = gen_id;
        false
    }
}

fn is_word_char(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

fn at_word_boundary(chars: &[char], pos: usize) -> bool {
    let left = pos > 0 && is_word_char(chars[pos - 1]);
    let right = pos < chars.len() && is_word_char(chars[pos]);
    left != right
}

#[allow(clippy::too_many_arguments)]
fn add_state(
    prog: &[Inst],
    start_pc: usize,
    chars: &[char],
    pos: usize,
    list: &mut Vec<usize>,
    seen: &mut [u32],
    stack: &mut Vec<usize>,
    gen_id: u32,
) {
    stack.clear();
    stack.push(start_pc);
    while let Some(pc) = stack.pop() {
        if pc >= prog.len() || seen[pc] == gen_id {
            continue;
        }
        seen[pc] = gen_id;
        match prog[pc] {
            Inst::Jump(target) => stack.push(target),
            Inst::Split(a, b) => {
                stack.push(b);
                stack.push(a);
            }
            Inst::StartAnchor => {
                if pos == 0 {
                    stack.push(pc + 1);
                }
            }
            Inst::EndAnchor => {
                if pos == chars.len() {
                    stack.push(pc + 1);
                }
            }
            Inst::WordBoundary(want_boundary) => {
                if at_word_boundary(chars, pos) == want_boundary {
                    stack.push(pc + 1);
                }
            }
            _ => list.push(pc),
        }
    }
}

struct RegexParser {
    chars: Vec<char>,
    pos: usize,
}

impl RegexParser {
    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }

    fn parse_alt(&mut self) -> Result<Ast, String> {
        let mut branches = vec![self.parse_concat()?];
        while self.peek() == Some('|') {
            self.pos += 1;
            branches.push(self.parse_concat()?);
        }
        if branches.len() == 1 {
            Ok(branches.pop().unwrap())
        } else {
            Ok(Ast::Alt(branches))
        }
    }

    fn parse_concat(&mut self) -> Result<Ast, String> {
        let mut items = Vec::new();
        while let Some(ch) = self.peek() {
            if ch == '|' || ch == ')' {
                break;
            }
            items.push(self.parse_quantified()?);
        }
        match items.len() {
            0 => Ok(Ast::Empty),
            1 => Ok(items.pop().unwrap()),
            _ => Ok(Ast::Concat(items)),
        }
    }

    fn parse_quantified(&mut self) -> Result<Ast, String> {
        let mut node = self.parse_atom()?;
        while let Some(ch) = self.peek() {
            let (min, max) = match ch {
                '*' => {
                    self.pos += 1;
                    (0, None)
                }
                '+' => {
                    self.pos += 1;
                    (1, None)
                }
                '?' => {
                    self.pos += 1;
                    (0, Some(1))
                }
                '{' => {
                    if let Some(bounds) = self.try_parse_braces() {
                        bounds
                    } else {
                        break;
                    }
                }
                _ => break,
            };
            // Optional lazy modifier '?' (same match existence in NFA)
            if self.peek() == Some('?') {
                self.pos += 1;
            }
            node = Ast::Repeat {
                node: Box::new(node),
                min,
                max,
            };
        }
        Ok(node)
    }

    fn try_parse_braces(&mut self) -> Option<(usize, Option<usize>)> {
        let save = self.pos;
        self.pos += 1; // '{'
        let min = self.parse_uint()?;
        if min > 64 {
            self.pos = save;
            return None;
        }
        match self.peek() {
            Some('}') => {
                self.pos += 1;
                Some((min, Some(min)))
            }
            Some(',') => {
                self.pos += 1;
                if self.peek() == Some('}') {
                    self.pos += 1;
                    Some((min, None))
                } else {
                    let max = self.parse_uint()?;
                    if self.peek() == Some('}') && max >= min && max <= 64 {
                        self.pos += 1;
                        Some((min, Some(max)))
                    } else {
                        self.pos = save;
                        None
                    }
                }
            }
            _ => {
                self.pos = save;
                None
            }
        }
    }

    fn parse_uint(&mut self) -> Option<usize> {
        let start = self.pos;
        while matches!(self.peek(), Some('0'..='9')) {
            self.pos += 1;
        }
        if self.pos == start {
            return None;
        }
        let s: String = self.chars[start..self.pos].iter().collect();
        s.parse().ok()
    }

    fn parse_atom(&mut self) -> Result<Ast, String> {
        let ch = self.peek().ok_or_else(|| "unexpected end of regex".to_string())?;
        self.pos += 1;
        match ch {
            '.' => Ok(Ast::Any),
            '^' => Ok(Ast::StartAnchor),
            '$' => Ok(Ast::EndAnchor),
            '(' => {
                // Support non-capturing (?:...)
                if self.peek() == Some('?') && self.chars.get(self.pos + 1) == Some(&':') {
                    self.pos += 2;
                }
                let inner = self.parse_alt()?;
                if self.peek() != Some(')') {
                    return Err("unclosed '(' in regex".into());
                }
                self.pos += 1;
                Ok(inner)
            }
            '[' => self.parse_class(),
            '\\' => self.parse_escape(),
            '*' | '+' | '?' => Err(format!("nothing to repeat before '{}'", ch)),
            c => Ok(Ast::Char(c)),
        }
    }

    fn parse_escape(&mut self) -> Result<Ast, String> {
        let ch = self.peek().ok_or_else(|| "trailing '\\' in regex".to_string())?;
        self.pos += 1;
        match ch {
            'd' => Ok(Ast::Class { negated: false, ranges: vec![('0', '9')] }),
            'D' => Ok(Ast::Class { negated: true, ranges: vec![('0', '9')] }),
            'w' => Ok(Ast::Class {
                negated: false,
                ranges: vec![('0', '9'), ('A', 'Z'), ('_', '_'), ('a', 'z')],
            }),
            'W' => Ok(Ast::Class {
                negated: true,
                ranges: vec![('0', '9'), ('A', 'Z'), ('_', '_'), ('a', 'z')],
            }),
            's' => Ok(Ast::Class {
                negated: false,
                ranges: vec![(' ', ' '), ('\t', '\t'), ('\n', '\n'), ('\r', '\r'), ('\x0c', '\x0c')],
            }),
            'S' => Ok(Ast::Class {
                negated: true,
                ranges: vec![(' ', ' '), ('\t', '\t'), ('\n', '\n'), ('\r', '\r'), ('\x0c', '\x0c')],
            }),
            'b' => Ok(Ast::WordBoundary(true)),
            'B' => Ok(Ast::WordBoundary(false)),
            'n' => Ok(Ast::Char('\n')),
            'r' => Ok(Ast::Char('\r')),
            't' => Ok(Ast::Char('\t')),
            c => Ok(Ast::Char(c)),
        }
    }

    fn parse_class(&mut self) -> Result<Ast, String> {
        let negated = if self.peek() == Some('^') {
            self.pos += 1;
            true
        } else {
            false
        };
        let mut ranges = Vec::new();
        let mut first = true;
        while let Some(ch) = self.peek() {
            if ch == ']' && !first {
                self.pos += 1;
                return Ok(Ast::Class { negated, ranges });
            }
            first = false;
            self.pos += 1;
            let c = if ch == '\\' {
                let esc = self.peek().ok_or_else(|| "unterminated escape in class".to_string())?;
                self.pos += 1;
                match esc {
                    'd' => { ranges.push(('0', '9')); continue; }
                    'w' => { ranges.extend([('0', '9'), ('A', 'Z'), ('_', '_'), ('a', 'z')]); continue; }
                    's' => { ranges.extend([(' ', ' '), ('\t', '\t'), ('\n', '\n'), ('\r', '\r')]); continue; }
                    'n' => '\n',
                    'r' => '\r',
                    't' => '\t',
                    other => other,
                }
            } else {
                ch
            };
            if self.peek() == Some('-') && self.chars.get(self.pos + 1).is_some_and(|&n| n != ']') {
                self.pos += 1; // '-'
                let end = self.peek().unwrap();
                self.pos += 1;
                let end = if end == '\\' {
                    let esc = self.peek().ok_or_else(|| "unterminated escape in range".to_string())?;
                    self.pos += 1;
                    esc
                } else {
                    end
                };
                if c <= end {
                    ranges.push((c, end));
                } else {
                    ranges.push((end, c));
                }
            } else {
                ranges.push((c, c));
            }
        }
        Err("unclosed '[' in regex".into())
    }
}

fn compile_ast(ast: &Ast, prog: &mut Vec<Inst>, ci: bool) -> Result<(), String> {
    if prog.len() > 4096 {
        return Err("compiled regex too complex".into());
    }
    match ast {
        Ast::Empty => {}
        Ast::Char(c) => {
            if ci {
                for lc in c.to_lowercase() {
                    prog.push(Inst::Char(lc));
                }
            } else {
                prog.push(Inst::Char(*c));
            }
        }
        Ast::Any => prog.push(Inst::Any),
        Ast::StartAnchor => prog.push(Inst::StartAnchor),
        Ast::EndAnchor => prog.push(Inst::EndAnchor),
        Ast::WordBoundary(b) => prog.push(Inst::WordBoundary(*b)),
        Ast::Class { negated, ranges } => {
            let mut out_ranges = Vec::with_capacity(ranges.len() * 2);
            for &(lo, hi) in ranges {
                if ci {
                    let lo_l = lo.to_lowercase().next().unwrap_or(lo);
                    let hi_l = hi.to_lowercase().next().unwrap_or(hi);
                    if lo_l <= hi_l {
                        out_ranges.push((lo_l, hi_l));
                    } else {
                        out_ranges.push((lo, hi));
                    }
                    // Also handle ASCII ranges crossing case boundaries
                    if lo <= 'Z' && hi >= 'A' {
                        let a = lo.max('A').to_ascii_lowercase();
                        let b = hi.min('Z').to_ascii_lowercase();
                        out_ranges.push((a, b));
                    }
                } else {
                    out_ranges.push((lo, hi));
                }
            }
            prog.push(Inst::Class {
                negated: *negated,
                ranges: out_ranges,
            });
        }
        Ast::Concat(items) => {
            for item in items {
                compile_ast(item, prog, ci)?;
            }
        }
        Ast::Alt(branches) => {
            let mut jumps_to_end = Vec::with_capacity(branches.len());
            for (i, branch) in branches.iter().enumerate() {
                if i + 1 < branches.len() {
                    let split_pos = prog.len();
                    prog.push(Inst::Split(0, 0));
                    let left_start = prog.len();
                    compile_ast(branch, prog, ci)?;
                    let jmp_pos = prog.len();
                    prog.push(Inst::Jump(0));
                    jumps_to_end.push(jmp_pos);
                    let right_start = prog.len();
                    prog[split_pos] = Inst::Split(left_start, right_start);
                } else {
                    compile_ast(branch, prog, ci)?;
                }
            }
            let end = prog.len();
            for j in jumps_to_end {
                prog[j] = Inst::Jump(end);
            }
        }
        Ast::Repeat { node, min, max } => {
            for _ in 0..*min {
                compile_ast(node, prog, ci)?;
            }
            match max {
                None => {
                    let split_pos = prog.len();
                    prog.push(Inst::Split(0, 0));
                    let body_start = prog.len();
                    compile_ast(node, prog, ci)?;
                    prog.push(Inst::Jump(split_pos));
                    let after = prog.len();
                    prog[split_pos] = Inst::Split(body_start, after);
                }
                Some(m) => {
                    for _ in *min..*m {
                        let split_pos = prog.len();
                        prog.push(Inst::Split(0, 0));
                        let body_start = prog.len();
                        compile_ast(node, prog, ci)?;
                        let after = prog.len();
                        prog[split_pos] = Inst::Split(body_start, after);
                    }
                }
            }
        }
    }
    Ok(())
}

/// Linear-time case-insensitive glob matcher (`*`, `**`, `?`).
/// Guaranteed O(n * m) — 100% immune to catastrophic backtracking.
pub fn glob_match(pattern: &str, text: &str) -> bool {
    let raw = pattern.trim().replace('\\', "/");
    if raw.is_empty() {
        return true;
    }
    let has_slash = raw.contains('/');
    let p_str = if has_slash {
        raw.to_ascii_lowercase()
    } else {
        format!("**/{}", raw.to_ascii_lowercase())
    };
    let t_str = text.replace('\\', "/").to_ascii_lowercase();
    let p: Vec<char> = p_str.chars().collect();
    let t: Vec<char> = t_str.chars().collect();
    // Collapse consecutive '*' beyond '**'
    let mut tokens: Vec<GlobTok> = Vec::with_capacity(p.len());
    let mut i = 0;
    while i < p.len() {
        if p[i] == '*' {
            if i + 1 < p.len() && p[i + 1] == '*' {
                while i < p.len() && p[i] == '*' {
                    i += 1;
                }
                let trailing_slash = i < p.len() && p[i] == '/';
                if trailing_slash {
                    i += 1;
                    if !matches!(tokens.last(), Some(GlobTok::LeadingDir)) {
                        tokens.push(GlobTok::LeadingDir);
                    }
                } else if !matches!(tokens.last(), Some(GlobTok::DoubleStar)) {
                    tokens.push(GlobTok::DoubleStar);
                }
            } else {
                i += 1;
                if !matches!(tokens.last(), Some(GlobTok::Star | GlobTok::DoubleStar)) {
                    tokens.push(GlobTok::Star);
                }
            }
        } else if p[i] == '?' {
            tokens.push(GlobTok::AnyNonSlash);
            i += 1;
        } else {
            tokens.push(GlobTok::Lit(p[i]));
            i += 1;
        }
    }

    let m = tokens.len();
    let n = t.len();
    let mut dp = vec![false; n + 1];
    let mut next_dp = vec![false; n + 1];
    dp[0] = true;

    for tok in &tokens {
        next_dp.fill(false);
        match *tok {
            GlobTok::LeadingDir => {
                // Matches empty prefix OR any prefix ending with '/'
                for j in 0..=n {
                    if dp[j] {
                        next_dp[j] = true;
                        for k in j..n {
                            if t[k] == '/' {
                                next_dp[k + 1] = true;
                            }
                        }
                    }
                }
            }
            GlobTok::DoubleStar => {
                let mut seen = false;
                for j in 0..=n {
                    if dp[j] {
                        seen = true;
                    }
                    next_dp[j] = seen;
                }
            }
            GlobTok::Star => {
                let mut active = false;
                for j in 0..=n {
                    if dp[j] {
                        active = true;
                    }
                    if active {
                        next_dp[j] = true;
                    }
                    if j < n && t[j] == '/' {
                        active = false;
                    }
                }
            }
            GlobTok::AnyNonSlash => {
                for j in 0..n {
                    if dp[j] && t[j] != '/' {
                        next_dp[j + 1] = true;
                    }
                }
            }
            GlobTok::Lit(c) => {
                for j in 0..n {
                    if dp[j] && t[j] == c {
                        next_dp[j + 1] = true;
                    }
                }
            }
        }
        std::mem::swap(&mut dp, &mut next_dp);
    }
    let _ = m;
    dp[n]
}

#[derive(Debug, Clone, Copy)]
enum GlobTok {
    LeadingDir,
    DoubleStar,
    Star,
    AnyNonSlash,
    Lit(char),
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn redos_immune_linear_time() {
        let re = Regex::compile("(a+)+$", false).unwrap();
        let evil = format!("{}!", "a".repeat(200));
        let t0 = Instant::now();
        assert!(!re.is_match(&evil));
        assert!(t0.elapsed().as_millis() < 50, "ReDoS protection failed");
    }

    #[test]
    fn regex_features() {
        let re = Regex::compile(r"\bfunction\s+[a-z_]\w*\(", true).unwrap();
        assert!(re.is_match("async FUNCTION my_helper(x) {"));
        assert!(!re.is_match("myfunction helper("));
    }

    #[test]
    fn glob_patterns_and_safety() {
        assert!(glob_match("*.js", "src/utils/foo.js"));
        assert!(glob_match("*.js", "server.js"));
        assert!(!glob_match("*.js", "server.json"));
        assert!(glob_match("src/**/*.ts", "src/a/b/c.ts"));
        assert!(glob_match("src/**/*.ts", "src/index.ts"));
        assert!(glob_match("src/**/foo.ts", "src/foo.ts"));
        assert!(glob_match("src/**/foo.ts", "src/a/b/foo.ts"));
        assert!(!glob_match("src/**/foo.ts", "src/barfoo.ts"));
        assert!(!glob_match("src/*.ts", "src/a/b.ts"));
        let evil_glob = "*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*b";
        let t0 = Instant::now();
        assert!(!glob_match(evil_glob, &"a".repeat(200)));
        assert!(t0.elapsed().as_millis() < 20);
    }
}

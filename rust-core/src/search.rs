//! Parallel multi-threaded file search engine (ripgrep-style) with linear-time regex.

use crate::json::{obj, Json};
use crate::regex_engine::{glob_match, Regex, RegexScratch};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    ".next",
    "dist",
    "build",
    "target",
    "__pycache__",
    ".venv",
    "venv",
];

pub fn should_skip_dir(name: &str) -> bool {
    SKIP_DIRS.contains(&name)
}

pub fn walk_files(root: &Path, max_files: usize, max_depth: usize) -> Vec<PathBuf> {
    let mut out = Vec::with_capacity(256);
    fn recurse(dir: &Path, out: &mut Vec<PathBuf>, depth: usize, max_files: usize, max_depth: usize) {
        if depth > max_depth || out.len() >= max_files {
            return;
        }
        let Ok(entries) = fs::read_dir(dir) else { return };
        let mut items: Vec<_> = entries.flatten().collect();
        items.sort_by_key(|e| e.file_name());
        for entry in items {
            if out.len() >= max_files {
                break;
            }
            let Ok(ft) = entry.file_type() else { continue };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                if let Some(name) = entry.file_name().to_str() {
                    if should_skip_dir(name) {
                        continue;
                    }
                }
                recurse(&entry.path(), out, depth + 1, max_files, max_depth);
            } else if ft.is_file() {
                out.push(entry.path());
            }
        }
    }
    if root.is_file() {
        out.push(root.to_path_buf());
    } else {
        recurse(root, &mut out, 0, max_files, max_depth);
    }
    out
}

pub struct SearchParams {
    pub root: PathBuf,
    pub rel_base: PathBuf,
    pub query: String,
    pub regex: bool,
    pub case_insensitive: bool,
    pub file_pattern: Option<String>,
    pub context_lines: usize,
    pub max_results: usize,
    pub offset: usize,
}

enum Matcher {
    Literal(String),
    LiteralCi(String),
    Re(Regex),
}

impl Matcher {
    fn is_match(&self, line: &str, scratch: &mut RegexScratch) -> bool {
        match self {
            Matcher::Literal(q) => line.contains(q.as_str()),
            Matcher::LiteralCi(q_low) => line.to_ascii_lowercase().contains(q_low.as_str()),
            Matcher::Re(re) => re.is_match_with_scratch(line, scratch),
        }
    }
}

pub fn run_search(params: &SearchParams) -> Result<Json, String> {
    if params.query.is_empty() {
        return Err("query must be a non-empty string".into());
    }
    let matcher = if params.regex {
        Matcher::Re(Regex::compile(&params.query, params.case_insensitive)?)
    } else if params.case_insensitive {
        Matcher::LiteralCi(params.query.to_ascii_lowercase())
    } else {
        Matcher::Literal(params.query.clone())
    };

    let all_files = walk_files(&params.root, 20_000, 14);
    let files: Vec<(PathBuf, String)> = all_files
        .into_iter()
        .filter_map(|p| {
            let rel = p
                .strip_prefix(&params.rel_base)
                .unwrap_or(&p)
                .to_string_lossy()
                .replace('\\', "/");
            if let Some(ref pat) = params.file_pattern {
                if !glob_match(pat, &rel) {
                    return None;
                }
            }
            Some((p, rel))
        })
        .collect();

    let total_files_scanned = files.len();
    let hard_cap = (params.offset + params.max_results).min(5000);
    let scan_cap = hard_cap.saturating_add(1);
    let match_count = AtomicUsize::new(0);
    let results: Mutex<Vec<(usize, Vec<String>)>> = Mutex::new(Vec::new());

    let num_threads = std::thread::available_parallelism()
        .map(|n| n.get().min(8))
        .unwrap_or(4)
        .min(files.len().max(1));

    let next_idx = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..num_threads {
            s.spawn(|| {
                let mut scratch = RegexScratch::default();
                loop {
                    if match_count.load(Ordering::Relaxed) >= scan_cap {
                        break;
                    }
                    let idx = next_idx.fetch_add(1, Ordering::Relaxed);
                    if idx >= files.len() {
                        break;
                    }
                    let (ref abs, ref rel) = files[idx];
                    let Ok(meta) = fs::metadata(abs) else { continue };
                    if meta.len() > 4 * 1024 * 1024 {
                        continue;
                    }
                    let Ok(bytes) = fs::read(abs) else { continue };
                    // Binary check on first 8KB
                    let check_len = bytes.len().min(8192);
                    if bytes[..check_len].contains(&0) {
                        continue;
                    }
                    let text = String::from_utf8_lossy(&bytes);
                    let lines: Vec<&str> = text.split('\n').collect();
                    let mut matched_idx = Vec::new();
                    for (i, line) in lines.iter().enumerate() {
                        if matcher.is_match(line, &mut scratch) {
                            matched_idx.push(i);
                            let prev = match_count.fetch_add(1, Ordering::Relaxed);
                            if prev + 1 >= scan_cap {
                                break;
                            }
                        }
                    }
                if matched_idx.is_empty() {
                    continue;
                }
                let mut file_hits = Vec::new();
                if params.context_lines == 0 {
                    for i in matched_idx {
                        let trimmed = lines[i].trim();
                        let clipped: String = trimmed.chars().take(200).collect();
                        file_hits.push(format!("{}:{}: {}", rel, i + 1, clipped));
                    }
                } else {
                    let match_set: BTreeSet<usize> = matched_idx.iter().copied().collect();
                    let mut emitted: BTreeSet<usize> = BTreeSet::new();
                    let mut last_line: isize = -2;
                    for idx_m in matched_idx {
                        let start = idx_m.saturating_sub(params.context_lines);
                        let end = (idx_m + params.context_lines).min(lines.len() - 1);
                        if last_line >= 0 && (start as isize) > last_line + 1 {
                            file_hits.push("--".to_string());
                        }
                        for j in start..=end {
                            if !emitted.insert(j) {
                                continue;
                            }
                            let sep = if match_set.contains(&j) { ':' } else { '-' };
                            let clean = lines[j].trim_end_matches('\r');
                            let clipped: String = clean.chars().take(200).collect();
                            file_hits.push(format!("{}{}{}{} {}", rel, sep, j + 1, sep, clipped));
                            last_line = j as isize;
                        }
                    }
                }
                results.lock().unwrap().push((idx, file_hits));
                }
            });
        }
    });

    let mut ordered = results.into_inner().unwrap();
    ordered.sort_by_key(|(idx, _)| *idx);
    let mut flat: Vec<String> = Vec::new();
    for (_, chunk) in ordered {
        flat.extend(chunk);
    }
    let total_lines = flat.len();
    let sliced: Vec<Json> = flat
        .into_iter()
        .skip(params.offset)
        .take(params.max_results)
        .map(Json::Str)
        .collect();
    let has_more = params.offset + sliced.len() < total_lines;

    Ok(obj([
        ("lines", Json::Arr(sliced)),
        ("total_returned", Json::Num(total_lines as f64)),
        ("files_scanned", Json::Num(total_files_scanned as f64)),
        ("has_more", Json::Bool(has_more)),
    ]))
}

pub fn find_files(root: &Path, rel_base: &Path, pattern: &str, max_results: usize) -> Json {
    let files = walk_files(root, 25_000, 14);
    let mut matches = Vec::new();
    for f in files {
        let rel = f
            .strip_prefix(rel_base)
            .unwrap_or(&f)
            .to_string_lossy()
            .replace('\\', "/");
        if glob_match(pattern, &rel) {
            matches.push(Json::Str(rel));
            if matches.len() >= max_results {
                break;
            }
        }
    }
    obj([("files", Json::Arr(matches))])
}

pub fn build_tree(root: &Path, max_depth: usize, max_entries: usize) -> String {
    let mut lines = Vec::new();
    let mut count = 0usize;
    let mut truncated = false;

    fn walk(
        cur: &Path,
        prefix: &str,
        depth: usize,
        max_depth: usize,
        max_entries: usize,
        lines: &mut Vec<String>,
        count: &mut usize,
        truncated: &mut bool,
    ) {
        if depth > max_depth || *truncated {
            return;
        }
        let Ok(rd) = fs::read_dir(cur) else { return };
        let mut entries: Vec<(String, PathBuf, bool)> = Vec::new();
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_symlink() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            let is_dir = ft.is_dir();
            if is_dir && should_skip_dir(&name) {
                continue;
            }
            entries.push((name, e.path(), is_dir));
        }
        entries.sort_by(|a, b| match (a.2, b.2) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => a.0.to_ascii_lowercase().cmp(&b.0.to_ascii_lowercase()),
        });
        let len = entries.len();
        for (i, (name, full, is_dir)) in entries.into_iter().enumerate() {
            if *count >= max_entries {
                *truncated = true;
                return;
            }
            let is_last = i + 1 == len;
            let connector = if is_last { "└── " } else { "├── " };
            *count += 1;
            if is_dir {
                lines.push(format!("{}{}{}/", prefix, connector, name));
                if depth < max_depth {
                    let next_prefix = format!("{}{}", prefix, if is_last { "    " } else { "│   " });
                    walk(&full, &next_prefix, depth + 1, max_depth, max_entries, lines, count, truncated);
                }
            } else {
                let size_str = match fs::metadata(&full) {
                    Ok(m) => {
                        let sz = m.len();
                        if sz >= 1024 {
                            format!(" ({:.1} KB)", sz as f64 / 1024.0)
                        } else {
                            format!(" ({} B)", sz)
                        }
                    }
                    Err(_) => String::new(),
                };
                lines.push(format!("{}{}{}{}", prefix, connector, name, size_str));
            }
        }
    }

    walk(root, "", 1, max_depth, max_entries, &mut lines, &mut count, &mut truncated);
    if truncated {
        lines.push(format!("... (truncated at {} entries)", max_entries));
    }
    if lines.is_empty() {
        "(empty)".to_string()
    } else {
        lines.join("\n")
    }
}

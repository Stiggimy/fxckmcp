//! FxckMcp Rust Acceleration Core (`fxckmcp-core`).
//!
//! Runs either as a persistent NDJSON worker (`--worker`, sub-millisecond IPC)
//! or one-shot CLI (`--version`, `--ping`).

mod json;
mod ops;
mod regex_engine;
mod search;

use json::{obj, Json};
use std::io::{self, BufRead, Write};
use std::path::PathBuf;

const VERSION: &str = env!("CARGO_PKG_VERSION");

fn handle_request(req: &Json) -> Json {
    let id = req.get("id").cloned().unwrap_or(Json::Null);
    let op = req.get("op").and_then(|v| v.as_str()).unwrap_or("");
    let args = req.get("args").cloned().unwrap_or_else(|| obj([]));

    let result: Result<Json, String> = match op {
        "ping" => Ok(obj([
            ("ok", Json::Bool(true)),
            ("engine", Json::Str("fxckmcp-core".into())),
            ("version", Json::Str(VERSION.into())),
        ])),
        "search" => {
            let root = PathBuf::from(args.get("root").and_then(|v| v.as_str()).unwrap_or("."));
            let rel_base = PathBuf::from(
                args.get("rel_base")
                    .and_then(|v| v.as_str())
                    .unwrap_or_else(|| args.get("root").and_then(|v| v.as_str()).unwrap_or(".")),
            );
            let query = args
                .get("query")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let regex = args.get("regex").and_then(|v| v.as_bool()).unwrap_or(false);
            let case_insensitive = args
                .get("case_insensitive")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let file_pattern = args
                .get("file_pattern")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            let context_lines = args
                .get("context_lines")
                .and_then(|v| v.as_usize())
                .unwrap_or(0)
                .min(5);
            let max_results = args
                .get("max_results")
                .and_then(|v| v.as_usize())
                .unwrap_or(200)
                .clamp(1, 2000);
            let offset = args.get("offset").and_then(|v| v.as_usize()).unwrap_or(0);

            search::run_search(&search::SearchParams {
                root,
                rel_base,
                query,
                regex,
                case_insensitive,
                file_pattern,
                context_lines,
                max_results,
                offset,
            })
        }
        "find_files" => {
            let root = PathBuf::from(args.get("root").and_then(|v| v.as_str()).unwrap_or("."));
            let rel_base = PathBuf::from(
                args.get("rel_base")
                    .and_then(|v| v.as_str())
                    .unwrap_or_else(|| args.get("root").and_then(|v| v.as_str()).unwrap_or(".")),
            );
            let pattern = args.get("pattern").and_then(|v| v.as_str()).unwrap_or("*");
            let max_results = args
                .get("max_results")
                .and_then(|v| v.as_usize())
                .unwrap_or(200)
                .clamp(1, 2000);
            Ok(search::find_files(&root, &rel_base, pattern, max_results))
        }
        "directory_tree" => {
            let root = PathBuf::from(args.get("root").and_then(|v| v.as_str()).unwrap_or("."));
            let max_depth = args
                .get("max_depth")
                .and_then(|v| v.as_usize())
                .unwrap_or(3)
                .clamp(1, 8);
            let max_entries = args
                .get("max_entries")
                .and_then(|v| v.as_usize())
                .unwrap_or(200)
                .clamp(10, 1000);
            Ok(obj([("tree", Json::Str(search::build_tree(&root, max_depth, max_entries)))]))
        }
        "fuzzy_match" => {
            let content = args.get("content").and_then(|v| v.as_str()).unwrap_or("");
            let needle = args.get("needle").and_then(|v| v.as_str()).unwrap_or("");
            Ok(ops::fuzzy_find_closest(content, needle))
        }
        "tail_file" => {
            let path = PathBuf::from(args.get("path").and_then(|v| v.as_str()).unwrap_or(""));
            let lines = args
                .get("lines")
                .and_then(|v| v.as_usize())
                .unwrap_or(50)
                .clamp(1, 5000);
            ops::tail_file(&path, lines)
        }
        "list_processes" => {
            let filter = args
                .get("filter")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty());
            let limit = args
                .get("limit")
                .and_then(|v| v.as_usize())
                .unwrap_or(100)
                .clamp(1, 500);
            Ok(ops::list_processes(filter, limit))
        }
        other => Err(format!("unknown op: {}", other)),
    };

    match result {
        Ok(data) => obj([("id", id), ("ok", Json::Bool(true)), ("data", data)]),
        Err(err) => obj([("id", id), ("ok", Json::Bool(false)), ("error", Json::Str(err))]),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--version" || a == "-v") {
        println!("fxckmcp-core v{}", VERSION);
        return;
    }
    if args.iter().any(|a| a == "--ping") {
        println!(
            "{}",
            obj([
                ("ok", Json::Bool(true)),
                ("engine", Json::Str("fxckmcp-core".into())),
                ("version", Json::Str(VERSION.into())),
            ])
        );
        return;
    }

    // Default / --worker mode: persistent NDJSON loop over stdin/stdout
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let resp = match json::parse(trimmed) {
            Ok(req) => handle_request(&req),
            Err(e) => obj([
                ("id", Json::Null),
                ("ok", Json::Bool(false)),
                ("error", Json::Str(format!("JSON parse error: {}", e))),
            ]),
        };
        let _ = writeln!(out, "{}", resp.to_json_string());
        let _ = out.flush();
    }
}

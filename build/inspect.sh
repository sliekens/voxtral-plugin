#!/bin/env bash

find_up() {
    local dir="$PWD"
    while [[ "$dir" != "/" ]]; do
        if [[ -d "$dir/$1" ]]; then
            echo "$dir/$1"
            return 0
        fi
        dir="$(dirname "$dir")"
    done
    return 1
}

find_up_containing() {
    local dir="$PWD"
    while [[ "$dir" != "/" ]]; do
        if [[ -f "$dir/$1" ]]; then
            echo "$dir"
            return 0
        fi
        dir="$(dirname "$dir")"
    done
    return 1
}

openclaw_dir=$(find_up openclaw)
plugin_root=$(find_up_containing package.json)

args=()

if [[ -n "$openclaw_dir" ]]; then
    args+=(--openclaw "$openclaw_dir")
else
    args+=(--no-openclaw)
fi

if [[ -n "$plugin_root" ]]; then
    args+=(--plugin-root "$plugin_root")
fi

pnpm dlx @openclaw/plugin-inspector "$1" "${args[@]}" "${@:2}"
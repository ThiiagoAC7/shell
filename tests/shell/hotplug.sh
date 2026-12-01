#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ZIP="${1:?pass the extension zip path}"
RIG="$(mktemp -d /tmp/pop-shell-test.XXXXXX)"
trap 'rm -rf "$RIG"' EXIT

export XDG_CACHE_HOME="$RIG/cache"
export XDG_CONFIG_HOME="$RIG/config"
export XDG_DATA_HOME="$RIG/data"
export GSETTINGS_BACKEND=keyfile
export MUTTER_WM_CLASS_FILTER=Gnome-shell-perf-helper
export SHELL_BACKGROUND_IMAGE=/usr/share/gnome-shell/perf-background.xml

mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME"

gnome-extensions install --force "$ZIP"
gsettings set org.gnome.shell enabled-extensions "['pop-shell@system76.com']"
gsettings set org.gnome.mutter workspaces-only-on-primary true
gsettings set org.gnome.mutter dynamic-workspaces false
gsettings set org.gnome.desktop.wm.preferences num-workspaces 10
gsettings set org.gnome.desktop.interface enable-animations false
gsettings --schemadir "$XDG_DATA_HOME/gnome-shell/extensions/pop-shell@system76.com/schemas" \
    set org.gnome.shell.extensions.pop-shell tile-by-default true
gsettings --schemadir "$XDG_DATA_HOME/gnome-shell/extensions/pop-shell@system76.com/schemas" \
    set org.gnome.shell.extensions.pop-shell log-level 4

set +e
gnome-shell \
    --automation-script "$ROOT/tests/shell/hotplug.js" \
    --headless \
    --wayland \
    --wayland-display pop-shell-test \
    --virtual-monitor 1280x720 \
    --virtual-monitor 1280x720 2>&1 | tee "$RIG/shell.log"
STATUS=${PIPESTATUS[0]}
set -e

if grep -Eq 'meta_monitor_manager_get_logical_monitor_from_number|meta_workspace_get_work_area_for_monitor.*logical_monitor' "$RIG/shell.log"; then
    echo 'invalid monitor assertion detected during hotplug test' >&2
    exit 1
fi

exit "$STATUS"

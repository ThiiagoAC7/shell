# MY POP SHELL

stripped, personal fork of [pop-os/shell](https://github.com/pop-os/shell) for gnome 45-50
(wayland).

WARNING: AI was used to write and refactor parts of this fork.

## CHANGES VS UPSTREAM

- independent secondary monitor (workspace switching stays scoped to primary screen; secondary
  screen no longer retiles or breaks resize/focus/cross-monitor moves)
- removed background polling and repeating border/restack timers (batched idle queue and on-demand
  wakeups)
- precompiled floating and skip-taskbar exception regex rules
- stripped unused subsystems for gnome 50 / wayland (`pop-launcher`, d-bus service,
  `system76-scheduler`, x11 `xprop`/titlebar hiding, shortcut overlay, mouse-drag stacking)
- fixed `maximize()` / `unmaximize()` signature for gnome 49+
- added `active-hint-border-width` setting and rebuilt top-bar menu + preferences UI (color picker,
  border width/radius, floating exceptions, shortcuts)
- stick windows entering a secondary monitor when mutter fails to (hotplug workaround, see below)

## TODO

- remove the `window-entered-monitor` `stick()` fallback in `src/extension.ts`
  (`Ext.signals_attach()`) once mutter keeps a single primary logical monitor after hotplug. fixed
  upstream in mutter 50.5 (!5228, plus !5254 in 50.6); ubuntu 26.04 is still on 50.1. on a fixed
  mutter the fallback is a no-op, so this is cleanup, not a correctness fix.

## USAGE

main shortcuts (configurable in extension prefs):

- `Super + y`: toggle auto-tiling
- `Super + g`: toggle floating on focused window
- `Super + s`: toggle stacking
- `Super + o`: toggle split orientation
- `Super + h/j/k/l` (or arrows): move focus
- `Super + Shift + h/l` (or arrows): move window to left/right monitor
- `Super + Shift + Ctrl + j/k` (or arrows): move window to lower/upper monitor
- `Super + Shift + j/k` (or arrows): move window to lower/upper workspace
- `Super + Enter`: window management mode (`h/j/k/l` move, `Shift + h/j/k/l` resize,
  `Ctrl + h/j/k/l` swap, `o` orientation, `s` stack, `Enter` apply, `Esc` cancel)

note: `make configure` (`scripts/configure.sh`) overrides a few gnome shortcuts (`Super + q` close,
`Super + m` toggle maximize, `Super + ,` minimize, `Super + Ctrl + j/k` switch workspace).

## CONFIG

configure via the top-bar menu or `Settings & Shortcuts`
(`gnome-extensions prefs pop-shell@system76.com`), and optionally add floating rules at
`~/.config/pop-shell/config.json`:

```json
{
  "float": [{ "class": "Vicinae" }, { "class": "firefox", "title": "^Picture-in-Picture$" }],
  "skiptaskbarhidden": [],
  "log_on_focus": false
}
```

- rules match `wm_class` / `title` with case-insensitive regexes (reload tiling or re-toggle if not
  picked up immediately)

## SETUP

requires `make`, `tsc` (TypeScript), and `glib-compile-schemas`:

```bash
# build, install, apply gnome shortcuts + workspaces-only-on-primary, and enable
make local-install

# or install without touching gnome keybindings
make compile && make install && make enable
```

note: on wayland, log out and back in after `make install` for gnome shell to load the new build. to
remove the extension, run `make uninstall`.

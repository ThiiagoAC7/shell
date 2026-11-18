import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const Settings = Gio.Settings;
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import * as settings from './settings.js';
import * as log from './log.js';
import * as focus from './focus.js';
import { get_current_path } from './paths.js';

const SHORTCUT_KEYS: Array<[string, string]> = [
    ['toggle-tiling', 'Toggle Auto-Tiling'],
    ['toggle-floating', 'Toggle Floating Window'],
    ['tile-orientation', 'Toggle Orientation (Global)'],
    ['toggle-stacking-global', 'Toggle Stacking (Global)'],
    ['tile-enter', 'Enter Tiling Management Mode'],
    ['tile-accept', 'Accept Tiling Changes'],
    ['tile-reject', 'Reject Tiling Changes'],
    ['management-orientation', 'Toggle Orientation (In Mode)'],
    ['toggle-stacking', 'Toggle Stacking (In Mode)'],
    ['focus-left', 'Focus Left'],
    ['focus-down', 'Focus Down'],
    ['focus-up', 'Focus Up'],
    ['focus-right', 'Focus Right'],
    ['tile-move-left', 'Move Left (In Mode)'],
    ['tile-move-down', 'Move Down (In Mode)'],
    ['tile-move-up', 'Move Up (In Mode)'],
    ['tile-move-right', 'Move Right (In Mode)'],
    ['tile-move-left-global', 'Move Left (Global)'],
    ['tile-move-down-global', 'Move Down (Global)'],
    ['tile-move-up-global', 'Move Up (Global)'],
    ['tile-move-right-global', 'Move Right (Global)'],
    ['tile-resize-left', 'Resize Left (In Mode)'],
    ['tile-resize-down', 'Resize Down (In Mode)'],
    ['tile-resize-up', 'Resize Up (In Mode)'],
    ['tile-resize-right', 'Resize Right (In Mode)'],
    ['tile-swap-left', 'Swap Left (In Mode)'],
    ['tile-swap-down', 'Swap Down (In Mode)'],
    ['tile-swap-up', 'Swap Up (In Mode)'],
    ['tile-swap-right', 'Swap Right (In Mode)'],
    ['pop-workspace-up', 'Move Window to Upper Workspace'],
    ['pop-workspace-down', 'Move Window to Lower Workspace'],
    ['pop-monitor-left', 'Move Window to Left Monitor'],
    ['pop-monitor-right', 'Move Window to Right Monitor'],
    ['pop-monitor-up', 'Move Window to Upper Monitor'],
    ['pop-monitor-down', 'Move Window to Lower Monitor'],
];

interface AppWidgets {
    active_hint: any;
    border_width: any;
    border_radius: any;
    hint_color_entry: any;
    hint_color_button: any;
    exceptions_button: any;
    inner_gap: any;
    outer_gap: any;
    smart_gaps: any;
    snap_to_grid: any;
    show_skip_taskbar: any;
    mouse_cursor_follows_active_window: any;
    mouse_cursor_focus_position: any;
    log_level: any;
    max_window_width: any;
    shortcut_entries: Map<string, any>;
}

export default class PopShellPreferences extends ExtensionPreferences {
    getPreferencesWidget() {
        globalThis.popShellExtension = this;
        let dialog = settings_dialog_new();
        if (dialog.show_all) {
            dialog.show_all();
        } else if (dialog.show) {
            dialog.show();
        }
        return dialog;
    }
}

function settings_dialog_new(): Gtk.Widget {
    let [app, container] = settings_dialog_view();

    let ext = new settings.ExtensionSettings();

    app.active_hint.set_active(ext.active_hint());
    app.active_hint.connect('state-set', (_widget: any, state: boolean) => {
        ext.set_active_hint(state);
        Settings.sync();
    });

    app.border_width.set_text(String(ext.active_hint_border_width()));
    app.border_width.connect('activate', (widget: any) => {
        let parsed = parseInt((widget.get_text() as string).trim(), 10);
        if (!isNaN(parsed)) {
            ext.set_active_hint_border_width(Math.min(Math.max(0, parsed), 30));
            Settings.sync();
        }
    });

    app.border_radius.set_text(String(ext.active_hint_border_radius()));
    app.border_radius.connect('activate', (widget: any) => {
        let parsed = parseInt((widget.get_text() as string).trim(), 10);
        if (!isNaN(parsed)) {
            ext.set_active_hint_border_radius(Math.min(Math.max(0, parsed), 30));
            Settings.sync();
        }
    });

    app.hint_color_entry.set_text(ext.hint_color_rgba());
    app.hint_color_entry.connect('activate', (widget: any) => {
        ext.set_hint_color_rgba((widget.get_text() as string).trim());
        widget.set_text(ext.hint_color_rgba());
        Settings.sync();
    });

    app.hint_color_button.connect('clicked', () => {
        let path = get_current_path() + '/color_dialog/main.js';
        GLib.spawn_command_line_async(`gjs --module ${path}`);
    });

    ext.ext.connect('changed', (_: any, key: string) => {
        if (key === 'hint-color-rgba') {
            app.hint_color_entry.set_text(ext.hint_color_rgba());
        } else if (key === 'active-hint-border-width') {
            app.border_width.set_text(String(ext.active_hint_border_width()));
        } else if (key === 'active-hint-border-radius') {
            app.border_radius.set_text(String(ext.active_hint_border_radius()));
        } else if (key === 'active-hint') {
            app.active_hint.set_active(ext.active_hint());
        }
    });

    app.exceptions_button.connect('clicked', () => {
        let path = get_current_path() + '/floating_exceptions/main.js';
        GLib.spawn_command_line_async(`gjs --module ${path}`);
    });

    app.snap_to_grid.set_active(ext.snap_to_grid());
    app.snap_to_grid.connect('state-set', (_widget: any, state: boolean) => {
        ext.set_snap_to_grid(state);
        Settings.sync();
    });

    app.smart_gaps.set_active(ext.smart_gaps());
    app.smart_gaps.connect('state-set', (_widget: any, state: boolean) => {
        ext.set_smart_gaps(state);
        Settings.sync();
    });

    app.outer_gap.set_text(String(ext.gap_outer()));
    app.outer_gap.connect('activate', (widget: any) => {
        let parsed = parseInt((widget.get_text() as string).trim(), 10);
        if (!isNaN(parsed)) {
            ext.set_gap_outer(parsed);
            Settings.sync();
        }
    });

    app.inner_gap.set_text(String(ext.gap_inner()));
    app.inner_gap.connect('activate', (widget: any) => {
        let parsed = parseInt((widget.get_text() as string).trim(), 10);
        if (!isNaN(parsed)) {
            ext.set_gap_inner(parsed);
            Settings.sync();
        }
    });

    app.log_level.set_active(ext.log_level());
    app.log_level.connect('changed', () => {
        let active_id = app.log_level.get_active_id();
        ext.set_log_level(active_id);
    });

    app.show_skip_taskbar.set_active(ext.show_skiptaskbar());
    app.show_skip_taskbar.connect('state-set', (_widget: any, state: boolean) => {
        ext.set_show_skiptaskbar(state);
        Settings.sync();
    });

    app.mouse_cursor_follows_active_window.set_active(ext.mouse_cursor_follows_active_window());
    app.mouse_cursor_follows_active_window.connect('state-set', (_widget: any, state: boolean) => {
        ext.set_mouse_cursor_follows_active_window(state);
        Settings.sync();
    });

    app.mouse_cursor_focus_position.set_active(ext.mouse_cursor_focus_location());
    app.mouse_cursor_focus_position.connect('changed', () => {
        let active_id = app.mouse_cursor_focus_position.get_active_id();
        ext.set_mouse_cursor_focus_location(active_id);
    });

    app.max_window_width.set_text(String(ext.max_window_width()));
    app.max_window_width.connect('activate', (widget: any) => {
        let parsed = parseInt((widget.get_text() as string).trim(), 10);
        if (!isNaN(parsed)) {
            ext.set_max_window_width(parsed);
            Settings.sync();
        }
    });

    for (const [key, entry] of app.shortcut_entries) {
        entry.set_text(ext.ext.get_strv(key).join(', '));
        entry.connect('activate', (widget: any) => {
            const raw = (widget.get_text() as string).trim();
            const bindings = raw
                ? raw
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean)
                : [];
            ext.ext.set_strv(key, bindings);
            Settings.sync();
        });
    }

    return container;
}

function settings_dialog_view(): [AppWidgets, Gtk.Widget] {
    const grid = new Gtk.Grid({
        column_spacing: 12,
        row_spacing: 12,
        margin_start: 16,
        margin_end: 16,
        margin_bottom: 16,
        margin_top: 16,
    });

    let row = 0;
    const attach_row = (label_text: string, widget: any, indent: number = 0) => {
        const lbl = new Gtk.Label({
            label: label_text,
            xalign: 0.0,
            hexpand: true,
            margin_start: indent,
        });
        grid.attach(lbl, 0, row, 1, 1);
        grid.attach(widget, 1, row, 1, 1);
        row += 1;
    };

    const active_hint = new Gtk.Switch({ halign: Gtk.Align.END });
    const border_width = number_entry();
    const border_radius = number_entry();
    const hint_color_entry = new Gtk.Entry();
    const hint_color_button = new Gtk.Button({ label: 'Pick Color…' });
    const exceptions_button = new Gtk.Button({ label: 'Manage Exceptions…', halign: Gtk.Align.END });

    const color_box = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 8 });
    if ((color_box as any).append) {
        (color_box as any).append(hint_color_entry);
        (color_box as any).append(hint_color_button);
    } else {
        color_box.add(hint_color_entry);
        color_box.add(hint_color_button);
    }

    attach_row('Show Active Hint', active_hint);
    attach_row('Active Border Width (px)', border_width);
    attach_row('Active Border Radius (px)', border_radius);
    attach_row('Active Hint Color (RGBA)', color_box);
    attach_row('Floating Window Exceptions', exceptions_button);

    const smart_gaps = new Gtk.Switch({ halign: Gtk.Align.END });
    const inner_gap = number_entry();
    const outer_gap = number_entry();

    const gaps_header = new Gtk.Label({ label: 'Gaps (in pixels)', xalign: 0.0 });
    grid.attach(gaps_header, 0, row, 1, 1);
    row += 1;
    attach_row('Inner', inner_gap, 24);
    attach_row('Outer', outer_gap, 24);
    attach_row('Smart Gaps', smart_gaps);

    const snap_to_grid = new Gtk.Switch({ halign: Gtk.Align.END });
    const show_skip_taskbar = new Gtk.Switch({ halign: Gtk.Align.END });
    const mouse_cursor_follows_active_window = new Gtk.Switch({ halign: Gtk.Align.END });
    const max_window_width = number_entry();

    attach_row('Snap to Grid (Floating Mode)', snap_to_grid);
    attach_row('Show Minimize to Tray Windows', show_skip_taskbar);
    attach_row('Mouse Cursor Follows Active Window', mouse_cursor_follows_active_window);

    const mouse_cursor_focus_position = build_combo(grid, row, focus.FocusPosition, 'Mouse Cursor Focus Position');
    row += 1;
    const log_level = build_combo(grid, row, log.LOG_LEVELS, 'Log Level');
    row += 1;

    attach_row('Max Window Width (px, 0 to disable)', max_window_width);

    const shortcuts_header = new Gtk.Label({
        label: 'Shortcuts (comma-separated, press Enter to save)',
        xalign: 0.0,
        margin_top: 12,
    });
    grid.attach(shortcuts_header, 0, row, 2, 1);
    row += 1;

    const shortcut_entries = new Map<string, any>();
    for (const [key, title] of SHORTCUT_KEYS) {
        const entry = new Gtk.Entry();
        shortcut_entries.set(key, entry);
        attach_row(title, entry, 12);
    }

    const scroller: any = new Gtk.ScrolledWindow({
        hexpand: true,
        vexpand: true,
        min_content_height: 520,
        min_content_width: 560,
    });
    if (scroller.set_child) {
        scroller.set_child(grid);
    } else {
        scroller.add(grid);
    }

    return [
        {
            active_hint,
            border_width,
            border_radius,
            hint_color_entry,
            hint_color_button,
            exceptions_button,
            inner_gap,
            outer_gap,
            smart_gaps,
            snap_to_grid,
            show_skip_taskbar,
            mouse_cursor_follows_active_window,
            mouse_cursor_focus_position,
            log_level,
            max_window_width,
            shortcut_entries,
        },
        scroller,
    ];
}

function number_entry(): Gtk.Widget {
    return new Gtk.Entry({ input_purpose: Gtk.InputPurpose.NUMBER });
}

function build_combo(grid: any, top_index: number, iter_enum: any, label: string) {
    let label_ = new Gtk.Label({
        label: label,
        halign: Gtk.Align.START,
    });

    grid.attach(label_, 0, top_index, 1, 1);

    let combo = new Gtk.ComboBoxText();

    for (const [index, key] of Object.keys(iter_enum).entries()) {
        if (typeof iter_enum[key] == 'string') {
            combo.append(`${index}`, iter_enum[key]);
        }
    }

    grid.attach(combo, 1, top_index, 1, 1);
    return combo;
}

import * as lib from './lib.js';
import * as log from './log.js';
import * as Rect from './rectangle.js';
import * as Tags from './tags.js';
import * as utils from './utils.js';
import type { Entity } from './ecs.js';
import type { Ext } from './extension.js';
import type { Rectangle } from './rectangle.js';
import * as focus from './focus.js';

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export var window_tracker = Shell.WindowTracker.get_default();

export class ShellWindow {
    entity: Entity;
    meta: Meta.Window;
    ext: Ext;
    stack: number | null = null;
    known_workspace: number;
    grab: boolean = false;
    activate_after_move: boolean = false;
    pending_move: Rectangle | null = null;
    private pending_move_timeout: SignalID | null = null;
    ignore_detach: boolean = false;
    was_attached_to?: [Entity, boolean | number];
    destroying: boolean = false;

    smart_gapped: boolean = false;

    border: null | St.Bin = new St.Bin({
        style_class: 'pop-shell-active-hint pop-shell-border-normal',
    });

    prev_rect: null | Rectangular = null;

    window_app: any;

    private border_style: string = '';

    constructor(entity: Entity, window: Meta.Window, window_app: any, ext: Ext) {
        this.window_app = window_app;

        this.entity = entity;
        this.meta = window;
        this.ext = ext;

        this.known_workspace = this.workspace_id();

        if (this.meta.is_fullscreen()) {
            ext.add_tag(entity, Tags.Floating);
        }

        this.bind_window_events();

        if (this.border) global.window_group.add_child(this.border);

        this.hide_border();
        this.update_border_style();
        this.restack();
    }

    activate(move_mouse: boolean = true): void {
        if (move_mouse && (this.pending_move !== null || this.ext.movements.contains(this.entity))) {
            this.activate_after_move = true;
            activate(this.ext, false, this.meta);
            return;
        }

        activate(this.ext, move_mouse, this.meta);
    }

    set_pending_move(rect: Rectangle) {
        this.clear_pending_move();
        this.pending_move = rect;
        this.pending_move_timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this.pending_move_timeout = null;
            const should_activate = this.activate_after_move;
            this.activate_after_move = false;
            this.pending_move = null;
            if (should_activate && this.actor_exists() && this.ext.focus_window() === this) {
                this.activate(true);
            }
            return false;
        });
    }

    clear_pending_move() {
        this.pending_move = null;
        if (this.pending_move_timeout !== null) {
            utils.source_remove(this.pending_move_timeout);
            this.pending_move_timeout = null;
        }
    }

    actor_exists(): boolean {
        return !this.destroying && this.meta.get_compositor_private() !== null;
    }

    private bind_window_events() {
        this.ext.window_signals
            .get_or(this.entity, () => new Array())
            .push(
                this.meta.connect('size-changed', () => {
                    this.window_changed();
                }),
                this.meta.connect('position-changed', () => {
                    this.window_changed();
                }),
                this.meta.connect('workspace-changed', () => {
                    this.workspace_changed();
                }),
                this.meta.connect('notify::wm-class', () => {
                    this.wm_class_changed();
                }),
                this.meta.connect('raised', () => {
                    this.window_raised();
                }),
            );
    }

    cmdline(): string | null {
        let pid = this.meta.get_pid(),
            out = null;
        if (-1 === pid) return out;

        const path = '/proc/' + pid + '/cmdline';
        if (!utils.exists(path)) return out;

        const result = utils.read_to_string(path);
        if (result.kind == 1) {
            out = result.value.trim();
        } else {
            log.error(`failed to fetch cmdline: ${result.value.format()}`);
        }

        return out;
    }

    icon(_ext: Ext, size: number): any {
        let icon = this.window_app.create_icon_texture(size);

        if (!icon) {
            icon = new St.Icon({
                icon_name: 'applications-other',
                icon_type: St.IconType.FULLCOLOR,
                icon_size: size,
            });
        }

        return icon;
    }

    is_maximized(): boolean {
        return this.meta.maximized_horizontally || this.meta.maximized_vertically;
    }

    is_max_screen(): boolean {
        return this.is_maximized() || this.ext.settings.gap_inner() === 0 || this.smart_gapped;
    }

    is_single_max_screen(): boolean {
        const display = this.meta.get_display();

        if (display) {
            let monitor_count = display.get_n_monitors();
            return (this.is_maximized() || this.smart_gapped) && monitor_count == 1;
        }

        return false;
    }

    is_snap_edge(): boolean {
        return this.meta.maximized_vertically && !this.meta.maximized_horizontally;
    }

    is_tilable(ext: Ext): boolean {
        let tile_checks = () => {
            let wm_class = this.meta.get_wm_class();

            if (wm_class !== null && wm_class.trim().length === 0) {
                wm_class = this.name(ext);
            }

            const role = this.meta.get_role();
            if (role === 'quake') return false;

            if (this.meta.get_title() === 'Steam') {
                const rect = this.rect();
                const is_dialog = rect.width < 400 && rect.height < 200;
                const is_first_login = rect.width === 432 && rect.height === 438;

                if (is_dialog || is_first_login) return false;
            }

            if (wm_class !== null && ext.conf.window_shall_float(wm_class, this.title())) {
                return ext.contains_tag(this.entity, Tags.ForceTile);
            }

            return (
                this.meta.window_type == Meta.WindowType.NORMAL &&
                !this.is_transient() &&
                wm_class !== null
            );
        };

        return !ext.contains_tag(this.entity, Tags.Floating) && tile_checks();
    }

    is_transient(): boolean {
        return this.meta.get_transient_for() !== null;
    }

    move(ext: Ext, rect: Rectangular, on_complete?: () => void) {
        if (!this.same_workspace() && this.is_maximized()) {
            return;
        }

        this.hide_border();

        const max_width = ext.settings.max_window_width();
        if (max_width > 0 && rect.width > max_width) {
            rect.x += (rect.width - max_width) / 2;
            rect.width = max_width;
        }

        const clone = Rect.Rectangle.from_meta(rect);
        const meta = this.meta;
        const actor = meta.get_compositor_private();

        if (actor) {
            if (this.is_maximized()) {
                meta.unmaximize();
            }
            actor.remove_all_transitions();

            ext.movements.insert(this.entity, clone);

            ext.register({ tag: 2, window: this, kind: { tag: 1 } });
            if (on_complete) ext.register_fn(on_complete);
        }
    }

    name(ext: Ext): string {
        return ext.names.get_or(this.entity, () => 'unknown');
    }

    rect(): Rectangle {
        return Rect.Rectangle.from_meta(this.meta.get_frame_rect());
    }

    swap(ext: Ext, other: ShellWindow): void {
        let ar = this.rect().clone();
        let br = other.rect().clone();

        other.move(ext, ar);
        this.move(ext, br, () => this.activate(true));
    }

    title(): string {
        const title = this.meta.get_title();
        return title ? title : this.name(this.ext);
    }

    workspace_id(): number {
        if (this.ext.should_ignore_workspace(this.meta.get_monitor())) {
            return 0;
        }

        const workspace = this.meta.get_workspace();
        if (workspace) {
            return workspace.index();
        } else {
            this.meta.change_workspace_by_index(0, false);
            return 0;
        }
    }

    show_border() {
        if (!this.border) return;

        if (!this.ext.settings.active_hint()) {
            this.hide_border();
            return;
        }

        const permitted =
            this.actor_exists() &&
            this.ext.focus_window() == this &&
            !this.meta.is_fullscreen() &&
            (!this.is_single_max_screen() || this.is_snap_edge()) &&
            !this.meta.minimized;

        if (permitted && this.meta.appears_focused) {
            this.update_border_style();
            this.restack();
            this.border.show();
        } else {
            this.hide_border();
        }
    }

    same_workspace(): boolean {
        if (this.ext.should_ignore_workspace(this.meta.get_monitor()) || this.meta.is_on_all_workspaces()) {
            return true;
        }

        const workspace = this.meta.get_workspace();
        if (workspace) {
            return workspace.index() === global.workspace_manager.get_active_workspace_index();
        }
        return false;
    }

    same_monitor() {
        return this.meta.get_monitor() === global.display.get_current_monitor();
    }

    restack() {
        this.update_border_layout();
        if (this.meta.is_fullscreen() || (this.is_single_max_screen() && !this.is_snap_edge()) || this.meta.minimized) {
            this.hide_border();
            return;
        }

        if (!this.actor_exists()) return;

        const border = this.border;
        const actor = this.meta.get_compositor_private();
        const win_group = global.window_group;

        if (actor && border && win_group) {
            win_group.set_child_above_sibling(border, null);

            const above_windows = this.always_top_windows;
            if (above_windows.length > 0) {
                for (const above_actor of above_windows) {
                    if (actor != above_actor) {
                        if (border.get_parent() === above_actor.get_parent()) {
                            win_group.set_child_below_sibling(border, above_actor);
                        }
                    }
                }

                if (border.get_parent() === actor.get_parent()) {
                    win_group.set_child_above_sibling(border, actor);
                }
            }

            for (const window of this.ext.windows.values()) {
                const parent = window.meta.get_transient_for();
                const window_actor = window.meta.get_compositor_private();
                if (!parent || !window_actor) continue;
                const parent_actor = parent.get_compositor_private();
                if (!parent_actor || parent_actor !== actor) continue;
                if (border.get_parent() === window_actor.get_parent()) {
                    win_group.set_child_below_sibling(border, window_actor);
                }
            }
        }
    }

    get always_top_windows(): Clutter.Actor[] {
        let above_windows: Clutter.Actor[] = new Array();

        for (const actor of global.get_window_actors()) {
            if (actor && actor.get_meta_window() && actor.get_meta_window().is_above()) above_windows.push(actor);
        }

        return above_windows;
    }

    hide_border() {
        let b = this.border;
        if (b) b.hide();
    }

    update_border_layout() {
        if (!this.border) return;

        let { x, y, width, height } = this.meta.get_frame_rect();

        const border = this.border;
        let borderSize = this.ext.settings.active_hint_border_width();

        if (!(this.is_max_screen() || this.is_snap_edge())) {
            border.remove_style_class_name('pop-shell-border-maximize');
        } else {
            borderSize = 0;
            border.add_style_class_name('pop-shell-border-maximize');
        }

        const stack_number = this.stack;
        let dimensions = null;

        if (stack_number !== null) {
            const stack = this.ext.auto_tiler?.forest.stacks.get(stack_number);
            if (stack) {
                let stack_tab_height = stack.tabs_height;

                if (borderSize === 0 || this.grab) {
                    stack_tab_height = 0;
                }

                dimensions = [
                    x - borderSize,
                    y - stack_tab_height - borderSize,
                    width + 2 * borderSize,
                    height + stack_tab_height + 2 * borderSize,
                ];
            }
        } else {
            dimensions = [x - borderSize, y - borderSize, width + 2 * borderSize, height + 2 * borderSize];
        }

        if (dimensions) {
            [x, y, width, height] = dimensions;

            const workspace = this.meta.get_workspace();
            if (workspace === null) return;

            const monitor = this.meta.get_monitor();
            if (monitor < 0 || monitor >= global.display.get_n_monitors()) return;

            const screen = workspace.get_work_area_for_monitor(monitor);
            if (screen) {
                width = Math.min(width, screen.x + screen.width);
                height = Math.min(height, screen.y + screen.height);
            }

            border.set_position(x, y);
            border.set_size(width, height);
        }
    }

    update_border_style() {
        if (!this.border) return;
        const { settings } = this.ext;
        const color_value = settings.hint_color_rgba();
        const radius_value = settings.active_hint_border_radius();
        const width_value = settings.active_hint_border_width();
        const style = `border-color: ${color_value}; border-width: ${width_value}px; border-radius: ${radius_value}px;`;
        if (this.border_style !== style) {
            this.border_style = style;
            this.border.set_style(style);
        }
    }

    private wm_class_changed() {
        if (this.is_tilable(this.ext)) {
            this.ext.connect_window(this);
            if (!this.meta.minimized) {
                this.ext.auto_tiler?.auto_tile(this.ext, this, this.ext.init);
            }
        }
    }

    private window_changed() {
        if (this.pending_move !== null && this.rect().intersects(this.pending_move)) {
            const should_activate = this.activate_after_move;
            this.activate_after_move = false;
            this.clear_pending_move();
            if (should_activate) {
                this.activate(true);
            }
        }

        if (this.ext.focus_window() == this) {
            this.update_border_layout();
            this.show_border();
        }
    }

    private window_raised() {
        if (this.ext.focus_window() == this) {
            this.restack();
            this.show_border();
        }
    }

    private workspace_changed() {
        if (this.ext.focus_window() == this) {
            this.restack();
        }
    }
}

export function activate(ext: Ext, move_mouse: boolean, win: Meta.Window) {
    try {
        if (!win.get_compositor_private()) return;
        if (ext.get_window(win)?.destroying) return;
        if (win.is_override_redirect()) return;

        const workspace = win.get_workspace();
        if (!workspace) return;

        win.unminimize();
        workspace.activate_with_focus(win, global.get_current_time());
        win.raise();

        const pointer_placement_permitted =
            move_mouse &&
            Main.modalCount === 0 &&
            ext.settings.mouse_cursor_follows_active_window() &&
            !pointer_already_on_window(win) &&
            pointer_in_work_area();

        if (pointer_placement_permitted) {
            place_pointer_on(ext, win);
        }
    } catch (error) {
        log.error(`failed to activate window: ${error}`);
    }
}

function pointer_in_work_area(): boolean {
    const cursor = lib.cursor_rect();
    const monitor = global.display.get_current_monitor();
    if (monitor < 0 || monitor >= global.display.get_n_monitors()) return false;

    const mon = global.display.get_workspace_manager().get_active_workspace().get_work_area_for_monitor(monitor);

    return mon ? cursor.intersects(mon) : false;
}

function place_pointer_on(ext: Ext, win: Meta.Window) {
    const rect = win.get_frame_rect();
    let x = rect.x;
    let y = rect.y;

    let key = Object.keys(focus.FocusPosition)[ext.settings.mouse_cursor_focus_location()];
    let pointer_position_ = focus.FocusPosition[key as keyof typeof focus.FocusPosition];

    switch (pointer_position_) {
        case focus.FocusPosition.TopLeft:
            x += 8;
            y += 8;
            break;
        case focus.FocusPosition.BottomLeft:
            x += 8;
            y += rect.height - 16;
            break;
        case focus.FocusPosition.TopRight:
            x += rect.width - 16;
            y += 8;
            break;
        case focus.FocusPosition.BottomRight:
            x += rect.width - 16;
            y += rect.height - 16;
            break;
        case focus.FocusPosition.Center:
            x += rect.width / 2 + 8;
            y += rect.height / 2 + 8;
            break;
        default:
            x += 8;
            y += 8;
    }

    global.stage.get_context().get_backend().get_default_seat().warp_pointer(x, y);
}

function pointer_already_on_window(meta: Meta.Window): boolean {
    const cursor = lib.cursor_rect();

    return cursor.intersects(meta.get_frame_rect());
}

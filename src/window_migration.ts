export interface MigrationWindow {
    get_monitor(): number;
    get_workspace(): { index(): number } | null;
    is_on_all_workspaces(): boolean;
    move_to_monitor(monitor: number): void;
    change_workspace_by_index(workspace: number, append: boolean): void;
}

export function migrate_window(
    window: MigrationWindow,
    monitor: number,
    workspace: number,
    secondary: boolean,
    reconcile_stickiness: () => void,
) {
    if (window.get_monitor() !== monitor) {
        window.move_to_monitor(monitor);
    }

    reconcile_stickiness();

    if (!secondary && (window.is_on_all_workspaces() || window.get_workspace()?.index() !== workspace)) {
        window.change_workspace_by_index(workspace, true);
    }
}

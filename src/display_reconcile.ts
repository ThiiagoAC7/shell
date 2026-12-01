export interface DisplayGeometry {
    area: Rectangular;
    work_area: Rectangular;
}

export interface DisplayConfiguration {
    primary: number;
    monitors: ReadonlyMap<number, DisplayGeometry>;
    workspaces_only_on_primary: boolean;
}

export interface WorkspacePlacement {
    monitor: number;
    workspace: number;
}

export interface ForkPlacement extends WorkspacePlacement {
    inferred_monitor: number;
}

export interface Migration<F> extends WorkspacePlacement {
    source: F;
}

export interface ReconciliationPlan<F> {
    migrations: Array<Migration<F>>;
    workspace_count: number;
}

function placement_key(monitor: number, workspace: number): string {
    return `${monitor}:${workspace}`;
}

function same_rectangle(a: Rectangular, b: Rectangular): boolean {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export function same_topology(a: DisplayConfiguration, b: DisplayConfiguration): boolean {
    if (a.primary !== b.primary || a.workspaces_only_on_primary !== b.workspaces_only_on_primary) {
        return false;
    }

    if (a.monitors.size !== b.monitors.size) return false;

    for (const monitor of a.monitors.keys()) {
        if (!b.monitors.has(monitor)) return false;
    }

    return true;
}

export function same_configuration(a: DisplayConfiguration, b: DisplayConfiguration): boolean {
    if (!same_topology(a, b)) return false;

    for (const [monitor, display] of a.monitors) {
        const updated = b.monitors.get(monitor);
        if (!updated) return false;

        if (!same_rectangle(display.area, updated.area) || !same_rectangle(display.work_area, updated.work_area)) {
            return false;
        }
    }

    return true;
}

function compare_placements(a: WorkspacePlacement, b: WorkspacePlacement): number {
    return a.workspace - b.workspace || a.monitor - b.monitor;
}

/**
 * Plans a complete display transition without reading or mutating Mutter state.
 *
 * Primary workspaces are reserved first. Surviving secondary forks are reserved next,
 * then displaced forks use the highest available primary workspace.
 */
export function plan_display_reconciliation<F extends ForkPlacement>(
    old_configuration: DisplayConfiguration,
    new_configuration: DisplayConfiguration,
    forks: ReadonlyArray<F>,
    occupied: ReadonlyArray<WorkspacePlacement>,
    workspace_count: number,
): ReconciliationPlan<F> {
    if (workspace_count < 1 || !new_configuration.monitors.has(new_configuration.primary)) {
        throw new Error('display reconciliation requires a primary monitor and at least one workspace');
    }

    if (same_topology(old_configuration, new_configuration)) {
        return { migrations: [], workspace_count };
    }

    const ordered = [...forks].sort(compare_placements);
    const occupied_workspaces = new Set(
        occupied.map((placement) => placement_key(placement.monitor, placement.workspace)),
    );
    const migrations: Array<Migration<F>> = [];
    const displaced: F[] = [];
    let required_workspace_count = workspace_count;

    const reserve = (source: F, monitor: number, workspace: number) => {
        migrations.push({ source, monitor, workspace });
        occupied_workspaces.add(placement_key(monitor, workspace));
    };

    for (const source of ordered) {
        if (source.monitor === old_configuration.primary) {
            reserve(source, new_configuration.primary, source.workspace);
            continue;
        }

        const monitor = source.inferred_monitor;
        const survives =
            new_configuration.monitors.has(source.monitor) &&
            new_configuration.monitors.has(monitor) &&
            (!new_configuration.workspaces_only_on_primary || monitor !== new_configuration.primary);
        const workspace =
            new_configuration.workspaces_only_on_primary && monitor !== new_configuration.primary
                ? 0
                : source.workspace;

        if (survives && !occupied_workspaces.has(placement_key(monitor, workspace))) {
            reserve(source, monitor, workspace);
        } else {
            displaced.push(source);
        }
    }

    for (const source of displaced) {
        if (
            new_configuration.workspaces_only_on_primary &&
            old_configuration.primary !== new_configuration.primary &&
            new_configuration.monitors.has(old_configuration.primary) &&
            !occupied_workspaces.has(placement_key(old_configuration.primary, 0))
        ) {
            reserve(source, old_configuration.primary, 0);
            continue;
        }

        let workspace = required_workspace_count - 1;
        while (
            workspace >= 0 &&
            occupied_workspaces.has(placement_key(new_configuration.primary, workspace))
        ) {
            workspace -= 1;
        }

        if (workspace < 0) {
            workspace = required_workspace_count;
            required_workspace_count += 1;
        }

        reserve(source, new_configuration.primary, workspace);
    }

    return { migrations, workspace_count: required_workspace_count };
}

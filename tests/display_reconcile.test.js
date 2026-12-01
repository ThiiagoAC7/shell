import assert from 'node:assert/strict';
import test from 'node:test';

import {
    plan_display_reconciliation,
    same_configuration,
    same_topology,
} from '../target/display_reconcile.js';

const WORKSPACE_COUNT = 10;

function configuration(primary, monitors, workspaces_only_on_primary = true) {
    return {
        primary,
        monitors: new Map(monitors.map((monitor) => [monitor, {
            area: { x: monitor * 1920, y: 0, width: 1920, height: 1080 },
            work_area: { x: monitor * 1920, y: 32, width: 1920, height: 1048 },
        }])),
        workspaces_only_on_primary,
    };
}

function fork(name, monitor, workspace, inferred_monitor = monitor) {
    return { name, monitor, workspace, inferred_monitor };
}

function plan(old_configuration, new_configuration, forks, occupied = []) {
    return plan_display_reconciliation(
        old_configuration,
        new_configuration,
        forks,
        occupied,
        WORKSPACE_COUNT,
    );
}

function destinations(result) {
    return Object.fromEntries(
        result.migrations.map((migration) => [
            migration.source.name,
            [migration.monitor, migration.workspace],
        ]),
    );
}

function permutations(values) {
    if (values.length <= 1) return [values];

    return values.flatMap((value, index) => {
        const rest = [...values.slice(0, index), ...values.slice(index + 1)];
        return permutations(rest).map((permutation) => [value, ...permutation]);
    });
}

test('HDMI reconnect preserves exact workspaces for every fork order', () => {
    const disconnected = configuration(0, [0]);
    const reconnected = configuration(1, [0, 1]);
    const browser = fork('browser', 0, 0);
    const terminal = fork('terminal', 0, 1);
    const pdf = fork('pdf', 0, 3);

    for (const forks of permutations([browser, terminal, pdf])) {
        const result = plan(disconnected, reconnected, forks);

        assert.deepEqual(destinations(result), {
            browser: [1, 0],
            terminal: [1, 1],
            pdf: [1, 3],
        });
        assert.equal(result.workspace_count, WORKSPACE_COUNT);
    }
});

test('HDMI disconnect preserves primary workspaces and displaces secondary to the last free workspace', () => {
    const connected = configuration(1, [0, 1]);
    const disconnected = configuration(0, [0]);
    const forks = [
        fork('browser', 1, 0, 0),
        fork('terminal', 1, 1, 0),
        fork('pdf', 1, 3, 0),
        fork('secondary', 0, 0, 0),
    ];

    const result = plan(connected, disconnected, forks);

    assert.deepEqual(destinations(result), {
        browser: [0, 0],
        terminal: [0, 1],
        pdf: [0, 3],
        secondary: [0, 9],
    });
});

test('disconnect and reconnect round-trip preserves primary window placement', () => {
    const connected = configuration(1, [0, 1]);
    const disconnected = configuration(0, [0]);
    const original = [
        fork('browser', 1, 0),
        fork('terminal', 1, 1),
        fork('pdf', 1, 3),
    ];

    const unplugged = plan(connected, disconnected, original);
    const after_unplug = unplugged.migrations.map(({ source, monitor, workspace }) => ({
        ...source,
        monitor,
        workspace,
        inferred_monitor: monitor,
    }));
    const replugged = plan(disconnected, connected, after_unplug);

    assert.deepEqual(destinations(replugged), {
        browser: [1, 0],
        terminal: [1, 1],
        pdf: [1, 3],
    });
});

test('displaced forks skip occupied workspaces and append only when necessary', () => {
    const connected = configuration(1, [0, 1]);
    const disconnected = configuration(0, [0]);
    const secondary = fork('secondary', 0, 0, 0);
    const occupied = [{ monitor: 0, workspace: 9 }];

    assert.deepEqual(destinations(plan(connected, disconnected, [secondary], occupied)), {
        secondary: [0, 8],
    });

    const all_occupied = Array.from({ length: WORKSPACE_COUNT }, (_, workspace) => ({
        monitor: 0,
        workspace,
    }));
    const appended = plan(connected, disconnected, [secondary], all_occupied);

    assert.deepEqual(destinations(appended), { secondary: [0, 10] });
    assert.equal(appended.workspace_count, WORKSPACE_COUNT + 1);
});

test('primary swap keeps the old secondary on the old primary when possible', () => {
    const old_configuration = configuration(1, [0, 1]);
    const new_configuration = configuration(0, [0, 1]);
    const primary = fork('primary', 1, 2, 0);
    const secondary = fork('secondary', 0, 0, 0);

    const result = plan(old_configuration, new_configuration, [secondary, primary]);

    assert.deepEqual(destinations(result), {
        primary: [0, 2],
        secondary: [1, 0],
    });
});

test('unplugged monitors displace their forks with workspaces on all monitors', () => {
    const old_configuration = configuration(0, [0, 1, 2], false);
    const new_configuration = configuration(0, [0, 1], false);
    const forks = [
        fork('primary', 0, 1),
        fork('surviving', 1, 2),
        fork('unplugged', 2, 3, 0),
    ];

    const result = plan(old_configuration, new_configuration, forks);

    assert.deepEqual(destinations(result), {
        primary: [0, 1],
        surviving: [1, 2],
        unplugged: [0, 9],
    });
});

test('unchanged topology is idempotent and geometry comparison detects workarea changes', () => {
    const original = configuration(1, [0, 1]);
    const unchanged = configuration(1, [0, 1]);
    const forks = [fork('browser', 1, 0)];

    assert.equal(same_topology(original, unchanged), true);
    assert.equal(same_configuration(original, unchanged), true);
    assert.deepEqual(plan(original, unchanged, forks).migrations, []);

    const resized = configuration(1, [0, 1]);
    resized.monitors.get(1).work_area.height = 1000;

    assert.equal(same_topology(original, resized), true);
    assert.equal(same_configuration(original, resized), false);
});

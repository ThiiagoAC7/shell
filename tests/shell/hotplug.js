import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

export var METRICS = {};

const EXPECTED_WORKSPACES = [0, 1, 3];
const WINDOW_NAMES = ['browser', 'terminal', 'pdf'];
const windows = [];
let testPromise = null;

function dbusCall(method, parameters) {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call(
            'org.gnome.Mutter.DisplayConfig',
            '/org/gnome/Mutter/DisplayConfig',
            'org.gnome.Mutter.DisplayConfig',
            method,
            parameters,
            null,
            Gio.DBusCallFlags.NONE,
            -1,
            null,
            (connection, result) => {
                try {
                    resolve(connection.call_finish(result));
                } catch (error) {
                    reject(error);
                }
            },
        );
    });
}

function monitorChange() {
    return new Promise(resolve => {
        const id = Main.layoutManager.connect('monitors-changed', () => {
            Main.layoutManager.disconnect(id);
            resolve();
        });
    });
}

async function applyLayout(dual) {
    console.log(`applying ${dual ? 'dual' : 'single'}-monitor layout`);
    const primary = dual ? 1 : 0;
    const outputs = [[
        0,
        0,
        1.0,
        0,
        primary === 0,
        [['Meta-0', '1280x720@60.000', {}]],
    ]];

    if (dual) {
        outputs.push([
            1280,
            0,
            1.0,
            0,
            true,
            [['Meta-1', '1280x720@60.000', {}]],
        ]);
    }

    const changed = monitorChange();
    const state = await dbusCall('GetCurrentState', null);
    console.log('received display state');
    const serial = state.get_child_value(0).get_uint32();
    const parameters = new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, outputs, {}]);

    await dbusCall('ApplyMonitorsConfig', parameters);
    console.log('display configuration applied');
    await changed;
    console.log('monitor change signal received');
    await Scripting.waitLeisure();
}

async function createWindow() {
    const before = new Set(
        global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null).map(window => window.get_stable_sequence()),
    );

    await Scripting.createTestWindow({ width: 640, height: 480 });
    await Scripting.waitTestWindows();
    await Scripting.waitLeisure();

    const created = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null).find(window => {
        return !before.has(window.get_stable_sequence());
    });

    if (!created) throw new Error('test window was not created');
    return created;
}

function describeWindows() {
    return windows.map((window, index) => {
        const current = window.located_on_workspace(global.workspace_manager.get_active_workspace());
        return `${WINDOW_NAMES[index]}=(monitor=${window.get_monitor()},workspace=${window.get_workspace()?.index()},sticky=${window.is_on_all_workspaces()},current=${current})`;
    }).join(',');
}

async function waitFor(predicate, description) {
    const timeout = 8000;
    const interval = 50;

    for (let elapsed = 0; elapsed < timeout; elapsed += interval) {
        if (predicate()) return;
        await Scripting.sleep(interval);
    }

    throw new Error(`timed out waiting for ${description}: ${describeWindows()}`);
}

async function expectPlacement(monitor, sticky) {
    await waitFor(() => {
        return global.display.get_primary_monitor() === monitor && windows.every((window, index) => {
            return window.get_monitor() === monitor &&
                window.get_workspace()?.index() === EXPECTED_WORKSPACES[index] &&
                window.is_on_all_workspaces() === sticky;
        });
    }, `windows on monitor ${monitor} with sticky=${sticky}`);
}

async function activateWorkspace(workspace) {
    const targetWorkspace = global.workspace_manager.get_workspace_by_index(workspace);
    const targetWindow = windows[EXPECTED_WORKSPACES.indexOf(workspace)];

    for (let elapsed = 0; elapsed < 8000; elapsed += 100) {
        targetWorkspace.activate_with_focus(targetWindow, global.get_current_time());
        await Scripting.waitLeisure();

        const active = global.workspace_manager.get_active_workspace_index();
        const activeMetaWorkspace = global.workspace_manager.get_active_workspace();
        if (active === workspace && targetWindow.located_on_workspace(activeMetaWorkspace)) return;

        await Scripting.sleep(100);
    }

    throw new Error(`timed out activating workspace ${workspace}: ${describeWindows()}`);
}

export function init() {
    console.log('hotplug test initialized');
    // ubuntu's headless session may never emit startup-complete
    GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 1, () => {
        Scripting.runPerfScript({ METRICS, run, finish }, null);
        return GLib.SOURCE_REMOVE;
    });
}

async function execute() {
    console.log('hotplug test started');
    await applyLayout(false);

    for (let index = 0; index < EXPECTED_WORKSPACES.length; index += 1) {
        const window = await createWindow();
        windows.push(window);

        const workspace = EXPECTED_WORKSPACES[index];
        if (workspace !== 0) {
            window.change_workspace_by_index(workspace, false);
            await Scripting.waitLeisure();
        }
    }

    await expectPlacement(0, false);
    const activeBeforeReconnect = global.workspace_manager.get_active_workspace_index();

    await applyLayout(true);
    await expectPlacement(1, false);

    const activeAfterReconnect = global.workspace_manager.get_active_workspace_index();
    if (activeAfterReconnect !== activeBeforeReconnect) {
        throw new Error(`reconnect changed active workspace from ${activeBeforeReconnect} to ${activeAfterReconnect}`);
    }

    await activateWorkspace(1);
    if (windows[0].located_on_workspace(global.workspace_manager.get_active_workspace())) {
        throw new Error(`browser remained visible on primary workspace 2: ${describeWindows()}`);
    }

    await activateWorkspace(3);
    const activeWorkspace = global.workspace_manager.get_active_workspace();
    if (windows[0].located_on_workspace(activeWorkspace) || windows[1].located_on_workspace(activeWorkspace)) {
        throw new Error(`wrong windows remained visible on primary workspace 4: ${describeWindows()}`);
    }

    await activateWorkspace(0);
    await applyLayout(false);
    await expectPlacement(0, false);

    await applyLayout(true);
    await expectPlacement(1, false);

    await Scripting.destroyTestWindows();
    console.log('hotplug reconnect, workspace visibility, and sticky state passed');
}

export function run() {
    if (!testPromise) testPromise = execute();
    return testPromise;
}

export function finish() {}

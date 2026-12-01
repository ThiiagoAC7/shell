import assert from 'node:assert/strict';
import test from 'node:test';

import { migrate_window } from '../target/window_migration.js';
import { StickyWindows } from '../target/sticky_windows.js';

class FakeWindow {
    monitor = 1;
    workspace = 0;
    sticky = false;
    calls = [];

    get_monitor() {
        return this.monitor;
    }

    get_workspace() {
        return { index: () => this.workspace };
    }

    is_on_all_workspaces() {
        return this.sticky;
    }

    move_to_monitor(monitor) {
        this.calls.push(`move:${monitor}`);
        this.monitor = monitor;
    }

    change_workspace_by_index(workspace, append) {
        this.calls.push(`workspace:${workspace}:${append}`);
        this.workspace = workspace;
    }

    stick() {
        this.calls.push('stick');
        this.sticky = true;
    }

    unstick() {
        this.calls.push('unstick');
        this.sticky = false;
    }
}

test('monitor migration precedes sticky reconciliation and workspace assignment', () => {
    const window = new FakeWindow();
    window.monitor = 0;
    window.workspace = 0;

    migrate_window(window, 1, 3, false, () => window.calls.push('reconcile'));

    assert.equal(window.monitor, 1);
    assert.equal(window.workspace, 3);
    assert.deepEqual(window.calls, ['move:1', 'reconcile', 'workspace:3:true']);
});

test('secondary migration keeps the normalized logical workspace', () => {
    const window = new FakeWindow();
    window.workspace = 4;

    migrate_window(window, 0, 0, true, () => {});

    assert.equal(window.monitor, 0);
    assert.equal(window.workspace, 4);
    assert.deepEqual(window.calls, ['move:0']);
});

test('browser stuck on secondary is unstuck before returning to a primary workspace', () => {
    const tracker = new StickyWindows();
    const window = new FakeWindow();

    migrate_window(window, 0, 0, true, () => tracker.entered_monitor(window, true));
    assert.equal(window.sticky, true);

    migrate_window(window, 1, 0, false, () => tracker.entered_monitor(window, false));

    assert.equal(window.monitor, 1);
    assert.equal(window.workspace, 0);
    assert.equal(window.sticky, false);
    assert.deepEqual(window.calls, ['move:0', 'stick', 'move:1', 'unstick']);
});

test('an unchanged primary window is not moved or reassigned', () => {
    const window = new FakeWindow();

    migrate_window(window, 1, 0, false, () => {});

    assert.deepEqual(window.calls, []);
});

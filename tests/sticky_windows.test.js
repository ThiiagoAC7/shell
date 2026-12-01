import assert from 'node:assert/strict';
import test from 'node:test';

import { StickyWindows } from '../target/sticky_windows.js';

class FakeWindow {
    sticky = false;
    calls = [];

    is_on_all_workspaces() {
        return this.sticky;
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

test('a window stuck by Pop Shell is unstuck when it returns to primary', () => {
    const tracker = new StickyWindows();
    const window = new FakeWindow();

    tracker.entered_monitor(window, true);
    assert.equal(window.sticky, true);

    tracker.entered_monitor(window, false);
    assert.equal(window.sticky, false);
    assert.deepEqual(window.calls, ['stick', 'unstick']);
});

test('user-requested sticky state is never owned or removed', () => {
    const tracker = new StickyWindows();
    const window = new FakeWindow();
    window.sticky = true;

    tracker.entered_monitor(window, true);
    tracker.entered_monitor(window, false);

    assert.equal(window.sticky, true);
    assert.deepEqual(window.calls, []);
});

test('repeated monitor transitions do not leak sticky ownership', () => {
    const tracker = new StickyWindows();
    const window = new FakeWindow();

    for (let iteration = 0; iteration < 3; iteration += 1) {
        tracker.entered_monitor(window, true);
        tracker.entered_monitor(window, true);
        tracker.entered_monitor(window, false);
        tracker.entered_monitor(window, false);

        assert.equal(window.sticky, false);
    }

    assert.deepEqual(window.calls, ['stick', 'unstick', 'stick', 'unstick', 'stick', 'unstick']);
});

test('restore only unstucks windows owned by Pop Shell', () => {
    const tracker = new StickyWindows();
    const owned = new FakeWindow();
    const user_sticky = new FakeWindow();
    user_sticky.sticky = true;

    tracker.entered_monitor(owned, true);
    tracker.entered_monitor(user_sticky, true);
    tracker.restore();

    assert.equal(owned.sticky, false);
    assert.equal(user_sticky.sticky, true);
    assert.deepEqual(owned.calls, ['stick', 'unstick']);
    assert.deepEqual(user_sticky.calls, []);
});

test('forget releases a destroyed window without changing its state', () => {
    const tracker = new StickyWindows();
    const window = new FakeWindow();

    tracker.entered_monitor(window, true);
    tracker.forget(window);
    tracker.entered_monitor(window, false);

    assert.equal(window.sticky, true);
    assert.deepEqual(window.calls, ['stick']);
});

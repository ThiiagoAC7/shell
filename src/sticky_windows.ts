export interface StickyWindow {
    is_on_all_workspaces(): boolean;
    stick(): void;
    unstick(): void;
}

export class StickyWindows<W extends StickyWindow> {
    private owned = new Set<W>();

    entered_monitor(window: W, secondary: boolean) {
        if (secondary) {
            if (!window.is_on_all_workspaces()) {
                window.stick();
                this.owned.add(window);
            }
            return;
        }

        if (this.owned.delete(window) && window.is_on_all_workspaces()) {
            window.unstick();
        }
    }

    forget(window: W) {
        this.owned.delete(window);
    }

    restore() {
        for (const window of this.owned) {
            if (window.is_on_all_workspaces()) window.unstick();
        }

        this.owned.clear();
    }
}

import type { PlaybackStatus } from "../../src/ui/messages";

/** What decides whether the toolbar may collapse to a pill (E2-3). */
export interface ToolbarUse {
  /** The setting readAloud.collapseToolbar. */
  enabled: boolean;
  status: PlaybackStatus;
  message: string;
  hovered: boolean;
  keyboardFocus: boolean;
  dragging: boolean;
}

export function mustStayOpen(use: ToolbarUse): boolean {
  return !use.enabled || use.status !== "idle" || use.message !== "" || use.hovered || use.keyboardFocus || use.dragging;
}

/** Keeps one side of the toolbar in the panel. When it doesn't fit, its start stays visible. */
export function keepInside(position: number, size: number, panelSize: number): number {
  return Math.max(0, Math.min(position, panelSize - size));
}

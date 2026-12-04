/**
 * Excalidraw 0.18 has no prop or child component for its toolbar, and it keeps the frame tool in «More
 * tools». The portal's own frame button lives in `slot`, put beside the shapes: before the divider that
 * precedes the «More tools» trigger (the desktop and the compact toolbar alike).
 *
 * shortcut: relies on Excalidraw's class names (`App-toolbar__extra-tools-trigger`, `Stack_horizontal`);
 * upgrade when Excalidraw lets a host add a toolbar tool, and re-check on every Excalidraw update.
 */
export function placeFrameTool(document: Document, slot: HTMLElement): void {
  if (slot.isConnected) return;
  const trigger = document.querySelector('.excalidraw .App-toolbar__extra-tools-trigger');
  const item = trigger?.closest('.App-toolbar .Stack_horizontal > *');
  const divider = item?.previousElementSibling;
  if (!divider?.classList.contains('App-toolbar__divider')) return;
  divider.before(slot);
}

import { placeFrameTool } from './frame-tool';

/** Excalidraw's toolbar as 0.18 renders it: shapes, a divider, then «More tools». */
function toolbar(): void {
  document.body.innerHTML = `
    <div class="excalidraw">
      <div class="Island App-toolbar">
        <div class="Stack Stack_horizontal">
          <label class="ToolIcon Shape">rectangle</label>
          <div class="App-toolbar__divider"></div>
          <button class="dropdown-menu-button App-toolbar__extra-tools-trigger"></button>
        </div>
      </div>
    </div>`;
}

describe('placeFrameTool', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('puts the frame button after the shapes, before the divider of «More tools»', () => {
    toolbar();
    const slot = document.createElement('span');

    placeFrameTool(document, slot);

    expect(slot.previousElementSibling?.textContent).toBe('rectangle');
    expect(slot.nextElementSibling?.classList).toContain('App-toolbar__divider');
  });

  it('leaves a placed button where it is', () => {
    toolbar();
    const slot = document.createElement('span');
    placeFrameTool(document, slot);
    const divider = slot.nextElementSibling;
    divider?.after(slot);

    placeFrameTool(document, slot);

    expect(slot.previousElementSibling).toBe(divider);
  });

  it('waits while the toolbar is not shown (view mode)', () => {
    const slot = document.createElement('span');

    placeFrameTool(document, slot);

    expect(slot.isConnected).toBe(false);
  });

  it('changes nothing when Excalidraw’s toolbar is not what it expects', () => {
    toolbar();
    document.querySelector('.App-toolbar__divider')?.remove();
    const slot = document.createElement('span');

    placeFrameTool(document, slot);

    expect(slot.isConnected).toBe(false);
  });
});

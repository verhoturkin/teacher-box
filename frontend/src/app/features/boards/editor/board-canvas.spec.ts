import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buttonByText, hostElement, readableText } from '@testing/dom';
import { FakeIsland, fakeExcalidraw } from '@testing/excalidraw-fake';
import { testProviders } from '@testing/setup';
import { BoardCanvas, BoardCanvasChange, BoardCanvasReady } from './board-canvas';
import { ExcalidrawLoader, ExcalidrawModules } from './excalidraw-loader';

describe('BoardCanvas', () => {
  let fixture: ComponentFixture<BoardCanvas>;
  let island: FakeIsland;
  let load: ReturnType<typeof vi.fn<() => Promise<ExcalidrawModules>>>;

  async function render(setup?: (canvas: ComponentFixture<BoardCanvas>) => void): Promise<void> {
    TestBed.configureTestingModule({
      imports: [BoardCanvas],
      providers: testProviders({ provide: ExcalidrawLoader, useValue: { load } }),
    });
    fixture = TestBed.createComponent(BoardCanvas);
    setup?.(fixture);
    await settle();
  }

  /** Lets the editor load (a promise after the first render) and shows the result. */
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  }

  beforeEach(() => {
    island = fakeExcalidraw();
    load = vi.fn(() => Promise.resolve(island.modules));
  });

  it('mounts Excalidraw with the scene, the portal theme and Russian', async () => {
    const scene = { elements: [], appState: { viewBackgroundColor: '#ffffff' } };
    await render((canvas) => {
      canvas.componentRef.setInput('scene', scene);
      canvas.componentRef.setInput('theme', 'dark');
    });

    const surface = hostElement(fixture).querySelector('.tb-board-canvas__surface');
    expect(island.containers).toEqual([surface]);
    expect(island.last()).toMatchObject({ initialData: scene, theme: 'dark', langCode: 'ru-RU' });
    expect(surface?.getAttribute('aria-busy')).toBe('false');
    expect(hostElement(fixture).querySelector('tb-load-state')).toBeNull();
  });

  it('shows the loading indicator until the editor arrives', async () => {
    load.mockReturnValue(new Promise(() => undefined));
    await render();

    expect(hostElement(fixture).querySelector('[role="status"]')).not.toBeNull();
    expect(hostElement(fixture).querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('follows the portal theme without remounting', async () => {
    await render();

    fixture.componentRef.setInput('theme', 'dark');
    await settle();

    expect(island.last().theme).toBe('dark');
    expect(island.containers).toHaveLength(1);
  });

  it('reports every change of the scene', async () => {
    await render();
    const changes: BoardCanvasChange[] = [];
    fixture.componentInstance.sceneChange.subscribe((change) => changes.push(change));
    const appState = { viewBackgroundColor: '#fff' };

    // Excalidraw calls onChange with its own objects; the canvas passes them on as they are.
    Reflect.apply(island.last().onChange ?? fail, undefined, [[], appState, {}]);

    expect(changes).toEqual([{ elements: [], appState, files: {} }]);
  });

  it('builds the portal menu, validates embeds and links, forwards loadMedia and hands out the editor API', async () => {
    const back = vi.fn();
    const loadMedia = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'not-found' as const }),
    );
    await render((canvas) => {
      canvas.componentRef.setInput('menu', [{ label: 'Вернуться к доскам', onSelect: back }]);
      canvas.componentRef.setInput('loadMedia', loadMedia);
    });
    const ready: BoardCanvasReady[] = [];
    fixture.componentInstance.ready.subscribe((value) => ready.push(value));
    const props = island.last();

    expect(island.menu.map((item) => item.label)).toEqual(['Вернуться к доскам']);
    island.menu[0]?.onSelect();
    expect(back).toHaveBeenCalled();
    expect(props.UIOptions?.canvasActions).toMatchObject({ loadScene: false, toggleTheme: null });
    expect(props.loadMedia).toBe(loadMedia);

    const validate = props.validateEmbeddable;
    expect(typeof validate).toBe('function');
    if (typeof validate === 'function') {
      expect(validate('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
      expect(validate('/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio')).toBe(
        true,
      );
      expect(validate('https://x')).toBe(false);
      expect(validate('javascript:alert(1)')).toBe(false);
    }

    const safeEvent = new CustomEvent('excalidraw-link', { cancelable: true });
    Reflect.apply(props.onLinkOpen ?? fail, undefined, [
      { link: 'https://example.com' },
      safeEvent,
    ]);
    expect(safeEvent.defaultPrevented).toBe(false);

    const unsafeEvent = new CustomEvent('excalidraw-link', { cancelable: true });
    Reflect.apply(props.onLinkOpen ?? fail, undefined, [
      { link: 'javascript:alert(1)' },
      unsafeEvent,
    ]);
    expect(unsafeEvent.defaultPrevented).toBe(true);

    const api = { id: 'api' };
    Reflect.apply(props.excalidrawAPI ?? fail, undefined, [api]);
    expect(ready).toEqual([{ api, modules: island.modules }]);
  });

  it('shows the others while they are on the board and reports this user’s cursor', async () => {
    await render();
    const moves: unknown[] = [];
    fixture.componentInstance.pointerMove.subscribe((move) => moves.push(move));
    expect(island.last().isCollaborating).toBe(false);

    fixture.componentRef.setInput('collaborating', true);
    await settle();
    Reflect.apply(island.last().onPointerUpdate ?? fail, undefined, [
      { pointer: { x: 1, y: 2, tool: 'laser' }, button: 'up', pointersMap: new Map() },
    ]);

    expect(island.last().isCollaborating).toBe(true);
    expect(moves).toEqual([{ x: 1, y: 2, tool: 'laser', button: 'up' }]);
  });

  it('puts the settings at the end of the menu', async () => {
    const grid = { label: 'Сетка', checked: true, onSelect: vi.fn() };
    await render((canvas) => {
      canvas.componentRef.setInput('settings', [grid]);
    });

    expect(island.settings).toEqual([grid]);
  });

  describe('mouse wheel', () => {
    function canvasIn(): HTMLCanvasElement {
      const canvas = document.createElement('canvas');
      hostElement(fixture).querySelector('.tb-board-canvas__surface')?.append(canvas);
      return canvas;
    }

    function wheels(target: EventTarget): WheelEvent[] {
      const seen: WheelEvent[] = [];
      target.addEventListener('wheel', (event) => {
        if (event instanceof WheelEvent) seen.push(event);
      });
      return seen;
    }

    it('zooms with a plain wheel over the canvas: Excalidraw gets its Ctrl + wheel', async () => {
      await render();
      const canvas = canvasIn();
      const seen = wheels(canvas);
      const wheel = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 3,
        deltaMode: 1,
        clientX: 10,
        clientY: 20,
      });

      canvas.dispatchEvent(wheel);

      expect(wheel.defaultPrevented).toBe(true);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ ctrlKey: true, deltaY: 120, deltaMode: 0, clientX: 10 });
    });

    it('scales pages to pixels too', async () => {
      await render();
      const canvas = canvasIn();
      const seen = wheels(canvas);

      canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 1, deltaMode: 2 }));

      expect(seen[0]).toMatchObject({ ctrlKey: true, deltaY: 800 });
    });

    it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }])(
      'leaves %o to Excalidraw',
      async (keys) => {
        await render();
        const canvas = canvasIn();
        const seen = wheels(canvas);

        canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100, ...keys }));

        expect(seen).toEqual([expect.objectContaining({ deltaY: 100, ...keys })]);
      },
    );

    it('scrolls in the touchpad mode and outside the canvas', async () => {
      await render((canvas) => {
        canvas.componentRef.setInput('wheel', 'scroll');
      });
      const canvas = canvasIn();
      const seen = wheels(canvas);
      canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 }));
      expect(seen).toEqual([expect.objectContaining({ ctrlKey: false })]);

      fixture.componentRef.setInput('wheel', 'zoom');
      const toolbar = document.createElement('div');
      canvas.after(toolbar);
      const outside = wheels(toolbar);
      toolbar.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 }));
      expect(outside).toEqual([expect.objectContaining({ ctrlKey: false })]);
    });

    it('stops listening with the component', async () => {
      await render();
      const host = hostElement(fixture);
      const canvas = canvasIn();
      fixture.destroy();
      const seen = wheels(canvas);
      host.append(canvas);

      canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 }));

      expect(seen).toEqual([expect.objectContaining({ ctrlKey: false })]);
    });
  });

  describe('right-button pan', () => {
    function canvasIn(): HTMLCanvasElement {
      const canvas = document.createElement('canvas');
      hostElement(fixture).querySelector('.tb-board-canvas__surface')?.append(canvas);
      return canvas;
    }

    function attachApi(initial = { scrollX: 10, scrollY: 20, zoom: 2 }) {
      const state = {
        scrollX: initial.scrollX,
        scrollY: initial.scrollY,
        zoom: { value: initial.zoom },
      };
      const updateScene = vi.fn((update: { appState?: { scrollX?: number; scrollY?: number } }) => {
        if (update.appState?.scrollX !== undefined) state.scrollX = update.appState.scrollX;
        if (update.appState?.scrollY !== undefined) state.scrollY = update.appState.scrollY;
      });
      const api = { getAppState: () => state, updateScene };
      Reflect.apply(island.last().excalidrawAPI ?? fail, undefined, [api]);
      return { state, updateScene };
    }

    it('pans scaled by zoom past the threshold, sets grabbing cursor and suppresses contextmenu', async () => {
      await render((canvas) => {
        canvas.componentRef.setInput('pan', 'right');
      });
      const canvas = canvasIn();
      canvas.style.cursor = 'crosshair';
      const { state, updateScene } = attachApi({ scrollX: 10, scrollY: 20, zoom: 2 });

      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 100, clientY: 100 }),
      );
      window.dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 103, clientY: 102 }),
      );
      expect(updateScene).not.toHaveBeenCalled();
      expect(canvas.style.cursor).toBe('crosshair');

      const drag = new MouseEvent('mousemove', {
        bubbles: true,
        cancelable: true,
        clientX: 110,
        clientY: 120,
      });
      window.dispatchEvent(drag);
      expect(drag.defaultPrevented).toBe(true);
      expect(canvas.style.cursor).toBe('grabbing');
      expect(document.body.style.cursor).toBe('grabbing');
      expect(state).toMatchObject({ scrollX: 15, scrollY: 30 });

      window.dispatchEvent(
        new MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          clientX: 116,
          clientY: 124,
        }),
      );
      expect(state).toMatchObject({ scrollX: 18, scrollY: 32 });

      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
      expect(canvas.style.cursor).toBe('crosshair');
      expect(document.body.style.cursor).toBe('');

      const menuReached = vi.fn();
      canvas.addEventListener('contextmenu', menuReached);
      const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      canvas.dispatchEvent(contextMenu);
      expect(contextMenu.defaultPrevented).toBe(true);
      expect(menuReached).not.toHaveBeenCalled();
    });

    it('lets a plain right-click below the threshold open the context menu', async () => {
      await render((canvas) => {
        canvas.componentRef.setInput('pan', 'right');
      });
      const canvas = canvasIn();
      const { updateScene } = attachApi();

      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 50, clientY: 50 }),
      );
      window.dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 52, clientY: 52 }),
      );
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));

      const menuReached = vi.fn();
      canvas.addEventListener('contextmenu', menuReached);
      const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      canvas.dispatchEvent(contextMenu);

      expect(updateScene).not.toHaveBeenCalled();
      expect(contextMenu.defaultPrevented).toBe(false);
      expect(menuReached).toHaveBeenCalledTimes(1);
    });

    it('leaves right-drag alone in middle-button mode', async () => {
      await render();
      const canvas = canvasIn();
      const { updateScene } = attachApi();

      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 10, clientY: 10 }),
      );
      window.dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 50, clientY: 50 }),
      );
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
      const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      canvas.dispatchEvent(contextMenu);

      expect(updateScene).not.toHaveBeenCalled();
      expect(contextMenu.defaultPrevented).toBe(false);
    });

    it('ignores non-canvas targets and non-right mouse buttons', async () => {
      await render((canvas) => {
        canvas.componentRef.setInput('pan', 'right');
      });
      const canvas = canvasIn();
      const { updateScene } = attachApi();
      const input = document.createElement('input');
      const video = document.createElement('video');
      canvas.after(input, video);

      for (const target of [input, video]) {
        target.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 10, clientY: 10 }),
        );
        window.dispatchEvent(
          new MouseEvent('mousemove', { bubbles: true, clientX: 40, clientY: 40 }),
        );
        window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
      }
      for (const button of [0, 1]) {
        canvas.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, button, clientX: 10, clientY: 10 }),
        );
        window.dispatchEvent(
          new MouseEvent('mousemove', { bubbles: true, clientX: 40, clientY: 40 }),
        );
        window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button }));
      }

      expect(updateScene).not.toHaveBeenCalled();
    });

    it('falls back to scale 1 when zoom is non-positive and resets suppression on next mousedown', async () => {
      await render((canvas) => {
        canvas.componentRef.setInput('pan', 'right');
      });
      const canvas = canvasIn();
      const { state } = attachApi({ scrollX: 0, scrollY: 0, zoom: 0 });

      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 0, clientY: 0 }),
      );
      window.dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 20 }),
      );
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
      expect(state).toMatchObject({ scrollX: 10, scrollY: 20 });

      // No contextmenu fired after that drag; a fresh plain right-click must still open the menu.
      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 10, clientY: 20 }),
      );
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
      const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      canvas.dispatchEvent(contextMenu);
      expect(contextMenu.defaultPrevented).toBe(false);
    });

    it('cleans up active drag on blur, mode switch and destroy', async () => {
      await render((canvas) => {
        canvas.componentRef.setInput('pan', 'right');
      });
      const canvas = canvasIn();
      const { updateScene } = attachApi();

      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 0, clientY: 0 }),
      );
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 0 }));
      expect(canvas.style.cursor).toBe('grabbing');
      window.dispatchEvent(new Event('blur'));
      expect(canvas.style.cursor).toBe('');
      updateScene.mockClear();
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 30, clientY: 0 }));
      expect(updateScene).not.toHaveBeenCalled();

      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 0, clientY: 0 }),
      );
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 0 }));
      fixture.componentRef.setInput('pan', 'middle');
      await settle();
      expect(canvas.style.cursor).toBe('');

      fixture.componentRef.setInput('pan', 'right');
      await settle();
      canvas.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 2, clientX: 0, clientY: 0 }),
      );
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 0 }));
      fixture.destroy();
      expect(canvas.style.cursor).toBe('');
      expect(document.body.style.cursor).toBe('');
    });
  });

  it('offers to retry when the editor did not load', async () => {
    load.mockRejectedValueOnce(new Error('offline'));
    await render();

    expect(readableText(hostElement(fixture))).toContain('Не удалось загрузить доску');
    expect(island.containers).toEqual([]);

    buttonByText(hostElement(fixture), 'Повторить').click();
    await settle();

    expect(load).toHaveBeenCalledTimes(2);
    expect(island.containers).toHaveLength(1);
    expect(hostElement(fixture).querySelector('tb-load-state')).toBeNull();
  });

  it('unmounts the editor with the component', async () => {
    await render();

    fixture.destroy();

    expect(island.unmounted).toBe(1);
  });

  it('does not mount when it is gone before the editor arrives', async () => {
    let arrive: (modules: ExcalidrawModules) => void = () => undefined;
    load.mockReturnValue(
      new Promise((resolve) => {
        arrive = resolve;
      }),
    );
    await render();

    fixture.destroy();
    arrive(island.modules);
    await Promise.resolve();

    expect(island.containers).toEqual([]);
  });
});

function fail(): never {
  throw new Error('Excalidraw got no onChange');
}

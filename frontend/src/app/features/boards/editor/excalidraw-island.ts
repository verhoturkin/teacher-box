import {
  Excalidraw,
  MainMenu,
  convertToExcalidrawElements,
  exportToBlob,
  reconcileElements,
  useHandleLibrary,
} from '@excalidraw/excalidraw';
import type { RemoteExcalidrawElement } from '@excalidraw/excalidraw/data/reconcile';
import type {
  ExcalidrawEmbeddableElement,
  NonDeleted,
  NonDeletedExcalidrawElement,
  OrderedExcalidrawElement,
} from '@excalidraw/excalidraw/element/types';
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  type ReactElement,
  type ReactNode,
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { SHARED_T } from '@shared/i18n/texts';
import {
  type BoardMediaErrorReason,
  type BoardMediaLoader,
  type PortalMediaKind,
  mediaErrorMessage,
  parseBoardEmbed,
  resolvePortalMediaKind,
} from './board-embeds';
import type {
  BoardEditorProps,
  BoardLibrary,
  BoardMenuItem,
  BoardMenuSetting,
  ExcalidrawModules,
} from './excalidraw-loader';
import { placeFrameTool } from './frame-tool';
import { T } from '../i18n/texts';

/**
 * React, ReactDOM and Excalidraw for the board editor (ADR-0028). Loaded only through `ExcalidrawLoader`
 * (dynamic `import()` of this file). Static imports on purpose: esbuild hands a code-split CommonJS module
 * (React) to a dynamic `import()` as its default export only, while static imports get the named exports.
 */
export const EXCALIDRAW_MODULES: ExcalidrawModules = {
  createRoot: (container) => createRoot(container),
  createElement: (type, props) => createElement(type, props),
  Excalidraw: BoardExcalidraw,
  mainMenu: (items, settings) =>
    createElement(
      MainMenu,
      { key: 'main-menu' },
      ...items.map((item, index) =>
        menuItem(item, undefined, `item-${String(index)}-${item.label}`),
      ),
      createElement(MainMenu.Separator, { key: 'separator' }),
      createElement(MainMenu.DefaultItems.SaveAsImage, { key: 'image' }),
      createElement(MainMenu.DefaultItems.Export, { key: 'export' }),
      createElement(MainMenu.DefaultItems.SearchMenu, { key: 'search' }),
      createElement(MainMenu.DefaultItems.ChangeCanvasBackground, { key: 'background' }),
      createElement(MainMenu.DefaultItems.ClearCanvas, { key: 'clear' }),
      createElement(MainMenu.DefaultItems.Help, { key: 'help' }),
      ...(settings.length > 0
        ? [
            createElement(MainMenu.Separator, { key: 'settings' }),
            ...settings.map((setting, index) =>
              menuSetting(
                setting,
                `setting-${String(index)}-${'items' in setting ? setting.title : setting.label}`,
              ),
            ),
          ]
        : []),
    ),
  reconcileElements: (local, remote, appState) =>
    isRemote(remote) ? reconcileElements(local, remote, appState) : [...local],
  exportPreview: (elements, appState, files) =>
    previewExporter()({
      elements,
      appState: { ...appState, exportBackground: true },
      files,
      mimeType: 'image/png',
      maxWidthOrHeight: PREVIEW_SIZE,
      exportPadding: 16,
    }),
  convertToExcalidrawElements: (skeletons) =>
    convertToExcalidrawElements([...skeletons], { regenerateIds: true }),
};

/** The longer side of a preview, pixels: sharp in a card of the materials feed. */
const PREVIEW_SIZE = 800;

/**
 * `exportToBlob` comes from `@excalidraw/utils`, whose declarations the package does not ship: its type
 * cannot be resolved, so it is checked and typed here.
 */
type PreviewExporter = (options: {
  elements: readonly NonDeletedExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
  mimeType: 'image/png';
  maxWidthOrHeight: number;
  exportPadding: number;
}) => Promise<Blob>;

function previewExporter(): PreviewExporter {
  const exporter: unknown = exportToBlob;
  if (!isPreviewExporter(exporter)) throw new Error('Excalidraw has no exportToBlob');
  return exporter;
}

function isPreviewExporter(value: unknown): value is PreviewExporter {
  return typeof value === 'function';
}

function menuSetting(setting: BoardMenuSetting, key: string): ReactNode {
  return 'items' in setting
    ? createElement(MainMenu.Group, {
        key,
        title: setting.title,
        children: setting.items.map((item, index) =>
          menuItem(item, 'menuitemradio', `${key}-${String(index)}-${item.label}`),
        ),
      })
    : menuItem(setting, 'menuitemcheckbox', key);
}

/** An item of the menu; a setting shows a check mark when on and tells it to screen readers. */
function menuItem(
  item: BoardMenuItem,
  role: 'menuitemradio' | 'menuitemcheckbox' | undefined,
  key: string,
): ReactNode {
  const setting = role !== undefined;
  return createElement(MainMenu.Item, {
    key,
    onSelect: () => {
      item.onSelect();
    },
    children: item.label,
    ...(setting
      ? {
          role,
          'aria-checked': item.checked === true,
          selected: item.checked === true,
          icon: createElement('i', {
            className: item.checked === true ? 'tb-i tb-i-check' : 'tb-i',
            'aria-hidden': true,
          }),
        }
      : {}),
  });
}

/**
 * Excalidraw with the user's library and custom embed renderer (ADR-0028, ADR-0079): libraries from
 * libraries.excalidraw.com stay disabled, and embeddables render only allowlisted video hosts or
 * authenticated portal audio/video players.
 */
function BoardExcalidraw({
  library,
  loadMedia,
  excalidrawAPI,
  children,
  ...props
}: BoardEditorProps) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const adapter = useMemo(() => (library ? libraryAdapter(library) : undefined), [library]);
  useHandleLibrary({
    excalidrawAPI: adapter ? api : null,
    adapter: adapter ?? libraryAdapter(NO_LIBRARY),
    validateLibraryUrl: () => false,
  });
  const renderEmbeddable = useCallback(
    (element: NonDeleted<ExcalidrawEmbeddableElement>): ReactElement =>
      renderBoardEmbeddable(element, loadMedia),
    [loadMedia],
  );
  return createElement(
    Excalidraw,
    {
      ...props,
      renderEmbeddable,
      excalidrawAPI: (ready) => {
        setApi(ready);
        excalidrawAPI?.(ready);
      },
    },
    children,
    api ? createElement(FrameTool, { key: 'frame-tool', api }) : null,
  );
}

/**
 * Renders an embeddable element without ever falling back to Excalidraw's default iframe (ADR-0079):
 * allowed video hosts get a normalized CSP-compliant iframe; portal media gets an authenticated
 * native `<video controls>` or `<audio controls>` player; anything else renders an error state.
 */
function renderBoardEmbeddable(
  element: NonDeleted<ExcalidrawEmbeddableElement>,
  loadMedia: BoardMediaLoader | undefined,
): ReactElement {
  const origin = typeof window === 'undefined' ? undefined : window.location.origin;
  const embed = parseBoardEmbed(element.link, origin);
  if (embed?.kind === 'video-host') {
    return createElement('iframe', {
      className: 'excalidraw__embeddable tb-board-embed__frame',
      src: embed.embedUrl,
      title: T.editor.embedVideo,
      allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture',
      allowFullScreen: true,
      referrerPolicy: 'strict-origin-when-cross-origin',
      loading: 'lazy',
    });
  }
  if (embed?.kind === 'portal-media' && loadMedia !== undefined) {
    return createElement(PortalMediaEmbed, {
      key: `${element.id}:${embed.textbookId}`,
      textbookId: embed.textbookId,
      mediaKind: embed.mediaKind,
      loadMedia,
    });
  }
  return createElement(
    'div',
    { className: 'excalidraw__embeddable tb-board-embed tb-board-embed--error', role: 'alert' },
    createElement('i', { className: 'tb-i tb-i-warning', 'aria-hidden': true }),
    createElement('span', { className: 'tb-board-embed__text' }, T.editor.embedUnavailable),
  );
}

type PortalMediaState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly url: string; readonly kind: PortalMediaKind }
  | { readonly status: 'error'; readonly reason: BoardMediaErrorReason };

/** Loads an authenticated portal media blob into a revoked-on-unmount object URL for `<video>`/`<audio>`. */
function PortalMediaEmbed({
  textbookId,
  mediaKind,
  loadMedia,
}: {
  readonly textbookId: string;
  readonly mediaKind: PortalMediaKind | null;
  readonly loadMedia: BoardMediaLoader;
}): ReactElement {
  const [state, setState] = useState<PortalMediaState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setState({ status: 'loading' });
    void loadMedia(textbookId)
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setState({ status: 'error', reason: result.reason });
          return;
        }
        objectUrl = URL.createObjectURL(result.blob);
        setState({
          status: 'ready',
          url: objectUrl,
          kind: resolvePortalMediaKind(mediaKind, result.blob.type),
        });
      })
      .catch(() => {
        if (active) setState({ status: 'error', reason: 'failed' });
      });
    return () => {
      active = false;
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    };
  }, [textbookId, mediaKind, loadMedia, attempt]);

  if (state.status === 'loading') {
    return createElement(
      'div',
      { className: 'excalidraw__embeddable tb-board-embed tb-board-embed--status', role: 'status' },
      createElement('span', { className: 'tb-board-embed__text' }, T.editor.embedLoading),
    );
  }
  if (state.status === 'error') {
    return createElement(
      'div',
      { className: 'excalidraw__embeddable tb-board-embed tb-board-embed--error', role: 'alert' },
      createElement('i', { className: 'tb-i tb-i-warning', 'aria-hidden': true }),
      createElement('span', { className: 'tb-board-embed__text' }, mediaErrorMessage(state.reason)),
      state.reason === 'failed'
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'tb-board-embed__retry',
              onClick: () => {
                setAttempt((count) => count + 1);
              },
            },
            SHARED_T.common.retry,
          )
        : null,
    );
  }
  if (state.kind === 'audio') {
    return createElement(
      'div',
      { className: 'excalidraw__embeddable tb-board-embed tb-board-embed--audio' },
      createElement('audio', {
        className: 'tb-board-embed__audio',
        controls: true,
        preload: 'metadata',
        src: state.url,
        'aria-label': T.editor.embedAudio,
        onError: () => {
          setState({ status: 'error', reason: 'failed' });
        },
      }),
    );
  }
  return createElement(
    'div',
    { className: 'excalidraw__embeddable tb-board-embed tb-board-embed--video' },
    createElement('video', {
      className: 'tb-board-embed__video',
      controls: true,
      playsInline: true,
      preload: 'metadata',
      src: state.url,
      'aria-label': T.editor.embedVideo,
      onError: () => {
        setState({ status: 'error', reason: 'failed' });
      },
    }),
  );
}

/**
 * The frame tool beside the shapes, not only in «More tools» (`frame-tool.ts` says why it is ours). It
 * copies Excalidraw's own shape button: a radio of the same group, the «F» shortcut in its corner.
 */
function FrameTool({ api }: { api: ExcalidrawImperativeAPI }) {
  const [slot] = useState(() => document.createElement('span'));
  const [active, setActive] = useState(false);
  useEffect(() => {
    slot.style.display = 'contents';
    const sync = (appState: AppState) => {
      placeFrameTool(document, slot);
      setActive(appState.activeTool.type === 'frame');
    };
    sync(api.getAppState());
    const unsubscribe = api.onChange((_elements, appState) => {
      sync(appState);
    });
    return () => {
      unsubscribe();
      slot.remove();
    };
  }, [api, slot]);
  const label = T.editor.frame;
  return createPortal(
    createElement(
      'label',
      { className: 'ToolIcon Shape tb-frame-tool', title: `${label} — F` },
      createElement('input', {
        className: 'ToolIcon_type_radio ToolIcon_size_medium',
        type: 'radio',
        name: 'editor-current-shape',
        checked: active,
        'aria-label': label,
        'aria-keyshortcuts': 'F',
        onChange: () => {
          api.setActiveTool({ type: 'frame' });
        },
      }),
      createElement(
        'div',
        { className: 'ToolIcon__icon' },
        FRAME_ICON,
        createElement('span', { className: 'ToolIcon__keybinding' }, 'F'),
      ),
    ),
    slot,
  );
}

/** Excalidraw's own frame icon (Tabler «frame»), which the package does not export. */
const FRAME_ICON = createElement(
  'svg',
  {
    'aria-hidden': true,
    focusable: false,
    role: 'img',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
  createElement('path', { d: 'M4 7h16M4 17h16M7 4v16M17 4v16' }),
);

const NO_LIBRARY: BoardLibrary = {
  load: () => Promise.resolve([]),
  save: () => Promise.resolve(),
};

function libraryAdapter(library: BoardLibrary) {
  return {
    load: async () => ({ libraryItems: await library.load() }),
    save: ({ libraryItems }: { libraryItems: Parameters<BoardLibrary['save']>[0] }) =>
      library.save(libraryItems),
  };
}

/** Elements from the server are what Excalidraw calls remote: the brand only marks where they came from. */
function isRemote(
  elements: readonly OrderedExcalidrawElement[],
): elements is readonly RemoteExcalidrawElement[] {
  return Array.isArray(elements);
}

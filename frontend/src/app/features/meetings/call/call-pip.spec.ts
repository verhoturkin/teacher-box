import { openPip, pipSupported, tryOpenPip } from './call-pip';

describe('call-pip', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects support and rejects when Document Picture-in-Picture is absent', async () => {
    vi.stubGlobal('documentPictureInPicture', undefined);
    expect(pipSupported()).toBe(false);
    const el = document.createElement('div');
    await expect(openPip(el, () => undefined)).rejects.toThrow('not supported');
    await expect(tryOpenPip(el, () => undefined)).resolves.toBeNull();
  });

  it('returns null from tryOpenPip when user activation expires', async () => {
    const requestWindow = vi.fn(() =>
      Promise.reject(new DOMException('Requires user activation', 'NotAllowedError')),
    );
    vi.stubGlobal('documentPictureInPicture', { requestWindow });
    expect(pipSupported()).toBe(true);

    const el = document.createElement('div');
    await expect(tryOpenPip(el, () => undefined)).resolves.toBeNull();
    expect(requestWindow).toHaveBeenCalledWith({ width: 480, height: 360 });
  });

  it('moves the element to the floating window and restores it on pagehide', async () => {
    const floating = Object.assign(new EventTarget(), {
      document: document.implementation.createHTMLDocument(),
    });
    vi.stubGlobal('documentPictureInPicture', {
      requestWindow: vi.fn(() => Promise.resolve(floating)),
    });
    const parent = document.createElement('div');
    const el = document.createElement('section');
    const sibling = document.createElement('span');
    parent.append(el, sibling);
    const closed = vi.fn();

    const win = await tryOpenPip(el, closed);
    expect(win).toBe(floating);
    expect(floating.document.body.firstChild).toBe(el);

    floating.dispatchEvent(new Event('pagehide'));
    expect(parent.firstChild).toBe(el);
    expect(el.nextSibling).toBe(sibling);
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

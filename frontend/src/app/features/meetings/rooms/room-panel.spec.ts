import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Clipboard } from '@angular/cdk/clipboard';
import { MessageService } from 'primeng/api';
import { buttonByText, hostElement } from '@testing/dom';
import { aRoom } from '@testing/meetings-fixtures';
import { MeetingRoom, RoomOwnerRef } from '../data-access/meetings.models';
import { RoomPanel } from './room-panel';
import { testProviders } from '@testing/setup';

const MARIA: RoomOwnerRef = { type: 'STUDENT', id: 's-1', name: 'Мария' };

describe('RoomPanel', () => {
  let fixture: ComponentFixture<RoomPanel>;
  let backend: HttpTestingController;
  let host: HTMLElement;
  let add: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RoomPanel], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    add = vi.spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(RoomPanel);
    host = hostElement(fixture);
  });

  afterEach(() => {
    backend.verify();
    fixture.destroy();
  });

  async function show(
    rooms: MeetingRoom[],
    owner: RoomOwnerRef = MARIA,
    calls: 'OK' | 'OFF' = 'OFF',
  ): Promise<RoomPanel> {
    fixture.componentRef.setInput('owner', owner);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/meetings/rooms').flush(rooms);
    backend.expectOne('/api/teacher/meetings/calls').flush({ status: calls, rooms: [] });
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  it('shows nothing without an owner', async () => {
    await fixture.whenStable();
    expect(host.textContent.trim()).toBe('');
  });

  it('is a card of its own on the Профиль tab', async () => {
    await show([aRoom({ ownerId: 's-1' })]);
    expect(host.querySelector('p-card')?.textContent).toContain('Видеовстреча');
    expect(host.querySelector('p-card #room-link')).not.toBeNull();
    expect(buttonByText(host, 'Отправить ученику')).toBeTruthy();
  });

  it('drops its card inside another one', async () => {
    fixture.componentRef.setInput('bare', true);
    await show([aRoom({ ownerId: 's-1' })]);
    expect(host.querySelector('p-card')).toBeNull();
    expect(buttonByText(host, 'Отправить ученику')).toBeTruthy();
  });

  it('saves a pasted link', async () => {
    const panel = await show([aRoom({ ownerId: 'other' })]);
    expect(host.textContent).toContain('Ссылка на видеовстречу не задана');
    expect(() => buttonByText(host, 'Отправить ученику')).toThrow();

    expect(host.querySelector('#room-link')).toBeNull();
    buttonByText(host, 'Своя ссылка').click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(host.querySelector('#room-link'));

    panel.link.setValue('zoom');
    await fixture.whenStable();
    expect(host.textContent).toContain('Ссылка должна начинаться с http:// или https://');
    panel.save();
    backend.expectNone('/api/teacher/meetings/rooms');

    panel.link.setValue(' https://zoom.us/j/1 ');
    await fixture.whenStable();
    buttonByText(host, 'Добавить ссылку').click();
    const request = backend.expectOne({ method: 'PUT', url: '/api/teacher/meetings/rooms' });
    expect(request.request.body).toEqual({
      studentId: 's-1',
      groupId: null,
      joinUrl: 'https://zoom.us/j/1',
    });
    request.flush(aRoom({ ownerId: 's-1', telemost: false, joinUrl: 'https://zoom.us/j/1' }));
    await fixture.whenStable();
    expect(host.querySelector('.tb-list__title')?.textContent.trim()).toBe('zoom.us');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('https://zoom.us/j/1');
    expect(panel.link.value).toBe('https://zoom.us/j/1');
    expect(buttonByText(host, 'Заменить ссылку').disabled).toBe(true);
  });

  it('saves the link with Enter', async () => {
    const panel = await show([]);
    buttonByText(host, 'Своя ссылка').click();
    await fixture.whenStable();
    panel.link.setValue('https://zoom.us/j/2');
    host
      .querySelector('#room-link')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    backend
      .expectOne({ method: 'PUT', url: '/api/teacher/meetings/rooms' })
      .flush(aRoom({ ownerId: 's-1' }));
  });

  it('copies, sends and removes a room', async () => {
    const room = aRoom({ ownerId: 's-1' });
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    await show([room]);
    expect(host.textContent).toContain('Заменить ссылку');
    expect(() => buttonByText(host, 'Своя ссылка')).toThrow();

    buttonByText(host, 'Копировать ссылку').click();
    expect(copy).toHaveBeenCalledWith(room.joinUrl);
    buttonByText(host, 'Отправить ученику').click();
    backend.expectOne('/api/teacher/meetings/rooms/s-1/share').flush({ recipients: 1 });
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'Ссылка отправлена, получателей: 1' }),
    );

    buttonByText(host, 'Удалить ссылку').click();
    backend.expectOne({ method: 'DELETE', url: '/api/teacher/meetings/rooms/s-1' }).flush(null);
    await fixture.whenStable();
    expect(() => buttonByText(host, 'Удалить ссылку')).toThrow();
    expect(host.querySelector('#room-link')).toBeNull();
    expect(buttonByText(host, 'Своя ссылка')).toBeTruthy();
  });

  it('explains why the link was not saved', async () => {
    const panel = await show([aRoom({ ownerId: 'g-1', ownerType: 'GROUP' })], {
      type: 'GROUP',
      id: 'g-1',
      name: 'ОГЭ',
    });
    expect(host.textContent).toContain('Отправить группе');

    panel.link.setValue('https://zoom.us/j/3');
    panel.save();
    backend
      .expectOne('/api/teacher/meetings/rooms')
      .flush(
        { status: 404, code: 'meetings.group-not-found' },
        { status: 404, statusText: 'Not Found' },
      );
    await fixture.whenStable();

    expect(host.textContent).toContain('Группа не найдена');
  });

  it('says when the room could not be loaded', async () => {
    fixture.componentRef.setInput('owner', MARIA);
    await fixture.whenStable();
    backend
      .expectOne('/api/teacher/meetings/rooms')
      .flush(null, { status: 500, statusText: 'Error' });
    expect(backend.expectOne('/api/teacher/meetings/calls').cancelled).toBe(true);
    await fixture.whenStable();

    expect(host.textContent).toContain('Не удалось загрузить видеовстречу');
  });

  it('ignores the answer for an owner that is no longer shown', async () => {
    fixture.componentRef.setInput('owner', MARIA);
    await fixture.whenStable();
    const stale = backend.expectOne('/api/teacher/meetings/rooms');
    const staleCalls = backend.expectOne('/api/teacher/meetings/calls');
    fixture.componentRef.setInput('owner', { type: 'STUDENT', id: 's-2', name: 'Борис' });
    await fixture.whenStable();
    stale.flush([aRoom({ ownerId: 's-1' })]);
    staleCalls.flush({ status: 'OFF', rooms: [] });
    backend.expectOne('/api/teacher/meetings/rooms').flush([]);
    backend.expectOne('/api/teacher/meetings/calls').flush({ status: 'OFF', rooms: [] });
    await fixture.whenStable();

    expect(host.textContent).not.toContain('telemost.yandex.ru/j/');
  });

  it('uses the room of the portal without a link and sends its link', async () => {
    await show([], MARIA, 'OK');

    expect(host.textContent).toContain('Комната портала');
    expect(host.querySelector('#room-link')).toBeNull();
    buttonByText(host, 'Отправить ученику').click();
    backend.expectOne('/api/teacher/meetings/rooms/s-1/share').flush({ recipients: 1 });
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'Ссылка отправлена, получателей: 1' }),
    );
  });

  it('names an external link by its host, or by the link itself', async () => {
    await show([aRoom({ ownerId: 's-1', joinUrl: 'https://[bad' })], MARIA, 'OK');

    expect(host.textContent).not.toContain('Комната портала');
    expect(host.querySelector('.tb-list__title')?.textContent.trim()).toBe('https://[bad');
  });

  it('works as with calls off when their status is unknown', async () => {
    fixture.componentRef.setInput('owner', MARIA);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/meetings/rooms').flush([]);
    backend
      .expectOne('/api/teacher/meetings/calls')
      .flush(null, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(host.textContent).toContain('Ссылка на видеовстречу не задана');
  });
});

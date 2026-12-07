import { Clipboard } from '@angular/cdk/clipboard';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import {
  bodyText,
  buttonByText,
  hostElement,
  readableText,
  requireElement,
  typeInto,
} from '@testing/dom';
import { Portal } from '@core/portal/portal';
import { ExternalNavigation } from '@shared/navigation/external-navigation';
import { GoogleCalendarStatus } from '../data-access/schedule.models';
import { GoogleCalendarPanel } from './google-calendar-panel';
import { testProviders } from '@testing/setup';
import { portalInfo } from '@testing/portal-fixtures';
import { calendarFeed } from '@testing/schedule-fixtures';

function googleStatus(overrides: Partial<GoogleCalendarStatus> = {}): GoogleCalendarStatus {
  return {
    clientConfigured: false,
    clientId: null,
    status: 'NOT_CONNECTED',
    busyEnabled: false,
    lastError: null,
    lastSyncAt: null,
    connectedAt: null,
    callbackPath: '/api/public/schedule/google/callback',
    ...overrides,
  };
}

describe('GoogleCalendarPanel', () => {
  let fixture: ComponentFixture<GoogleCalendarPanel>;
  let backend: HttpTestingController;
  let navigation: ExternalNavigation;

  function setUp(result: string | null = null): void {
    TestBed.configureTestingModule({
      imports: [GoogleCalendarPanel],
      providers: testProviders({
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            queryParamMap: convertToParamMap(result === null ? {} : { google: result }),
          },
        },
      }),
    });
    backend = TestBed.inject(HttpTestingController);
    navigation = TestBed.inject(ExternalNavigation);
    vi.spyOn(navigation, 'origin').mockReturnValue('https://school.example.com');
    TestBed.inject(Portal).set(
      portalInfo({ name: 'Уроки Марии', address: 'https://school.example.com' }),
    );
    vi.spyOn(navigation, 'go').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(GoogleCalendarPanel);
  }

  afterEach(() => {
    backend.verify();
  });

  async function render(status: GoogleCalendarStatus): Promise<HTMLElement> {
    fixture.detectChanges();
    backend.expectOne('/api/teacher/schedule/google').flush(status);
    backend.expectOne('/api/me/schedule/feed').flush(calendarFeed());
    await fixture.whenStable();
    return hostElement(fixture);
  }

  it('merges Google Calendar and the subscription link into one card', async () => {
    setUp();
    const host = await render(googleStatus());
    const text = readableText(host);

    expect(text).toContain('Занятия в вашем календаре');
    expect(text).toContain('Занятия появляются сразу');
    expect(text).toContain('Ссылка-подписка');
    expect(text).toContain('Подходит для любого календаря');
    // the embedded subscription has no card and no lead of its own
    expect(text).not.toContain('Подписка на календарь');
    expect(text).not.toContain('Занятия могут появляться в календаре на телефоне');
    expect(host.querySelectorAll('.p-card')).toHaveLength(1);
    expect(buttonByText(host, 'Получить ссылку')).toBeTruthy();
  });

  it('shows one line until the teacher opens the setup dialog, then saves the client', async () => {
    setUp();
    const host = await render(googleStatus({ lastError: 'Google token 400' }));
    expect(readableText(host)).toContain('Не подключён');
    expect(readableText(host)).toContain('Google token 400');
    expect(bodyText()).not.toContain('Google Calendar API');

    buttonByText(host, 'Подключить Google').click();
    await fixture.whenStable();
    expect(navigation.go).not.toHaveBeenCalled();
    const text = bodyText();
    expect(text).toContain('Подключение Google Календаря');
    expect(text).toContain('Google Calendar API');
    expect(text).toContain('Publish app');
    expect(document.body.querySelector<HTMLInputElement>('tb-copy-field input')?.value).toBe(
      'https://school.example.com/api/public/schedule/google/callback',
    );

    typeInto(requireElement(document.body, '#google-client-id', HTMLInputElement), ' id-1 ');
    typeInto(requireElement(document.body, '#google-client-secret', HTMLInputElement), 'secret');
    await fixture.whenStable();
    buttonByText(document.body, 'Сохранить').click();

    const request = backend.expectOne({
      method: 'PUT',
      url: '/api/teacher/schedule/google/client',
    });
    expect(request.request.body).toEqual({ clientId: 'id-1', clientSecret: 'secret' });
    request.flush(googleStatus({ clientConfigured: true, clientId: 'id-1' }));
    await fixture.whenStable();
    expect(readableText(host)).toContain('отдельный календарь «Уроки Марии»');
  });

  it('copies the redirect address', async () => {
    setUp();
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    const host = await render(googleStatus());
    buttonByText(host, 'Подключить Google').click();
    await fixture.whenStable();

    requireElement(
      document.body,
      'button[aria-label="Копировать адрес"]',
      HTMLButtonElement,
    ).click();

    expect(copy).toHaveBeenCalledWith(
      'https://school.example.com/api/public/schedule/google/callback',
    );
    expect(TestBed.inject(MessageService).add).toHaveBeenCalled();
  });

  it('opens Google’s consent page', async () => {
    setUp();
    const host = await render(googleStatus({ clientConfigured: true, clientId: 'id-1' }));
    expect(readableText(host)).toContain('отдельный календарь «Уроки Марии»');
    requireElement(host, '#google-busy', HTMLInputElement).click();
    await fixture.whenStable();

    buttonByText(host, 'Подключить Google').click();

    const request = backend.expectOne('/api/teacher/schedule/google/authorize');
    expect(request.request.body).toEqual({ origin: 'https://school.example.com', busy: true });
    request.flush({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=s' });
    expect(navigation.go).toHaveBeenCalledWith(
      'https://accounts.google.com/o/oauth2/v2/auth?state=s',
    );
  });

  it('lets the teacher change the client in the dialog', async () => {
    setUp();
    const host = await render(
      googleStatus({ clientConfigured: true, lastError: 'Google token 400' }),
    );
    expect(readableText(host)).toContain('Google token 400');

    buttonByText(host, 'Изменить OAuth-клиент').click();
    await fixture.whenStable();
    expect(bodyText()).toContain('Client secret');
    buttonByText(document.body, 'Отмена').click();
    await fixture.whenStable();
    expect(readableText(host)).toContain('Подключить Google');
  });

  it('shows the connection, syncs and disconnects', async () => {
    setUp('connected');
    const host = await render(
      googleStatus({
        clientConfigured: true,
        status: 'CONNECTED',
        busyEnabled: true,
        connectedAt: '2026-10-01T10:00:00Z',
        lastSyncAt: '2026-10-01T10:05:00Z',
        lastError: 'Google update event 429',
      }),
    );
    const text = readableText(host);
    expect(text).toContain('Google Календарь подключён');
    expect(text).toContain('Подключён');
    expect(text).toContain('Последняя синхронизация');
    expect(text).toContain('Занятость из вашего основного календаря');
    expect(text).toContain('Google update event 429');

    buttonByText(host, 'Синхронизировать сейчас').click();
    backend
      .expectOne({ method: 'POST', url: '/api/teacher/schedule/google/sync' })
      .flush({ changed: 3 });
    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'Изменено событий: 3' }),
    );
    backend.expectOne('/api/teacher/schedule/google').flush(googleStatus({ status: 'CONNECTED' }));
    await fixture.whenStable();

    buttonByText(host, 'Отключить').click();
    backend.expectOne({ method: 'DELETE', url: '/api/teacher/schedule/google' }).flush(null);
    backend
      .expectOne('/api/teacher/schedule/google')
      .flush(googleStatus({ clientConfigured: true }));
    await fixture.whenStable();
    expect(readableText(host)).toContain('Изменить OAuth-клиент');
    expect(readableText(host)).not.toContain('Google Календарь подключён.');
  });

  it('asks to reconnect and reports the answers of Google', async () => {
    setUp('denied');
    const host = await render(googleStatus({ clientConfigured: true, status: 'NEEDS_RECONNECT' }));

    expect(readableText(host)).toContain('Google больше не принимает доступ портала');
    expect(readableText(host)).toContain('Доступ к календарю не предоставлен');
  });

  it('ignores an unknown answer and stops waiting on errors', async () => {
    setUp('something');
    const host = await render(googleStatus({ clientConfigured: true }));
    expect(readableText(host)).not.toContain('Доступ');

    buttonByText(host, 'Подключить Google').click();
    backend
      .expectOne('/api/teacher/schedule/google/authorize')
      .flush(null, { status: 422, statusText: 'Unprocessable' });
    buttonByText(host, 'Изменить OAuth-клиент').click();
    await fixture.whenStable();
    buttonByText(document.body, 'Сохранить').click();
    backend.expectNone('/api/teacher/schedule/google/client');
    typeInto(requireElement(document.body, '#google-client-id', HTMLInputElement), 'id');
    typeInto(requireElement(document.body, '#google-client-secret', HTMLInputElement), 'secret');
    await fixture.whenStable();
    buttonByText(document.body, 'Сохранить').click();
    backend
      .expectOne('/api/teacher/schedule/google/client')
      .flush(null, { status: 422, statusText: 'Unprocessable' });
    await fixture.whenStable();
    expect(bodyText()).toContain('Client ID');
    expect(navigation.go).not.toHaveBeenCalled();
  });

  it('stops waiting when the sync fails', async () => {
    setUp();
    const host = await render(googleStatus({ clientConfigured: true, status: 'CONNECTED' }));

    buttonByText(host, 'Синхронизировать сейчас').click();
    backend
      .expectOne('/api/teacher/schedule/google/sync')
      .flush(null, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(buttonByText(host, 'Синхронизировать сейчас').disabled).toBe(false);
  });
});

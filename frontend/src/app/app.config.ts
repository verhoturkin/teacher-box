import { DOCUMENT, registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeEnGb from '@angular/common/locales/en-GB';
import localeRu from '@angular/common/locales/ru';
import {
  ApplicationConfig,
  ErrorHandler,
  LOCALE_ID,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { ConfirmationService, MessageService, Translation } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { routes } from './app.routes';
import { searchSources } from './search-sources';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { ReportingErrorHandler } from '@core/errors/reporting-error-handler';
import { AuthService } from '@core/auth/auth.service';
import { apiErrorInterceptor } from '@core/http/api-error.interceptor';
import { PASS_THROUGH } from '@core/a11y/pass-through';
import { Language, language, locale } from '@core/i18n/language';
import { languageInterceptor } from '@core/i18n/language.interceptor';
import { PRIMENG_EN } from '@core/i18n/primeng-en';
import { PRIMENG_RU } from '@core/i18n/primeng-ru';
import { NEW_MESSAGE_DIALOG } from '@core/notifications/new-message';
import { NOTIFICATIONS_SHEET_CONTENT } from '@core/notifications/notifications-sheet-state';
import { Portal } from '@core/portal/portal';
import { SEARCH_SOURCES } from '@core/search/search';
import { AppTitleStrategy } from '@core/routing/app-title-strategy';
import { focusPages } from '@core/routing/page-focus';
import { scrollPages } from '@core/routing/page-scroll';
import { startPageTransition } from '@core/routing/page-transitions';
import { TeacherBoxPreset } from '@core/theme/teacher-box-preset';
import { SystemBars } from '@core/theme/system-bars';
import { DARK_CLASS, ThemeMode } from '@core/theme/theme-mode';
import { applyTooltipDefaults } from '@shared/ui/tooltip-defaults';

applyTooltipDefaults();
registerLocaleData(localeRu);
registerLocaleData(localeEnGb);

/** Built-in texts of PrimeNG in each language of the interface (ADR-0035). */
const PRIMENG_TEXTS: Readonly<Record<Language, Translation>> = { ru: PRIMENG_RU, en: PRIMENG_EN };

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled' }),
      // pages fade through or slide on M3E springs; browsers without view transitions swap them
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: startPageTransition,
      }),
    ),
    // Order matters: the error toast sees the final result after the auth retry.
    provideHttpClient(
      withInterceptors([apiErrorInterceptor, languageInterceptor, authInterceptor]),
    ),
    ConfirmationService,
    // installable app (ADR-0051): the shell is cached, `/api` is never; production build only
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(scrollPages),
    provideAppInitializer(focusPages),
    provideAppInitializer(() => inject(AuthService).restore()),
    provideAppInitializer(() => inject(Portal).load()),
    provideAppInitializer(() => {
      inject(DOCUMENT).documentElement.lang = language();
      inject(ThemeMode).apply();
      inject(SystemBars);
    }),
    providePrimeNG({
      theme: {
        preset: TeacherBoxPreset,
        // PrimeNG's CSS goes into `@layer primeng` (ADR-0065); its style comes first in <head>, so it also
        // declares the order of styles/_layers.scss. Unlayered styles win over both layers.
        options: {
          darkModeSelector: `.${DARK_CLASS}`,
          cssLayer: { name: 'primeng', order: 'base, primeng' },
        },
      },
      translation: PRIMENG_TEXTS[language()],
      pt: PASS_THROUGH,
      ripple: true,
    }),
    MessageService,
    // the bell's sheet in the frame shows the tabs of the notifications feature, loaded when it opens
    {
      provide: NOTIFICATIONS_SHEET_CONTENT,
      useValue: () =>
        import('@features/notifications/parts').then((m) => m.NotificationsSheetContent),
    },
    // the teacher's new message to students over any page («Создать › Сообщение»), loaded when asked for
    {
      provide: NEW_MESSAGE_DIALOG,
      useValue: () => import('@features/notifications/parts').then((m) => m.NewMessageDialog),
    },
    // the teacher's global search reads the lists of the features when it opens
    { provide: SEARCH_SOURCES, useValue: searchSources },
    { provide: LOCALE_ID, useFactory: locale },
    { provide: TitleStrategy, useClass: AppTitleStrategy },
  ],
};

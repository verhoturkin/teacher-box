import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  model,
  signal,
} from '@angular/core';
import { ListRow } from '@shared/ui/list-row';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonDirective, ButtonIcon, ButtonLabel } from 'primeng/button';
import { Card } from 'primeng/card';
import { Textarea } from 'primeng/textarea';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { quietContext } from '@core/http/api-error.interceptor';
import { EmptyState } from '@shared/ui/empty-state';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { IdentityApi, StudentTag } from '@features/identity/parts';
import { T } from './i18n/texts';

/** Where «Настроить теги» and «Создать теги» lead. */
export const TAGS_SETTINGS = '/teacher/settings/students';

/**
 * The tags of a student in the profile form of their card (sketch Main, ADR-0055, 488.11): one M3 list row per
 * tag — the lead icon on tertiary container when the AI takes the tag, on secondary container when it does
 * not — with an outlined select of the values («Не задан» first) or a filled text field for a text tag; the
 * choices go to `values` and are written with the rest of the profile by its «Сохранить». Beside the rows
 * «Что увидит ИИ». Without tags it tells what they are for and leads to the settings.
 */
@Component({
  selector: 'tb-student-tags-fields',
  imports: [
    ListRow,
    ButtonDirective,
    ButtonIcon,
    ButtonLabel,
    Card,
    EmptyState,
    FormsModule,
    Textarea,
    LoadStateView,
    RouterLink,
    Select,
    Tag,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <tb-load-state [state]="state" [what]="t.what" (retry)="load()">
      @if (tags().length === 0) {
        <tb-empty-state icon="tb-i-sell" [title]="t.emptyTitle" [hint]="t.emptyHint">
          <a pButton severity="secondary" [routerLink]="settings">
            <i pButtonIcon class="tb-i tb-i-add" aria-hidden="true"></i>
            <span pButtonLabel>{{ t.create }}</span>
          </a>
        </tb-empty-state>
      } @else {
        <div class="tb-student-tags">
          <p-card class="tb-student-tags__card">
            <ng-template #title>
              <span class="tb-student-tags__title"
                ><span>{{ t.title }}</span>
                <span class="tb-student-tags__note"
                  ><i class="tb-i tb-i-visibility_off" aria-hidden="true"></i>{{ t.private }}</span
                ></span
              >
            </ng-template>
            <ul class="tb-tiles tb-student-tags__list" [attr.aria-label]="t.title">
              @for (tag of tags(); track tag.id) {
                <li tbListRow class="tb-tile">
                  <i
                    class="tb-i tb-tile__icon"
                    [class.tb-i-auto_awesome]="tag.useInAi"
                    [class.tb-i-sell]="!tag.useInAi"
                    [class.tb-student-tags__ai]="tag.useInAi"
                    aria-hidden="true"
                  ></i>
                  <span class="tb-tile__text">
                    <b>{{ tag.name }}</b>
                    <span>{{
                      tag.useInAi ? t.forAi : tag.kind === 'TEXT' ? t.forYou : t.forFilter
                    }}</span>
                  </span>
                  @if (tag.kind === 'TEXT') {
                    <div class="tb-field tb-student-tags__field">
                      <label [for]="'tag-text-' + tag.id">{{ t.text }}</label>
                      <textarea
                        pTextarea
                        #field
                        rows="1"
                        [autoResize]="true"
                        [id]="'tag-text-' + tag.id"
                        maxlength="120"
                        autocomplete="off"
                        [value]="values()[tag.id] ?? ''"
                        (input)="choose(tag, field.value)"
                        (keydown.enter)="$event.preventDefault()"
                      ></textarea>
                    </div>
                  } @else {
                    <p-select
                      class="tb-student-tags__select"
                      [ariaLabel]="tag.name"
                      [options]="optionsOf(tag)"
                      optionLabel="label"
                      optionValue="id"
                      appendTo="body"
                      [ngModel]="values()[tag.id] ?? null"
                      (ngModelChange)="choose(tag, $event)"
                    />
                  }
                </li>
              }
            </ul>
            <div class="tb-student-tags__foot">
              <a pButton [text]="true" [routerLink]="settings">
                <i pButtonIcon class="tb-i tb-i-settings" aria-hidden="true"></i>
                <span pButtonLabel>{{ t.settings }}</span>
              </a>
            </div>
          </p-card>

          <p-card class="tb-student-tags__ai-card">
            <ng-template #title>
              <span class="tb-student-tags__title"
                ><i class="tb-i tb-i-auto_awesome" aria-hidden="true"></i>{{ t.aiTitle }}</span
              >
            </ng-template>
            @if (seen().length > 0) {
              <p class="tb-student-tags__text">{{ t.aiIntro }}</p>
              <div class="tb-student-tags__seen">
                @for (pair of seen(); track pair) {
                  <p-tag styleClass="tb-student-tags__chip" [value]="pair" />
                }
              </div>
              <p class="tb-student-tags__hint">{{ t.aiHint }}</p>
            } @else {
              <p class="tb-student-tags__text">{{ t.aiEmpty }}</p>
            }
          </p-card>
        </div>
      }
    </tb-load-state>
  `,
  styles: `
    .tb-student-tags {
      display: flex;
      flex-wrap: wrap;
      gap: var(--tb-space-4);
      align-items: flex-start;
    }

    .tb-student-tags__card {
      flex: 999 1 28rem;
      min-inline-size: 0;
    }

    .tb-student-tags__ai-card {
      flex: 1 1 18rem;
      max-inline-size: 22rem;
    }

    .tb-student-tags__title {
      display: flex;
      align-items: center;
      gap: var(--tb-space-2);
    }

    .tb-student-tags__title > :first-child:not(.tb-i) {
      flex: 1;
    }

    .tb-student-tags__note {
      display: inline-flex;
      align-items: center;
      gap: var(--tb-space-1);
      color: var(--p-md-on-surface-variant);
      font: var(--tb-type-label-m);
      letter-spacing: var(--tb-tracking-label-m);

      > .tb-i {
        font-size: 1rem;
      }
    }

    .tb-student-tags__list {
      margin: 0 0 var(--tb-space-3);
      padding: 0;
      list-style: none;
    }

    /* tertiary container: the colour of the AI everywhere (sketch TagElements) */
    .tb-student-tags__ai {
      background: var(--p-md-tertiary-container);
      color: var(--p-md-on-tertiary-container);
    }

    .tb-student-tags__select {
      flex: none;
      inline-size: 10.5rem;
    }

    /* a free text needs more room than a value: it takes two thirds of the row and wraps onto new lines (ours) */
    .tb-student-tags__field {
      flex: 2 1 0;
      min-inline-size: 0;
      max-inline-size: 32rem;
    }

    .tb-student-tags__foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--tb-space-2);
    }

    .tb-student-tags__text,
    .tb-student-tags__hint {
      margin: 0 0 var(--tb-space-3);
      font: var(--tb-type-body-m);
      letter-spacing: var(--tb-tracking-body-m);
    }

    .tb-student-tags__hint {
      color: var(--p-md-on-surface-variant);
      font: var(--tb-type-label-m);
      letter-spacing: var(--tb-tracking-label-m);
    }

    .tb-student-tags__seen {
      display: flex;
      flex-wrap: wrap;
      gap: var(--tb-space-1);
      margin-block-end: var(--tb-space-3);
    }

    /* a long value wraps inside the card instead of pushing it wider */
    .tb-student-tags__chip {
      max-inline-size: 100%;
      overflow-wrap: anywhere;
      white-space: normal;
      background: var(--p-md-tertiary-container);
      color: var(--p-md-on-tertiary-container);
    }

    /* a phone: the select takes its own line under the name (the sketch PhoneTags keeps it at the end; ours) */
    @media (width < 600px) {
      .tb-student-tags__select {
        inline-size: 8rem;
      }
    }
  `,
})
export class StudentTagsFields implements OnInit {
  protected readonly t = T.studentTags;
  protected readonly settings = TAGS_SETTINGS;
  private readonly api = inject(IdentityApi);

  /** The values the form holds by the tag id: the value of a list tag, the typed text of a text tag. */
  readonly values = model.required<Readonly<Record<string, string>>>();

  protected readonly state = new LoadState();
  protected readonly tags = signal<readonly StudentTag[]>([]);

  /** «Уровень английского: B1» for the tags the AI takes and the student has. */
  protected readonly seen = computed(() =>
    this.tags().flatMap((tag) => {
      const set = this.values()[tag.id];
      const text = set?.trim();
      const value =
        tag.kind === 'TEXT'
          ? text === ''
            ? undefined
            : text
          : tag.values.find((item) => item.id === set)?.label;
      return tag.useInAi && value !== undefined ? [this.t.pair(tag.name, value)] : [];
    }),
  );

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.api
      .listTags(quietContext())
      .pipe(this.state.track())
      .subscribe((list) => {
        this.tags.set(list);
      });
  }

  protected optionsOf(tag: StudentTag): { id: string | null; label: string }[] {
    return [{ id: null, label: this.t.none }, ...tag.values];
  }

  /** `valueId` — the value of a list tag or the text of a text tag; `null` or an empty text clears the tag. */
  choose(tag: StudentTag, valueId: string | null): void {
    const next = Object.fromEntries(Object.entries(this.values()).filter(([id]) => id !== tag.id));
    if (valueId !== null && valueId !== '') {
      next[tag.id] = valueId;
    }
    this.values.set(next);
  }
}

/** The tags as the server keeps them: texts trimmed, blank ones dropped. */
export function savedTags(values: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([id, value]) => [id, value.trim()] as const)
      .filter(([, value]) => value !== ''),
  );
}

/** The same tags and values in both sets. */
export function sameTags(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const left = savedTags(a);
  const right = savedTags(b);
  const ids = Object.keys(left);
  return ids.length === Object.keys(right).length && ids.every((id) => left[id] === right[id]);
}

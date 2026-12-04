import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injectable,
  Signal,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Button } from 'primeng/button';
import { SHARED_T } from '@shared/i18n/texts';

/** The form of a card's Профиль as the card's tab row drives it (488.11a). */
export interface CardForm {
  /** The form differs from the saved data. */
  readonly changed: Signal<boolean>;
  /** «Сохранить» is writing. */
  readonly pending: Signal<boolean>;
  save(): void;
  cancel(): void;
}

/**
 * Provided by a card (the student's, the group's): its Профиль binds its form here while it lives, and the
 * tab row shows «Отмена» · «Сохранить» for it and the dot on the tab.
 */
@Injectable()
export class CardSave {
  readonly form = signal<CardForm | null>(null);
  /** The bound form has changes: the tab row shows the pair and the dot. */
  changed(): boolean {
    return this.form()?.changed() ?? false;
  }
}

/** Called in the injection context of a card's Профиль: binds its form to the card's tab row. */
export function bindCardForm(form: CardForm): void {
  const save = inject(CardSave);
  // an effect runs once the tab's inputs are set: the card reads `changed`, which reads them
  effect(() => {
    save.form.set(form);
  });
  inject(DestroyRef).onDestroy(() => {
    save.form.set(null);
  });
}

/**
 * «Отмена» · «Сохранить» at the end of a card's tab row while the bound Профиль has changes (488.11a): the
 * reference is the full-screen dialog's header — the confirming action closest to the trailing edge, the
 * dismissing one before it (M3); filled «Сохранить» and the pair hidden without changes are ours.
 */
@Component({
  selector: 'tb-card-save-actions',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tb-card-save-actions' },
  template: `
    @if (cardSave.form(); as form) {
      @if (form.changed()) {
        <p-button
          [label]="c.cancel"
          severity="secondary"
          [text]="true"
          [disabled]="form.pending()"
          (onClick)="form.cancel()"
        />
        <p-button [label]="c.save" [loading]="form.pending()" (onClick)="form.save()" />
      }
    }
  `,
})
export class CardSaveActions {
  protected readonly c = SHARED_T.common;
  protected readonly cardSave = inject(CardSave);
}

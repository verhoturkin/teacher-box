import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { hostElement } from '@testing/dom';
import { testProviders } from '@testing/setup';
import { PortalNameField } from './portal-name-field';

@Component({
  imports: [PortalNameField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<tb-portal-name-field [control]="control" />`,
})
class Host {
  readonly control = new FormControl('', { nonNullable: true });
}

describe('PortalNameField', () => {
  it('marks the input filled when the control is reset after render', async () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const input = hostElement(fixture).querySelector('input');
    if (input === null) {
      throw new Error('No input');
    }
    expect(input.classList).not.toContain('p-filled');

    fixture.componentInstance.control.reset('Teacher Box');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(input.value).toBe('Teacher Box');
    expect(input.classList).toContain('p-filled');
  });
});

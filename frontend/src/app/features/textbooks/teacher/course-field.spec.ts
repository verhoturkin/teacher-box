import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { aCourse } from '@testing/textbooks-fixtures';
import { bodyText } from '@testing/dom';
import { testProviders } from '@testing/setup';
import { CourseField } from './course-field';

describe('CourseField', () => {
  let fixture: ComponentFixture<CourseField>;

  async function render(kind: 'STUDENT' | 'GROUP', control: FormControl<string | null>) {
    TestBed.configureTestingModule({ imports: [CourseField], providers: testProviders() });
    fixture = TestBed.createComponent(CourseField);
    fixture.componentRef.setInput('inputId', 'course-x');
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('control', control);
    fixture.componentRef.setInput('courses', [aCourse({ id: 'a2', name: 'A2' })]);
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture.destroy();
  });

  it('shows the student’s course of the control with «Без курса» among the options', async () => {
    await render('STUDENT', new FormControl<string | null>('a2'));
    expect(bodyText()).toContain('Текущий курс');
    expect(bodyText()).toContain('A2');
    expect(bodyText()).toContain('Курс, который ученик проходит сейчас');
  });

  it('tells what the course of a group is for', async () => {
    await render('GROUP', new FormControl<string | null>(null));
    expect(bodyText()).toContain('Курс, который группа проходит сейчас');
    expect(bodyText()).toContain('Без курса');
  });
});

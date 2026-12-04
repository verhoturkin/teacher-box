import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { hostElement, readableText } from '@testing/dom';
import { myTask } from '@testing/homework-fixtures';
import { testProviders } from '@testing/setup';
import { StudentReviewChip } from './student-review-chip';

describe('StudentReviewChip', () => {
  let fixture: ComponentFixture<StudentReviewChip>;
  let backend: HttpTestingController;

  async function render(): Promise<void> {
    TestBed.configureTestingModule({ imports: [StudentReviewChip], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentReviewChip);
    fixture.componentRef.setInput('studentId', 's-1');
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture.destroy();
    backend.verify();
  });

  it('counts the works waiting for review', async () => {
    await render();
    backend
      .expectOne('/api/teacher/homework/students/s-1/tasks')
      .flush([
        myTask({ taskId: 'a', status: 'SUBMITTED' }),
        myTask({ taskId: 'b', status: 'SUBMITTED' }),
        myTask({ taskId: 'c', status: 'ASSIGNED' }),
        myTask({ taskId: 'd', status: 'ACCEPTED' }),
      ]);
    await fixture.whenStable();

    expect(readableText(hostElement(fixture))).toBe('2 задания на проверке');
  });

  it('shows nothing without works to review or when the read fails', async () => {
    await render();
    backend.expectOne('/api/teacher/homework/students/s-1/tasks').flush([myTask()]);
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('tb-assist-chip')).toBeNull();

    fixture.componentRef.setInput('studentId', 's-2');
    await fixture.whenStable();
    backend
      .expectOne('/api/teacher/homework/students/s-2/tasks')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('tb-assist-chip')).toBeNull();
  });
});

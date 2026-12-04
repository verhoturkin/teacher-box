import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { hostElement, readableText } from '@testing/dom';
import { groupLesson, scheduledLesson } from '@testing/schedule-fixtures';
import { testProviders } from '@testing/setup';
import { toIsoDate } from '@shared/dates/iso-date';
import { ScheduledLesson } from '../data-access/schedule.models';
import { StudentNextLessonChip } from './student-next-lesson-chip';

const HOUR = 3_600_000;

function inHours(hours: number): { startsAt: string; endsAt: string } {
  const start = Date.now() + hours * HOUR;
  return {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + HOUR).toISOString(),
  };
}

describe('StudentNextLessonChip', () => {
  let fixture: ComponentFixture<StudentNextLessonChip>;
  let backend: HttpTestingController;

  async function render(): Promise<void> {
    TestBed.configureTestingModule({
      imports: [StudentNextLessonChip],
      providers: testProviders(),
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentNextLessonChip);
    fixture.componentRef.setInput('of', { studentId: 's-1' });
    await fixture.whenStable();
  }

  function answer(lessons: ScheduledLesson[]): void {
    const request = backend.expectOne((r) => r.url === '/api/teacher/schedule/lessons');
    expect(request.request.params.get('studentId')).toBe('s-1');
    expect(request.request.params.get('from')).toBe(toIsoDate(new Date()));
    request.flush(lessons);
  }

  afterEach(() => {
    vi.useRealTimers();
    fixture.destroy();
    backend.verify();
  });

  it('names the nearest planned lesson, skipping the cancelled and the past ones', async () => {
    // At noon a lesson in half an hour is still today (after 23:30 it would be tomorrow).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date().setHours(12, 0, 0, 0));
    await render();
    answer([
      scheduledLesson({ id: 'later', ...inHours(48) }),
      groupLesson({ id: 'soon', ...inHours(0.5) }),
      scheduledLesson({ id: 'cancelled', ...inHours(0.25), status: 'CANCELLED' }),
      scheduledLesson({ id: 'past', ...inHours(-3) }),
    ]);
    await fixture.whenStable();

    expect(readableText(hostElement(fixture))).toMatch(/^Занятие: Сегодня, \d\d:\d\d$/);
    expect(hostElement(fixture).querySelector('tb-assist-chip .tb-i-event')).not.toBeNull();
  });

  it('shows nothing when none is planned and reads again on a new revision', async () => {
    await render();
    answer([]);
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('tb-assist-chip')).toBeNull();

    fixture.componentRef.setInput('revision', 1);
    await fixture.whenStable();
    answer([scheduledLesson(inHours(30))]);
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('tb-assist-chip')).not.toBeNull();
  });

  it('shows nothing when the read fails', async () => {
    await render();
    backend
      .expectOne((r) => r.url === '/api/teacher/schedule/lessons')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('tb-assist-chip')).toBeNull();
  });

  it('reads the lessons of a group', async () => {
    await render();
    answer([]);
    fixture.componentRef.setInput('of', { groupId: 'g-1' });
    await fixture.whenStable();
    const request = backend.expectOne((r) => r.url === '/api/teacher/schedule/lessons');
    expect(request.request.params.get('groupId')).toBe('g-1');
    request.flush([]);
  });
});

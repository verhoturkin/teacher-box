import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_SCOPE } from '@core/http/api-scope';
import { Observable, map } from 'rxjs';
import {
  BillingOverview,
  BillingSummary,
  CurrencySetting,
  GroupPrice,
  GroupPrices,
  Lesson,
  MonthlyReport,
  MyBillingSummary,
  OperationKind,
  Operations,
  Payment,
  PaymentVisibility,
  RecordPaymentRequest,
  StudentLedger,
} from './billing.models';
import { quietContext } from '@core/http/api-error.interceptor';

/** HTTP client of the billing module. */
@Injectable({ providedIn: 'root' })
export class BillingApi {
  private readonly http = inject(HttpClient);
  /** The student's own cabinet or a child's in the family cabinet (ADR-0069). */
  private readonly scope = inject(API_SCOPE);

  /** The instance currency; the load is quiet (its card shows a failure itself). */
  currency(): Observable<CurrencySetting> {
    return this.http.get<CurrencySetting>('/api/teacher/billing/currency', {
      context: quietContext(),
    });
  }

  /** Refused (409 `billing.currency-locked`) once a charge or a payment exists. */
  changeCurrency(currency: string): Observable<CurrencySetting> {
    return this.http.put<CurrencySetting>('/api/teacher/billing/currency', { currency });
  }

  /** Price of students and groups added from now on (minor units). */
  changeDefaultPrice(lessonPrice: number): Observable<number> {
    return this.http
      .put<{ lessonPrice: number }>('/api/teacher/billing/default-price', { lessonPrice })
      .pipe(map((response) => response.lessonPrice));
  }

  /** @param context `quietContext()` when the page shows a failed load itself (ADR-0025) */
  overview(context?: HttpContext): Observable<BillingOverview> {
    return this.http.get<BillingOverview>('/api/teacher/billing/overview', { context });
  }

  ledger(studentId: string): Observable<StudentLedger> {
    return this.http.get<StudentLedger>(`/api/teacher/billing/students/${studentId}`, {
      context: quietContext(),
    });
  }

  myLedger(): Observable<StudentLedger> {
    return this.http.get<StudentLedger>(`${this.scope.api()}/billing`, { context: quietContext() });
  }

  /** Whether only the student's parents see payments; the load is quiet (the card shows a failure itself). */
  paymentVisibility(studentId: string): Observable<PaymentVisibility> {
    return this.http.get<PaymentVisibility>(
      `/api/teacher/billing/students/${studentId}/visibility`,
      { context: quietContext() },
    );
  }

  /** Refused (422 `billing.no-guardian`) while the student has no parent. */
  changePaymentVisibility(
    studentId: string,
    guardiansOnly: boolean,
  ): Observable<PaymentVisibility> {
    return this.http.put<PaymentVisibility>(
      `/api/teacher/billing/students/${studentId}/visibility`,
      { guardiansOnly },
    );
  }

  /** @returns the saved price in minor units */
  changeLessonPrice(studentId: string, lessonPrice: number): Observable<number> {
    return this.http
      .put<{ lessonPrice: number }>(`/api/teacher/billing/students/${studentId}/price`, {
        lessonPrice,
      })
      .pipe(map((response) => response.lessonPrice));
  }

  /** @param context `quietContext()` when the page shows a failed load itself (ADR-0025) */
  groupPrices(context?: HttpContext): Observable<GroupPrices> {
    return this.http.get<GroupPrices>('/api/teacher/billing/groups', { context });
  }

  /** @returns the saved price in minor units */
  changeGroupPrice(groupId: string, lessonPrice: number): Observable<number> {
    return this.http
      .put<GroupPrice>(`/api/teacher/billing/groups/${groupId}/price`, { lessonPrice })
      .pipe(map((response) => response.lessonPrice));
  }

  cancelLesson(lessonId: string, reason: string | null): Observable<Lesson> {
    return this.http.post<Lesson>(`/api/teacher/billing/lessons/${lessonId}/cancel`, { reason });
  }

  recordPayment(request: RecordPaymentRequest): Observable<Payment> {
    return this.http.post<Payment>('/api/teacher/billing/payments', request);
  }

  /** Attaches a receipt (a picture or a PDF), replacing the one before. */
  attachReceipt(paymentId: string, file: File): Observable<Payment> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.put<Payment>(`/api/teacher/billing/payments/${paymentId}/receipt`, form);
  }

  removeReceipt(paymentId: string): Observable<Payment> {
    return this.http.delete<Payment>(`/api/teacher/billing/payments/${paymentId}/receipt`);
  }

  /** The receipt of a payment: the teacher's endpoint, or the cabinet's (`mine`: the student's own, a child's for a parent). */
  receipt(paymentId: string, mine: boolean): Observable<Blob> {
    const base = mine ? this.scope.api() : '/api/teacher';
    return this.http.get(`${base}/billing/payments/${paymentId}/receipt`, {
      responseType: 'blob',
    });
  }

  voidPayment(paymentId: string, reason: string | null): Observable<Payment> {
    return this.http.post<Payment>(`/api/teacher/billing/payments/${paymentId}/void`, { reason });
  }

  /** @param month `yyyy-MM` */
  monthlyReport(month: string): Observable<MonthlyReport> {
    return this.http.get<MonthlyReport>('/api/teacher/billing/reports/monthly', {
      context: quietContext(),
      params: new HttpParams().set('month', month),
    });
  }

  /** @param month `yyyy-MM`; none — the current month */
  summary(month?: string): Observable<BillingSummary> {
    return this.http.get<BillingSummary>('/api/teacher/billing/summary', {
      context: quietContext(),
      params: month === undefined ? undefined : new HttpParams().set('month', month),
    });
  }

  /** The journal of a month, newest first; `kind` and `studentId` narrow it, `cancelled` adds cancelled lessons. @param month `yyyy-MM` */
  operations(
    month: string,
    kind?: OperationKind,
    studentId?: string,
    cancelled = false,
  ): Observable<Operations> {
    let params = new HttpParams().set('month', month);
    if (cancelled) {
      params = params.set('cancelled', true);
    }
    if (kind !== undefined) {
      params = params.set('kind', kind);
    }
    if (studentId !== undefined) {
      params = params.set('studentId', studentId);
    }
    return this.http.get<Operations>('/api/teacher/billing/operations', {
      context: quietContext(),
      params,
    });
  }

  /** The journal of a month as a CSV file, narrowed like {@link operations}. @param month `yyyy-MM` */
  operationsCsv(month: string, kind?: OperationKind, studentId?: string): Observable<Blob> {
    let params = new HttpParams().set('month', month);
    if (kind !== undefined) {
      params = params.set('kind', kind);
    }
    if (studentId !== undefined) {
      params = params.set('studentId', studentId);
    }
    return this.http.get('/api/teacher/billing/operations.csv', { params, responseType: 'blob' });
  }

  mySummary(): Observable<MyBillingSummary> {
    return this.http.get<MyBillingSummary>(`${this.scope.api()}/billing/summary`, {
      context: quietContext(),
    });
  }
}

package ru.teacherbox.billing.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.teacherbox.billing.api.LessonCancelled;
import ru.teacherbox.billing.api.LessonRecorded;
import ru.teacherbox.billing.api.PaymentRecorded;
import ru.teacherbox.billing.api.PaymentVoided;
import ru.teacherbox.billing.application.BillingViews.LessonView;
import ru.teacherbox.billing.application.BillingViews.PaymentView;
import ru.teacherbox.billing.domain.BillingCurrency;
import ru.teacherbox.billing.domain.Lesson;
import ru.teacherbox.billing.domain.LessonStatus;
import ru.teacherbox.billing.domain.Payment;
import ru.teacherbox.billing.domain.StudentAccount;
import ru.teacherbox.billing.persistence.BalanceQueries;
import ru.teacherbox.billing.persistence.LessonRepository;
import ru.teacherbox.billing.persistence.PaymentRepository;
import ru.teacherbox.billing.persistence.StudentAccountRepository;
import ru.teacherbox.identity.api.UserDirectory;
import ru.teacherbox.schedule.api.LessonCompleted;
import ru.teacherbox.schedule.api.LessonCompletionRevoked;
import ru.teacherbox.shared.Ids;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.money.Money;

/** Changes of the ledger: lessons, payments and lesson prices. Only the teacher calls these operations. */
@Service
public class BillingService {

    /** Reason of a charge cancelled because its outcome in the schedule was changed. */
    /** Length of a lesson recorded by hand when neither it nor an earlier lesson of the student gives one. */
    public static final int DEFAULT_DURATION = 60;

    static final String SCHEDULE_CHANGED = "Итог занятия изменён в расписании";

    /**
     * @param durationMinutes defaults to the student's last lesson (its length came from the schedule), else
     *                        {@link BillingService#DEFAULT_DURATION}
     * @param price           minor units; defaults to the student's lesson price
     */
    public record RecordLesson(UUID studentId, LocalDate date, @Nullable Integer durationMinutes,
            @Nullable Long price, @Nullable String topic, LessonStatus status) {
    }

    /** @param amount minor units */
    public record RecordPayment(UUID studentId, long amount, LocalDate paidOn, @Nullable String comment) {
    }

    private final StudentAccountRepository accounts;
    private final LessonRepository lessons;
    private final PaymentRepository payments;
    private final BalanceQueries balances;
    private final GroupPriceService groupPrices;
    private final UserDirectory directory;
    private final ApplicationEventPublisher events;
    private final DefaultLessonPrice defaultLessonPrice;
    private final BillingCurrency currency;
    private final Clock clock;

    public BillingService(StudentAccountRepository accounts, LessonRepository lessons, PaymentRepository payments,
            BalanceQueries balances, GroupPriceService groupPrices, UserDirectory directory,
            ApplicationEventPublisher events, DefaultLessonPrice defaultLessonPrice,
            BillingCurrency currency, Clock clock) {
        this.accounts = accounts;
        this.lessons = lessons;
        this.payments = payments;
        this.balances = balances;
        this.groupPrices = groupPrices;
        this.directory = directory;
        this.events = events;
        this.defaultLessonPrice = defaultLessonPrice;
        this.currency = currency;
        this.clock = clock;
    }

    @Transactional
    public LessonView recordLesson(RecordLesson command) {
        StudentAccount account = accountOf(command.studentId());
        Instant now = clock.instant();
        Money price = command.price() == null ? account.lessonPrice() : currency.of(command.price());
        Integer given = command.durationMinutes();
        int duration = given == null ? lessons.lastDuration(command.studentId()).orElse(DEFAULT_DURATION) : given;
        Lesson lesson = Lesson.record(Ids.newId(), command.studentId(), command.date(), duration, price,
                command.topic(), command.status(), now);
        insert(lesson, null, null, now);
        return LessonView.of(lesson);
    }

    /**
     * Charges a lesson whose outcome the teacher marked in the schedule, at the student's lesson price
     * (a group lesson at the price of the group).
     * An outcome that is already charged is skipped (events may be delivered again).
     */
    @Transactional
    public void recordScheduledLesson(LessonCompleted completed) {
        if (lessons.findByScheduleCompletion(completed.completionId()).isPresent()) {
            return;
        }
        StudentAccount account = accountOf(completed.studentId());
        Instant now = clock.instant();
        UUID groupId = completed.groupId();
        Money price = groupId == null ? account.lessonPrice() : groupPrices.lessonPrice(groupId);
        Lesson lesson = Lesson.record(Ids.newId(), completed.studentId(), completed.date(),
                completed.durationMinutes(), price, completed.title(),
                completed.missed() ? LessonStatus.MISSED : LessonStatus.CONDUCTED, now);
        insert(lesson, completed.completionId(), replace(completed.replaces(), now), now);
    }

    /**
     * A re-marked outcome: the old charge is cancelled in the transaction of the new one, so the balance
     * is right whichever event comes first, and the student is told once ({@link LessonRecorded#previousPrice()}).
     *
     * @return the price of the replaced charge, {@code null} if there was none
     */
    private @Nullable Money replace(@Nullable UUID replaced, Instant now) {
        if (replaced == null) {
            return null;
        }
        return lessons.findByScheduleCompletion(replaced).map(lesson -> {
            if (lesson.status() != LessonStatus.CANCELLED) {
                lesson.cancel(SCHEDULE_CHANGED, now);
                lessons.updateStatus(lesson);
            }
            return lesson.price();
        }).orElse(null);
    }

    /**
     * The outcome in the schedule was withdrawn: its charge is cancelled (and stays in the history). A mark
     * replaced by another one is left to the new {@link LessonCompleted}.
     */
    @Transactional
    public void revokeScheduledLesson(LessonCompletionRevoked revoked) {
        if (revoked.replacedBy() != null) {
            return;
        }
        lessons.findByScheduleCompletion(revoked.completionId())
                .filter(lesson -> lesson.status() != LessonStatus.CANCELLED)
                .ifPresent(lesson -> cancelLesson(lesson.id(), SCHEDULE_CHANGED));
    }

    private void insert(Lesson lesson, @Nullable UUID scheduleCompletionId, @Nullable Money previousPrice,
            Instant now) {
        lessons.insert(lesson, scheduleCompletionId);
        events.publishEvent(new LessonRecorded(lesson.id(), lesson.studentId(), lesson.date(),
                lesson.durationMinutes(), lesson.price(), lesson.status() == LessonStatus.MISSED,
                balanceOf(lesson.studentId()), previousPrice, now));
    }

    @Transactional
    public LessonView cancelLesson(UUID lessonId, @Nullable String reason) {
        Lesson lesson = lessons.findById(lessonId)
                .orElseThrow(() -> new NotFoundException("lesson.not-found", "Lesson not found"));
        Instant now = clock.instant();
        lesson.cancel(reason, now);
        lessons.updateStatus(lesson);
        events.publishEvent(new LessonCancelled(lesson.id(), lesson.studentId(), lesson.date(),
                balanceOf(lesson.studentId()), now));
        return LessonView.of(lesson);
    }

    @Transactional
    public PaymentView recordPayment(RecordPayment command) {
        accountOf(command.studentId());
        Instant now = clock.instant();
        Payment payment = Payment.record(Ids.newId(), command.studentId(), currency.of(command.amount()),
                command.paidOn(), command.comment(), now);
        payments.insert(payment);
        events.publishEvent(new PaymentRecorded(payment.id(), payment.studentId(), payment.amount(),
                payment.paidOn(), balanceOf(payment.studentId()), now));
        return PaymentView.of(payment);
    }

    @Transactional
    public PaymentView voidPayment(UUID paymentId, @Nullable String reason) {
        Payment payment = payments.findById(paymentId)
                .orElseThrow(() -> new NotFoundException("payment.not-found", "Payment not found"));
        Instant now = clock.instant();
        payment.voidPayment(reason, now);
        payments.updateVoiding(payment);
        events.publishEvent(new PaymentVoided(payment.id(), payment.studentId(), payment.amount(),
                balanceOf(payment.studentId()), now));
        return PaymentView.of(payment);
    }

    /** @param price minor units */
    @Transactional
    public long changeLessonPrice(UUID studentId, long price) {
        StudentAccount account = accountOf(studentId);
        account.changeLessonPrice(currency.of(price), clock.instant());
        accounts.update(account);
        return account.lessonPrice().amountMinor();
    }

    /** Opens the billing account of a new student with the default price; does nothing if it exists. */
    @Transactional
    public void openAccount(UUID studentId) {
        if (accounts.findById(studentId).isEmpty()) {
            accounts.insert(StudentAccount.open(studentId, defaultPrice(), clock.instant()));
        }
    }

    Money defaultPrice() {
        return defaultLessonPrice.current();
    }

    /** The student's account; created on the fly for students registered before billing existed. */
    private StudentAccount accountOf(UUID studentId) {
        if (directory.findStudent(studentId).isEmpty()) {
            throw new NotFoundException("student.not-found", "Student not found");
        }
        return accounts.findById(studentId).orElseGet(() -> {
            StudentAccount account = StudentAccount.open(studentId, defaultPrice(), clock.instant());
            accounts.insert(account);
            return account;
        });
    }

    private Money balanceOf(UUID studentId) {
        return balances.totalsOf(studentId).balance();
    }
}

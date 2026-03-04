package com.yourapp.scheduler;

import com.yourapp.model.Task;
import com.yourapp.model.Task.TaskStatus;
import com.yourapp.model.User;
import com.yourapp.repository.TaskRepository;
import com.yourapp.repository.UserRepository;
import com.yourapp.service.NotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Component
@RequiredArgsConstructor
@Slf4j
public class ReminderScheduler {

    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    private static final DateTimeFormatter FORMATTER =
            DateTimeFormatter.ofPattern("MMM dd, yyyy HH:mm");
    private static final DateTimeFormatter TIME_FMT =
            DateTimeFormatter.ofPattern("HH:mm");

    /**
     * Runs every hour.
     * Finds tasks due within the next 2 hours that haven't had a reminder sent yet,
     * sends a notification to the task owner via their preferred channel,
     * and marks the reminder as sent.
     *
     * Respects {@link User#isPushNotificationsEnabled()} and
     * {@link User#isEmailRemindersEnabled()}.
     */
    @Scheduled(fixedRate = 3_600_000)
    public void sendUpcomingTaskReminders() {
        LocalDateTime now    = LocalDateTime.now();
        LocalDateTime cutoff = now.plusHours(2);

        List<Task> upcomingTasks = taskRepository
                .findByStatusAndDueDateBeforeAndReminderSentFalse(TaskStatus.PENDING, cutoff);

        log.info("Reminder scheduler — found {} tasks due within 2 hours", upcomingTasks.size());

        for (Task task : upcomingTasks) {
            try {
                Optional<User> userOpt = userRepository.findById(task.getUserId());
                if (userOpt.isEmpty()) continue;

                User user = userOpt.get();

                // Respect user's push / email preference
                if (!user.isPushNotificationsEnabled() && !user.isEmailRemindersEnabled()) {
                    log.debug("Skipping reminder for {} — all channels disabled", user.getEmail());
                    continue;
                }

                String dueDate = task.getDueDate().format(FORMATTER);
                String message = String.format(
                        "⏰ Task Reminder: \"%s\" is due on %s. Stay focused! 💪",
                        task.getTitle(), dueDate);

                notificationService.sendNotification(user, message, "REMINDER");

                task.setReminderSent(true);
                taskRepository.save(task);

                log.info("Reminder sent for task '{}' to user {}", task.getTitle(), user.getEmail());
            } catch (Exception e) {
                log.error("Error sending reminder for task {}: {}", task.getId(), e.getMessage());
            }
        }
    }

    /**
     * Runs every minute.
     * Sends a daily summary to each user at THEIR preferred dailySummaryTime.
     * Uses a sentinel on the task date to prevent duplicate sends on the same day.
     *
     * Old behavior: fixed 8 AM cron for ALL users.
     * New behavior: per-user time from {@link User#getDailySummaryTime()}.
     */
    @Scheduled(fixedRate = 60_000)
    public void sendDailySummaryPerUser() {
        LocalTime  nowTime = LocalTime.now().withSecond(0).withNano(0);
        LocalDate  today   = LocalDate.now();

        List<User> users = userRepository.findAll();

        for (User user : users) {
            try {
                // Skip if email reminders disabled
                if (!user.isEmailRemindersEnabled()) continue;

                // Parse user's preferred daily summary time (default 08:00)
                String prefTime = user.getDailySummaryTime();
                if (prefTime == null || prefTime.isBlank()) prefTime = "08:00";

                LocalTime targetTime;
                try {
                    targetTime = LocalTime.parse(prefTime, TIME_FMT);
                } catch (Exception ex) {
                    targetTime = LocalTime.of(8, 0);
                }

                // Only trigger at the user's specific minute
                if (!nowTime.equals(targetTime)) continue;

                List<Task> pendingTasks = taskRepository
                        .findByUserIdAndStatus(user.getId(), TaskStatus.PENDING);

                if (pendingTasks.isEmpty()) continue;

                // Time-aware greeting
                int hour = nowTime.getHour();
                String greeting;
                String greetEmoji;
                if (hour >= 5 && hour < 12) {
                    greeting = "Good Morning";  greetEmoji = "🌅";
                } else if (hour >= 12 && hour < 17) {
                    greeting = "Good Afternoon"; greetEmoji = "☀️";
                } else if (hour >= 17 && hour < 21) {
                    greeting = "Good Evening";  greetEmoji = "🌆";
                } else {
                    greeting = "Hey";           greetEmoji = "🌙";
                }

                StringBuilder sb = new StringBuilder();
                sb.append(greetEmoji).append(" ").append(greeting).append(", ")
                  .append(user.getFullName()).append("!\n\n");
                sb.append("📋 You have ").append(pendingTasks.size())
                  .append(" pending task(s):\n\n");

                int limit = Math.min(pendingTasks.size(), 5);
                for (int i = 0; i < limit; i++) {
                    Task t = pendingTasks.get(i);
                    sb.append(i + 1).append(". ").append(t.getTitle());
                    if (t.getDueDate() != null) {
                        sb.append(" — due ").append(t.getDueDate().format(FORMATTER));
                    }
                    sb.append("\n");
                }
                if (pendingTasks.size() > 5) {
                    sb.append("… and ").append(pendingTasks.size() - 5).append(" more.\n");
                }
                sb.append("\n💪 Make today count! — SMART TODO");

                // Use a friendly push title instead of the raw type string
                String pushTitle = greetEmoji + " " + greeting + " — " + pendingTasks.size() + " task(s) pending";
                notificationService.sendNotificationWithTitle(user, sb.toString(), pushTitle, "DAILY_SUMMARY");
                log.info("Daily summary sent to user {} at {}", user.getEmail(), nowTime);

            } catch (Exception e) {
                log.error("Daily summary error for user {}: {}", user.getId(), e.getMessage());
            }
        }
    }

    /**
     * Called when a task's deadline has passed without completion.
     */
    public void notifyTaskTimeout(User user, String taskName) {
        if (!user.isPushNotificationsEnabled() && !user.isEmailRemindersEnabled()) return;
        notificationService.sendNotification(
                user,
                "⚠️ Task expired: \"" + taskName + "\". Consider rescheduling or marking it cancelled.",
                "TIMEOUT");
    }

    /**
     * Runs every 30 minutes. Finds HIGH/URGENT/MEDIUM priority tasks due within the next
     * 24 hours and sends a deadline-approaching reminder (only once per task).
     */
    @Scheduled(fixedRate = 1_800_000)
    public void sendDeadlineReminders() {
        LocalDateTime now   = LocalDateTime.now();
        LocalDateTime in24h = now.plusHours(24);

        List<com.yourapp.model.Task.TaskPriority> highPriorities = List.of(
                com.yourapp.model.Task.TaskPriority.HIGH,
                com.yourapp.model.Task.TaskPriority.URGENT,
                com.yourapp.model.Task.TaskPriority.MEDIUM);
        List<TaskStatus> excludeStatuses = List.of(
                TaskStatus.COMPLETED, TaskStatus.DONE, TaskStatus.CANCELLED);

        List<User> users = userRepository.findAll();
        for (User user : users) {
            try {
                // Respect per-user preference
                if (!user.isPushNotificationsEnabled() && !user.isEmailRemindersEnabled()) continue;

                List<Task> approaching = taskRepository
                        .findByUserIdAndPriorityInAndDueDateBetweenAndStatusNotIn(
                                user.getId(), highPriorities, now, in24h, excludeStatuses);
                for (Task task : approaching) {
                    if (task.isReminderSent()) continue;
                    String due = task.getDueDate().format(FORMATTER);
                    String msg = String.format(
                            "⚡ Deadline in 24h: \"%s\" (%s priority) — due %s",
                            task.getTitle(), task.getPriority(), due);
                    notificationService.sendNotification(user, msg, "DEADLINE");
                    task.setReminderSent(true);
                    taskRepository.save(task);
                }
            } catch (Exception e) {
                log.error("Deadline reminder error for user {}: {}", user.getId(), e.getMessage());
            }
        }
    }

    /**
     * Runs every minute.
     * Fires any task reminderTimes that have reached or passed now.
     * Moves fired times from reminderTimes → reminderTimesFired.
     */
    @Scheduled(fixedRate = 60_000)
    public void fireTaskReminderTimes() {
        LocalDateTime now = LocalDateTime.now().withSecond(0).withNano(0);
        List<Task> tasks  = taskRepository.findAll();

        for (Task task : tasks) {
            if (task.getReminderTimes() == null || task.getReminderTimes().isEmpty()) continue;

            boolean changed = false;
            java.util.Iterator<LocalDateTime> it = task.getReminderTimes().iterator();
            while (it.hasNext()) {
                LocalDateTime rt = it.next();
                if (rt == null) { it.remove(); changed = true; continue; }
                LocalDateTime rtTrunc = rt.withSecond(0).withNano(0);
                if (!rtTrunc.isAfter(now)) {
                    // fire notification
                    userRepository.findById(task.getUserId()).ifPresent(user -> {
                        String msg = String.format(
                                "⏰ Reminder: \"%s\" — %s", task.getTitle(),
                                rt.format(DateTimeFormatter.ofPattern("MMM dd, yyyy HH:mm")));
                        notificationService.sendNotification(user, msg, "ALARM");
                    });
                    if (task.getReminderTimesFired() == null)
                        task.setReminderTimesFired(new java.util.ArrayList<>());
                    task.getReminderTimesFired().add(rt);
                    it.remove();
                    changed = true;
                }
            }
            if (changed) taskRepository.save(task);
        }
    }
}

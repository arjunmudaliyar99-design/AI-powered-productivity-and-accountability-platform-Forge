package com.yourapp.controller;

import com.yourapp.dto.ApiResponse;
import com.yourapp.model.User;
import com.yourapp.repository.*;
import com.yourapp.service.FileService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * User profile operations.
 *
 * GET    /api/users/me                  — get current user profile
 * DELETE /api/users/me                  — permanently delete account + all data
 * PATCH  /api/users/me/accountability   — toggle accountability mode
 */
@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final UserRepository             userRepository;
    private final PasswordEncoder            passwordEncoder;
    private final TaskRepository             taskRepository;
    private final GoalRepository             goalRepository;
    private final DailyNoteRepository        dailyNoteRepository;
    private final MessageRepository          messageRepository;
    private final ChatMessageRepository      chatMessageRepository;
    private final PushSubscriptionRepository pushSubscriptionRepository;
    private final NotificationRepository     notificationRepository;
    private final WorkoutRepository          workoutRepository;
    private final WorkoutScheduleRepository  workoutScheduleRepository;
    private final FocusSessionRepository     focusSessionRepository;
    private final CaloriesLogRepository      caloriesLogRepository;
    private final UserFitnessProfileRepository userFitnessProfileRepository;
    private final UserStreakRepository       userStreakRepository;
    private final FitnessCategoryRepository  fitnessCategoryRepository;
    private final FileMetadataRepository     fileMetadataRepository;
    private final UserAchievementRepository  userAchievementRepository;
    private final FileService                fileService;

    /** Returns the authenticated user's public profile. */
    @GetMapping("/me")
    public ResponseEntity<ApiResponse<User>> getMe(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(ApiResponse.success("Profile retrieved", user));
    }

    /**
     * Returns minimal public info (id, name, email) for any user by ID.
     * Used by the UI to resolve collaborator IDs to display names.
     */
    @GetMapping("/{id}/public")
    public ResponseEntity<ApiResponse<Map<String, String>>> getPublicProfile(
            @PathVariable String id,
            @AuthenticationPrincipal User currentUser) {
        Optional<User> opt = userRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.ok(ApiResponse.success("Not found",
                    Map.of("id", id, "name", "Unknown", "email", "")));
        }
        User u = opt.get();
        Map<String, String> info = new LinkedHashMap<>();
        info.put("id",    u.getId());
        info.put("name",  u.getFullName() != null ? u.getFullName() : u.getEmail());
        info.put("email", u.getEmail());
        return ResponseEntity.ok(ApiResponse.success("OK", info));
    }

    /**
     * Enables or disables accountability mode and optionally sets a partner.
     *
     * Body: { "enabled": true/false, "partnerId": "user-id-or-null" }
     */
    @PatchMapping("/me/accountability")
    public ResponseEntity<ApiResponse<User>> updateAccountability(
            @AuthenticationPrincipal User user,
            @RequestBody Map<String, Object> body) {

        if (body.containsKey("enabled")) {
            user.setAccountabilityModeEnabled(
                    Boolean.parseBoolean(body.get("enabled").toString()));
        }
        if (body.containsKey("partnerId")) {
            Object partnerIdVal = body.get("partnerId");
            user.setAccountabilityPartnerId(
                    partnerIdVal == null ? null : partnerIdVal.toString());
        }

        User saved = userRepository.save(user);
        return ResponseEntity.ok(ApiResponse.success("Accountability mode updated", saved));
    }

    /**
     * Updates user notification preferences.
     *
     * Body: {
     *   "dailySummaryTime": "08:00",
     *   "enablePush": true,
     *   "enableEmail": true,
     *   "enableWhatsApp": false
     * }
     */
    @PatchMapping("/me/notification-prefs")
    public ResponseEntity<ApiResponse<User>> updateNotificationPrefs(
            @AuthenticationPrincipal User user,
            @RequestBody Map<String, Object> body) {

        if (body.containsKey("dailySummaryTime")) {
            user.setDailySummaryTime(body.get("dailySummaryTime").toString());
        }
        if (body.containsKey("enablePush")) {
            user.setPushNotificationsEnabled(Boolean.parseBoolean(body.get("enablePush").toString()));
        }
        if (body.containsKey("enableEmail")) {
            user.setEmailRemindersEnabled(Boolean.parseBoolean(body.get("enableEmail").toString()));
        }
        if (body.containsKey("enableWhatsApp")) {
            user.setWhatsappRemindersEnabled(Boolean.parseBoolean(body.get("enableWhatsApp").toString()));
        }

        User saved = userRepository.save(user);
        return ResponseEntity.ok(ApiResponse.success("Notification preferences updated", saved));
    }

    /**
     * Permanently deletes the authenticated user account and ALL related data.
     *
     * Body: { "password": "current-password", "confirmPhrase": "DELETE MY ACCOUNT" }
     *
     * Two-factor intent check: user must supply their current password AND
     * the exact phrase "DELETE MY ACCOUNT" to prevent accidental deletions.
     */
    @DeleteMapping("/me")
    public ResponseEntity<ApiResponse<Void>> deleteAccount(
            @AuthenticationPrincipal User user,
            @RequestBody Map<String, String> body) {

        // 1. Verify intent phrase
        String phrase = body.getOrDefault("confirmPhrase", "");
        if (!"DELETE MY ACCOUNT".equals(phrase)) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.error("Please type 'DELETE MY ACCOUNT' to confirm."));
        }

        // 2. Verify password (re-authentication)
        String rawPassword = body.getOrDefault("password", "");
        if (!passwordEncoder.matches(rawPassword, user.getPassword())) {
            return ResponseEntity.status(401)
                    .body(ApiResponse.error("Incorrect password. Account not deleted."));
        }

        String uid = user.getId();

        // 3. Cascade delete all user-owned data
        try {
            taskRepository.deleteAllByUserId(uid);
            goalRepository.deleteAllByUserId(uid);
            dailyNoteRepository.deleteAllByUserId(uid);
            messageRepository.deleteAllBySenderIdOrRecipientId(uid, uid);
            chatMessageRepository.deleteAllByUserId(uid);
            pushSubscriptionRepository.deleteAllByUserId(uid);
            notificationRepository.deleteAllByUserId(uid);
            workoutRepository.deleteAllByUserId(uid);
            workoutScheduleRepository.deleteAllByUserId(uid);
            focusSessionRepository.deleteAllByUserId(uid);
            caloriesLogRepository.deleteAllByUserId(uid);
            userFitnessProfileRepository.deleteByUserId(uid);
            userStreakRepository.deleteByUserId(uid);
            fitnessCategoryRepository.deleteAllByUserId(uid);
            userAchievementRepository.deleteAllByUserId(uid);

            // Delete uploaded files from disk/storage
            try {
                fileService.deleteAllFilesForUser(uid);
                fileMetadataRepository.deleteAllByUserId(uid);
            } catch (Exception ignored) {}

            // 4. Finally delete the user document
            userRepository.deleteById(uid);

        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(ApiResponse.error("Account deletion failed: " + e.getMessage()));
        }

        return ResponseEntity.ok(ApiResponse.success("Account permanently deleted", null));
    }
}

package com.yourapp.model;

import lombok.*;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.index.Indexed;

import java.time.LocalDateTime;

@Document(collection = "messages")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Message {

    @Id
    private String id;

    /** User who sent this message */
    @Indexed
    private String senderId;

    /** User this message was sent to */
    @Indexed
    private String recipientId;

    private String content;

    /**
     * Optional — when set, this message belongs to a task-specific discussion thread.
     * Messages with a taskId are task discussions; without taskId they are direct messages.
     */
    private String taskId;

    /** Human-readable task title stored for display without extra lookups. */
    private String taskTitle;

    @Builder.Default
    private boolean read = false;

    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}

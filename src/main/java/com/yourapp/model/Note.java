package com.yourapp.model;

import lombok.*;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

/**
 * A standalone, titled note — Google Keep-style multi-note system.
 * Multiple notes per user, each with title + content + optional color.
 */
@Document(collection = "notes")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Note {

    @Id
    private String id;

    @Indexed
    private String userId;

    @Builder.Default
    private String title = "";

    @Builder.Default
    private String content = "";

    /** Background accent color, e.g. #fff9c4 (yellow), #d7aefb (purple), etc. Nullable = default white */
    private String color;

    /** Pinned notes always appear at top of the listing */
    @Builder.Default
    private boolean pinned = false;

    /** Soft delete */
    @Builder.Default
    private boolean deleted = false;

    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt;
}

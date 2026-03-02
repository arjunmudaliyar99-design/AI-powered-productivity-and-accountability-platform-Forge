package com.yourapp.repository;

import com.yourapp.model.Note;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface NoteRepository extends MongoRepository<Note, String> {

    /** All non-deleted notes for a user, newest first */
    List<Note> findByUserIdAndDeletedFalseOrderByPinnedDescCreatedAtDesc(String userId);

    /** Search by userId, ignore deleted */
    Optional<Note> findByIdAndUserIdAndDeletedFalse(String id, String userId);

    void deleteAllByUserId(String userId);
}
